"""Tests for external-tool wrappers and Wake-on-LAN.

Copyright (C) 2026 The NetScan contributors.
SPDX-License-Identifier: GPL-2.0-or-later
"""

import subprocess
import sys

import pytest

from netscan import diag, wol
from netscan.scanner import discovery, icmp, tools

# Not UTF-8, and undefined in cp1252 too: decoding it raised on every platform.
BAD = b"\x81"
_real_run = subprocess.run


def _print_bytes(data: bytes) -> list[str]:
    return ["-c", f"import sys; sys.stdout.buffer.write({data!r})"]


def _fake_output(monkeypatch, data: bytes) -> None:
    """Every subprocess prints ``data``; the caller's own options still apply."""
    monkeypatch.setattr(
        subprocess, "run", lambda args, **kw: _real_run([sys.executable, *_print_bytes(data)], **kw)
    )


def test_run_tool_survives_undecodable_output():
    """WhatWeb echoing a Latin-1 page title ended the whole scan."""
    out = tools.run_tool(sys.executable, _print_bytes(b"http://x [200 OK] Title[Caf\xe9" + BAD + b"]\n"))
    assert out is not None
    assert out.startswith("http://x [200 OK] Title[Caf")


def test_run_tool_reads_utf8_whatever_the_locale():
    out = tools.run_tool(sys.executable, _print_bytes("Título".encode()))
    assert out == "Título"


def test_testssl_scan_survives_undecodable_output(monkeypatch):
    monkeypatch.setattr(tools.shutil, "which", lambda b: "/usr/bin/testssl.sh")

    def fake_run(cmd, **kwargs):
        out_path = next(a for a in cmd if a.startswith("--jsonfile=")).split("=", 1)[1]
        with open(out_path, "wb") as f:
            f.write(b'[{"id": "cert_CN", "severity": "LOW", "finding": "Caf\xe9' + BAD + b'"}]')
        return _real_run([sys.executable, *_print_bytes(BAD)], **kwargs)

    monkeypatch.setattr(tools.subprocess, "run", fake_run)
    findings = tools.testssl_scan("192.168.1.1:443")
    assert [f["template"] for f in findings] == ["cert_CN"]


def test_system_commands_survive_undecodable_output(monkeypatch):
    """A localized ping/arp/traceroute writes in the console code page."""
    _fake_output(monkeypatch, b"Ping wird ausgef" + BAD + b"hrt\nBytes=32 Zeit=3ms TTL=64\n")
    assert icmp._subprocess_echo("192.168.1.1", 1.0) == 3.0

    monkeypatch.setattr(discovery.platform, "system", lambda: "Linux")
    _fake_output(monkeypatch, BAD + b"\n192.168.1.1 dev eth0 lladdr aa:bb:cc:dd:ee:ff REACHABLE\n")
    assert discovery.neighbor_states() == {"192.168.1.1": ("aa:bb:cc:dd:ee:ff", "REACHABLE")}

    monkeypatch.setattr(icmp, "IS_WINDOWS", False)
    _fake_output(monkeypatch, b"traza" + BAD + b"\n 1  192.168.1.1  0.5 ms\n")
    assert diag.traceroute("192.168.1.1")["reached"] is True


def test_rustscan_parse(monkeypatch):
    monkeypatch.setattr(
        tools,
        "run_tool",
        lambda b, a, timeout=0: "Open 192.168.1.1:22\n192.168.1.1 -> [22,80,443,8006]\n",
    )
    assert tools.rustscan_ports("192.168.1.1") == [22, 80, 443, 8006]


def test_rustscan_tells_a_failed_run_from_an_empty_sweep(monkeypatch):
    monkeypatch.setattr(tools, "run_tool", lambda b, a, timeout=0: None)
    assert tools.rustscan_ports("192.168.1.1") is None
    monkeypatch.setattr(tools, "run_tool", lambda b, a, timeout=0: "")
    assert tools.rustscan_ports("192.168.1.1") == []


