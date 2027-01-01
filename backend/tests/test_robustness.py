"""Failures that used to crash a scan, lose data or answer with a 500."""

from __future__ import annotations

import http.server
import json
import socket
import struct
import subprocess
import threading
from datetime import datetime, timedelta

import pytest
from fastapi import HTTPException

from netscan import diag
from netscan.alerts import notify
from netscan.api.routes_toolbox import _parse_ports
from netscan.db.models import AlertRecord, MetricSample, ScanRecord
from netscan.db.store import InventoryStore
from netscan.events import EventBus
from netscan.live import LiveMonitor, _Pending
from netscan.scanner import tools

BUCKET = datetime(2026, 1, 1, 12, 0)


# -- live monitor: uptime counters ------------------------------------------ #
class FakeStore:
    def __init__(self) -> None:
        self.rows: list[dict] = []
        self.fail_uptime = False
        self.fail_touch = False

    def add_uptime(self, rows):
        if self.fail_uptime:
            raise RuntimeError("database is locked")
        self.rows += rows

    def touch_devices(self, macs, when):
        if self.fail_touch:
            raise RuntimeError("database is locked")

    def prune_live(self):
        pass


def _monitor(store) -> LiveMonitor:
    monitor = LiveMonitor(store)
    monitor._pending[("aa", BUCKET)] = _Pending(
        probes=5, up=4, rtt_sum=8.0, rtt_n=4, rtt_min=1.0, rtt_max=3.0
    )
    return monitor


def test_stored_counters_are_not_added_twice_when_last_seen_fails():
    store = FakeStore()
    store.fail_touch = True
    monitor = _monitor(store)
    monitor.flush(answered=["aa"])
    store.fail_touch = False
    monitor.flush(answered=["aa"])
    assert sum(r["probes"] for r in store.rows) == 5


def test_a_failed_flush_adds_to_what_was_counted_meanwhile():
    store = FakeStore()
    store.fail_uptime = True
    monitor = _monitor(store)

    def add_uptime(rows):  # a tick lands while the database refuses the write
        monitor._pending[("aa", BUCKET)] = _Pending(
            probes=2, up=1, rtt_sum=9.0, rtt_n=1, rtt_min=9.0, rtt_max=9.0
        )
        raise RuntimeError("database is locked")

    store.add_uptime = add_uptime
    monitor.flush()
    (row,) = monitor.pending_rows()
    assert (row["probes"], row["up"], row["rtt_sum_ms"], row["rtt_count"]) == (7, 5, 17.0, 5)
    assert (row["rtt_min_ms"], row["rtt_max_ms"]) == (1.0, 9.0)


# -- external tools ----------------------------------------------------------- #
@pytest.mark.parametrize("stderr", ["", "\n", "  \n\t\n"])
def test_a_tool_that_fails_with_a_blank_stderr_does_not_raise(monkeypatch, stderr):
    monkeypatch.setattr(tools.shutil, "which", lambda _: "/usr/bin/nmap")
    monkeypatch.setattr(
        tools.subprocess, "run", lambda *a, **k: subprocess.CompletedProcess(a, 1, stdout="", stderr=stderr)
    )
    assert tools.run_tool("nmap", ["-sV"]) is None


@pytest.mark.parametrize("line", ["1", "null", "[]", '"text"', "not json"])
def test_nuclei_lines_that_are_not_findings_are_skipped(line):
    assert tools.parse_nuclei_line(line) is None


def test_nuclei_finding_with_a_null_info_keeps_the_rest():
    parsed = tools.parse_nuclei_line('{"template-id": "x", "info": null, "matched-at": "http://h"}')
    assert parsed == {"tool": "nuclei", "template": "x", "severity": "", "name": "", "matched_at": "http://h"}


# -- diagnostics --------------------------------------------------------------- #
@pytest.mark.parametrize("url", ["http://127.0.0.1:99999/", "http://[bad"])
def test_http_check_reports_an_invalid_url(url):
    with pytest.raises(diag.DiagError):
        diag.http_check(url)


