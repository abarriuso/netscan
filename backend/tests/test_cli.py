"""Tests for what the CLI prints.

Copyright (C) 2026 The NetScan contributors.
SPDX-License-Identifier: GPL-2.0-or-later
"""

from __future__ import annotations

from rich.console import Console

from netscan import cli
from netscan.models import Device, PortInfo, ScanResult


def test_scan_table_fits_in_80_columns(monkeypatch):
    console = Console(width=80, record=True)
    monkeypatch.setattr(cli, "console", console)
    device = Device(
        ip="192.168.100.136",
        mac="bc:24:11:7a:11:36",
        hostname="docker-01.home.example",
        vendor="Proxmox Server Solutions GmbH",
        latency_ms=12.34,
        os_guess="Linux 6.8",
        open_ports=[PortInfo(port=22, service="SSH"), PortInfo(port=9000, service="Portainer")],
        mdns_services=["_workstation._tcp.local."],
    )
    cli._display(ScanResult(network="192.168.100.0/24", devices=[device]))

    output = console.export_text()
    assert device.ip in output
    assert device.mac in output
    assert "Services" in output
    assert "…" not in output