def test_rustscan_runs_one_at_a_time_with_a_bounded_batch(monkeypatch):
    """The scan enriches 16 hosts in parallel; 16 concurrent RustScan runs
    (~4500 sockets each) took a 2 GB LXC down. Runs must be serialized and
    the batch capped."""
    import threading
    import time as _time

    active = 0
    peak = 0
    seen_args: list[list[str]] = []
    lock = threading.Lock()

    def fake_run_tool(binary, args, timeout=0):
        nonlocal active, peak
        with lock:
            active += 1
            peak = max(peak, active)
            seen_args.append(args)
        _time.sleep(0.02)
        with lock:
            active -= 1
        return None

    monkeypatch.setattr(tools, "run_tool", fake_run_tool)
    threads = [threading.Thread(target=tools.rustscan_ports, args=(f"10.0.0.{i}",)) for i in range(16)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert peak == 1
    assert len(seen_args) == 16
    batch = int(seen_args[0][seen_args[0].index("-b") + 1])
    assert batch <= 1000


def test_nuclei_parse_line():
    line = (
        '{"template-id":"proxmox-panel","info":{"severity":"medium","name":"Proxmox Panel"},'
        '"matched-at":"https://192.168.1.11:8006"}'
    )
    parsed = tools.parse_nuclei_line(line)
    assert parsed is not None
    assert parsed["severity"] == "medium"
    assert parsed["template"] == "proxmox-panel"


def test_nuclei_parse_garbage():
    assert tools.parse_nuclei_line("not json at all") is None


def test_nuclei_empty_urls():
    assert tools.nuclei_scan([]) == []


def test_whatweb_scan_parses_technologies(monkeypatch):
    monkeypatch.setattr(
        tools,
        "run_tool",
        lambda b, a, timeout=0: "http://192.168.1.1 [200 OK] Apache[2.4.1], PHP[8.1]\n",
    )
    assert tools.whatweb_scan("http://192.168.1.1") == ["Apache[2.4.1]", "PHP[8.1]"]


def test_whatweb_scan_no_binary(monkeypatch):
    monkeypatch.setattr(tools, "run_tool", lambda b, a, timeout=0: None)
    assert tools.whatweb_scan("http://192.168.1.1") == []


def test_testssl_scan_missing_binary(monkeypatch):
    monkeypatch.setattr(tools.shutil, "which", lambda b: None)
    assert tools.testssl_scan("192.168.1.1:443") == []


def test_testssl_scan_parses_and_filters_findings(monkeypatch):
    monkeypatch.setattr(tools.shutil, "which", lambda b: "/usr/bin/testssl.sh")

    def fake_run(cmd, **kwargs):
        json_arg = next(a for a in cmd if a.startswith("--jsonfile="))
        out_path = json_arg.split("=", 1)[1]
        with open(out_path, "w", encoding="utf-8") as f:
            f.write(
                '[{"id": "cert_numbers", "severity": "OK", "finding": "1 cert"},'
                '{"id": "TLS1", "severity": "MEDIUM", "finding": "offered"}]'
            )

    monkeypatch.setattr(tools.subprocess, "run", fake_run)
    findings = tools.testssl_scan("192.168.1.1:443")
    assert findings == [
        {
            "tool": "testssl",
            "template": "TLS1",
            "severity": "medium",
            "name": "offered",
            "matched_at": "192.168.1.1:443",
        }
    ]


def test_testssl_scan_timeout_returns_empty(monkeypatch):
    monkeypatch.setattr(tools.shutil, "which", lambda b: "/usr/bin/testssl.sh")

    def fake_run(cmd, **kwargs):
        raise subprocess.TimeoutExpired(cmd, kwargs.get("timeout", 0))

    monkeypatch.setattr(tools.subprocess, "run", fake_run)
    assert tools.testssl_scan("192.168.1.1:443") == []


def test_wol_rejects_bad_mac():
    with pytest.raises(ValueError, match="Invalid MAC"):
        wol.wake("not-a-mac")


def test_wol_sends_magic_packet(monkeypatch):
    sent: list[bytes] = []

    class FakeSocket:
        def __init__(self, *a, **kw):
            pass

        def setsockopt(self, *a):
            pass

        def sendto(self, packet, addr):
            sent.append(packet)

        def __enter__(self):
            return self

        def __exit__(self, *a):
            pass

    import socket

    monkeypatch.setattr(socket, "socket", FakeSocket)
    monkeypatch.setattr(wol, "_default_broadcast", lambda: "192.168.1.255")
    monkeypatch.setattr(wol.time, "sleep", lambda _: None)
    wol.wake("AA:BB:CC:DD:EE:FF")
    assert len(sent) == 3  # repeated to survive packet loss
    packet = sent[0]
    assert packet[:6] == b"\xff" * 6
    assert packet[6:12] == bytes.fromhex("aabbccddeeff")
    assert len(packet) == 6 + 16 * 6
