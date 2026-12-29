"""Scan engine orchestration tests (all network access is mocked).

Copyright (C) 2026 The NetScan contributors.
SPDX-License-Identifier: GPL-2.0-or-later
"""

import pytest

from netscan.config import ScanDefaults
from netscan.models import HttpInfo, PortInfo
from netscan.scanner import engine


def _caps(tools_available: dict[str, bool] | None = None) -> engine.tools.Capabilities:
    return engine.tools.Capabilities(tools=tools_available or {}, mdns=False)


def _patch_common(monkeypatch, tools_available: dict[str, bool] | None = None) -> None:
    monkeypatch.setattr(
        engine.discovery,
        "arp_scan",
        lambda *a, **k: [
            {"ip": "192.168.1.11", "mac": "aa:bb:cc:dd:ee:02"},
            {"ip": "192.168.1.10", "mac": "aa:bb:cc:dd:ee:01"},
        ],
    )
    monkeypatch.setattr(
        engine.tools.Capabilities,
        "detect",
        classmethod(lambda cls: _caps(tools_available)),
    )
    # Keep the machine running the tests out of the result: the engine adds
    # its own host when it lies inside the scanned network.
    monkeypatch.setattr(engine.discovery, "local_mac", lambda ip: "")
    monkeypatch.setattr(engine.discovery, "default_gateway", lambda: None)
    monkeypatch.setattr(engine.enrich, "resolve_vendors", lambda macs: {})
    monkeypatch.setattr(engine.enrich, "resolve_hostname", lambda ip: f"host-{ip.rsplit('.', 1)[1]}")
    monkeypatch.setattr(engine.enrich, "ping_host", lambda ip, timeout=1.0: 1.5)
    monkeypatch.setattr(engine.enrich, "scan_ports", lambda ip, ports, workers, timeout: [])


def _cfg(**overrides) -> ScanDefaults:
    base = {
        "use_mdns": False,
        "use_fingerprint": False,
        "use_nmap": False,
        "use_nmap_os": False,
        "use_rustscan": False,
        "use_nuclei": False,
        # Viene activo por defecto y measure_device saldría a la red de verdad,
        # sobrescribiendo la latencia mockeada. Se prueba aparte en test_speed.
        "use_speedtest": False,
    }
    base.update(overrides)
    return ScanDefaults(**base)


def test_run_scan_aggregates_devices_sorted(monkeypatch):
    _patch_common(monkeypatch)
    result = engine.run_scan(cfg=_cfg(), network="192.168.1.0/24")
    assert result.network == "192.168.1.0/24"
    assert result.total_devices == 2
    assert [d.ip for d in result.devices] == ["192.168.1.10", "192.168.1.11"]
    assert result.devices[0].hostname == "host-10"
    assert result.devices[0].latency_ms == 1.5
    assert result.duration_s >= 0


def test_one_failing_host_does_not_abort_scan(monkeypatch):
    _patch_common(monkeypatch)

    def flaky_ping(ip: str, timeout: float = 1.0):
        if ip.endswith(".11"):
            raise OSError("boom")
        return 1.0

    monkeypatch.setattr(engine.enrich, "ping_host", flaky_ping)
    result = engine.run_scan(cfg=_cfg(), network="192.168.1.0/24")
    assert result.total_devices == 1
    assert result.devices[0].ip == "192.168.1.10"


@pytest.mark.parametrize(
    ("swept", "built_in", "ports", "all_probed"),
    [
        ([22, 31337], [], [22, 31337], True),
        ([], [], [], True),
        ([], [22], [22], False),  # RustScan missed 22: its sweep proves nothing
        (None, [22], [22], False),  # it did not run to the end
    ],
)
def test_rustscan_sweep_marks_every_port_as_probed(monkeypatch, swept, built_in, ports, all_probed):
    _patch_common(monkeypatch, tools_available={"rustscan": True})
    monkeypatch.setattr(engine.tools, "rustscan_ports", lambda ip: swept)
    monkeypatch.setattr(
        engine.enrich, "scan_ports", lambda ip, scope, workers, timeout: [PortInfo(port=p) for p in built_in]
    )
    result = engine.run_scan(cfg=_cfg(use_rustscan=True), network="192.168.1.0/24")
    assert [p.port for p in result.devices[0].open_ports] == ports
    assert result.devices[0].all_ports_probed is all_probed


def test_nuclei_target_cap(monkeypatch):
    _patch_common(monkeypatch, tools_available={"nuclei": True})
    monkeypatch.setattr(
        engine.enrich,
        "scan_ports",
        lambda ip, ports, workers, timeout: [PortInfo(port=80, service="HTTP")],
    )
    monkeypatch.setattr(
        engine,
        "fingerprint_http",
        lambda ip, ports: [HttpInfo(url=f"http://{ip}/")],
    )
    captured: list[list[str]] = []
    monkeypatch.setattr(engine.tools, "nuclei_scan", lambda urls: captured.append(urls) or [])

    result = engine.run_scan(
        cfg=_cfg(use_nuclei=True, use_fingerprint=True, nuclei_max_targets=1), network="192.168.1.0/24"
    )
    assert len(captured) == 1
    assert len(captured[0]) == 1  # 2 web UIs discovered, capped to 1
    assert result.vulnerabilities == []


def test_invalid_network_raises(monkeypatch):
    _patch_common(monkeypatch)
    with pytest.raises(ValueError):
        engine.run_scan(cfg=_cfg(), network="not-a-cidr")
