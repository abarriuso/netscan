"""Notification delivery via Apprise (ntfy, Telegram, Discord, +80 services).

Copyright (C) 2026 The NetScan contributors.
SPDX-License-Identifier: GPL-2.0-or-later
"""

from __future__ import annotations

from netscan.db.models import AlertRecord

_TITLES = {
    "new_device": "NetScan — new device",
    "mac_changed": "NetScan — IP/MAC changed",
    "device_down": "NetScan — device down",
    "device_back": "NetScan — device back",
    "ports_changed": "NetScan — open ports changed",
    "ip_conflict": "NetScan — IP conflict",
    "gateway_mac_changed": "NetScan — gateway MAC changed",
}


def send_alerts(alerts: list[AlertRecord], urls: list[str]) -> int:
    """Push alerts to all configured Apprise URLs. Returns count delivered."""
    if not alerts or not urls:
        return 0
    try:
        import apprise
    except ImportError:
        return 0

    client = apprise.Apprise()
    for url in urls:
        client.add(url)

    sent = 0
    for alert in alerts:
        title = _TITLES.get(alert.kind, "NetScan — alert")
        if client.notify(title=title, body=alert.detail):
            sent += 1
    return sent