def test_http_check_sends_the_port_in_the_host_header():
    seen: list[str] = []

    class Handler(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            seen.append(self.headers["Host"])
            self.send_response(204)
            self.end_headers()

        def log_message(self, *args):
            pass

    with http.server.HTTPServer(("127.0.0.1", 0), Handler) as server:
        threading.Thread(target=server.handle_request, daemon=True).start()
        port = server.server_port
        result = diag.http_check(f"http://127.0.0.1:{port}/")
    assert result["status"] == 204
    assert seen == [f"127.0.0.1:{port}"]


def test_dns_names_are_encoded_with_the_length_of_the_encoded_label():
    assert diag._encode_name("ñ.arpa") == b"\x07xn--ida\x04arpa\x00"
    with pytest.raises(diag.DiagError):
        diag._encode_name("a" * 64 + ".arpa")


@pytest.mark.parametrize("tail", [b"", b"\xc0", b"\x00\x00\x0f\x00\x01\x00\x00\x00\x3c\x00\x01\x00"])
def test_a_malformed_dns_answer_is_an_error_message_not_a_crash(monkeypatch, tail):
    class FakeSocket:
        def __init__(self, *args):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def settimeout(self, _):
            pass

        def sendto(self, packet, _):
            self.qid = packet[:2]

        def recvfrom(self, _):
            return self.qid + struct.pack("!HHHHH", 0x8180, 0, 1, 0, 0) + tail, ("192.0.2.1", 53)

    monkeypatch.setattr(socket, "socket", FakeSocket)
    with pytest.raises(diag.DiagError, match="malformed"):
        diag.dns_query("example.com", server="192.0.2.1")


def test_a_port_range_that_runs_backwards_is_refused():
    with pytest.raises(HTTPException) as err:
        _parse_ports("22,100-50")
    assert err.value.status_code == 400
    assert sorted(_parse_ports("50-52")) == [50, 51, 52]


# -- event feed ------------------------------------------------------------------ #
def test_a_client_from_before_a_restart_gets_the_new_events():
    bus = EventBus()
    bus.publish("live", "one", "debug")
    bus.publish("live", "two", "debug")
    out = bus.since(5000)
    assert [e["msg"] for e in out["events"]] == ["one", "two"]
    assert out["dropped"] == 0
    assert bus.since(2)["events"] == []


# -- notifications ---------------------------------------------------------------- #
def test_every_alert_kind_has_its_own_title(monkeypatch):
    sent: list[str] = []

    class FakeApprise:
        def add(self, url):
            pass

        def notify(self, title, body):
            sent.append(title)
            return True

    apprise = pytest.importorskip("apprise")
    monkeypatch.setattr(apprise, "Apprise", FakeApprise)
    kinds = ["ports_changed", "ip_conflict", "gateway_mac_changed", "something_new"]
    alerts = [AlertRecord(kind=k, device_mac="aa", device_ip="10.0.0.1", detail="d") for k in kinds]
    assert notify.send_alerts(alerts, ["json://localhost"]) == 4
    assert len(set(sent)) == 4
    assert sent[-1] == "NetScan — alert"


# -- history and retention ------------------------------------------------------------ #
def _store(tmp_path) -> InventoryStore:
    return InventoryStore(f"sqlite:///{tmp_path / 'test.db'}")


def test_history_returns_the_newest_scans_oldest_first(tmp_path):
    from sqlmodel import Session

    store = _store(tmp_path)
    with Session(store.engine) as session:
        for i in range(5):
            at = BUCKET + timedelta(hours=i)
            session.add(
                ScanRecord(started_at=at, duration_s=i, network="n", total_devices=i, result_json="{}")
            )
            for mac in ("aa", "bb"):
                session.add(MetricSample(created_at=at, device_mac=mac, latency_ms=float(i), source="scan"))
        session.add(MetricSample(created_at=BUCKET + timedelta(days=9), device_mac="aa", source="speedtest"))
        session.commit()
    assert [s["total_devices"] for s in store.scan_history(limit=2)] == [3, 4]
    points = store.metrics_history(limit=2)
    assert [(p["avg_latency_ms"], p["devices"]) for p in points] == [(3.0, 2), (4.0, 2)]


def test_history_of_an_empty_database(tmp_path):
    store = _store(tmp_path)
    assert store.scan_history() == []
    assert store.metrics_history() == []


def test_pruning_keeps_the_newest_of_each_device(tmp_path):
    from sqlmodel import Session, select

    store = _store(tmp_path)
    with Session(store.engine) as session:
        for i in range(6):
            at = BUCKET + timedelta(hours=i)
            session.add(
                ScanRecord(started_at=at, duration_s=1, network="n", total_devices=i, result_json="{}")
            )
            session.add(MetricSample(created_at=at, device_mac="aa", latency_ms=float(i)))
        session.add(MetricSample(created_at=BUCKET, device_mac="bb", latency_ms=99.0))
        session.commit()
        store._prune_scans(session, keep=2)
        store._prune_samples(session, keep=3)
        assert sorted(s.total_devices for s in session.exec(select(ScanRecord))) == [4, 5]
        left = sorted((m.device_mac, m.latency_ms) for m in session.exec(select(MetricSample)))
    assert left == [("aa", 3.0), ("aa", 4.0), ("aa", 5.0), ("bb", 99.0)]


def test_nuclei_output_survives_a_stray_line(monkeypatch):
    finding = json.dumps({"template-id": "t", "info": {"severity": "high", "name": "N"}, "matched-at": "u"})
    monkeypatch.setattr(tools, "run_tool", lambda *a, **k: f"null\n{finding}\n42\n")
    assert [f["template"] for f in tools.nuclei_scan(["http://h"])] == ["t"]


def test_the_websocket_resumes_after_a_restart(tmp_path):
    from fastapi.testclient import TestClient

    from netscan.api import deps
    from netscan.api.app import create_app
    from netscan.config import Settings
    from netscan.events import bus

    state = deps.init_state(Settings(data_dir=tmp_path))
    client = TestClient(create_app(), base_url="http://127.0.0.1")
    before = bus.publish("live", "backlog", "debug")["seq"]
    # The client last saw a number the server, started again, has not reached.
    path = f"/ws/events?since={before + 100_000}"
    with client.websocket_connect(path, headers={"host": "127.0.0.1"}) as ws:
        assert ws.receive_json()["last_seq"] >= before
        (queue,) = state.event_clients
        for seq, msg in ((bus.stats()["last_seq"] + 1, "new"), (before + 200_000, "end")):
            ws.portal.call(queue.put_nowait, {"seq": seq, "msg": msg, "source": "live"})
        messages = []
        while "end" not in messages:
            messages.append(ws.receive_json()["msg"])
    assert "backlog" in messages
    assert "new" in messages
