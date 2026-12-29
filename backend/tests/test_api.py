"""API smoke tests.

Copyright (C) 2026 The NetScan contributors.
SPDX-License-Identifier: GPL-2.0-or-later
"""

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from netscan.api import app as app_module
from netscan.api import deps
from netscan.api.app import create_app
from netscan.config import Settings


def _client(tmp_path) -> TestClient:
    deps.init_state(Settings(data_dir=tmp_path))
    app = create_app()
    return TestClient(app, base_url="http://127.0.0.1")


def test_health(tmp_path):
    client = _client(tmp_path)
    resp = client.get("/api/health")
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"


def test_capabilities(tmp_path):
    client = _client(tmp_path)
    resp = client.get("/api/capabilities")
    assert resp.status_code == 200
    assert "capabilities" in resp.json()


def test_overview_empty(tmp_path):
    client = _client(tmp_path)
    resp = client.get("/api/overview")
    assert resp.status_code == 200
    assert resp.json()["devices_total"] == 0


def test_latest_scan_404_when_empty(tmp_path):
    client = _client(tmp_path)
    resp = client.get("/api/scans/latest")
    assert resp.status_code == 404


def test_integrations_empty(tmp_path):
    client = _client(tmp_path)
    for path in ("/api/integrations/proxmox", "/api/integrations/truenas", "/api/integrations/adguard"):
        resp = client.get(path)
        assert resp.status_code == 200
        assert resp.json() == []


def test_auth_required_when_token_set(tmp_path):
    deps.init_state(Settings(data_dir=tmp_path, api_token="secret123"))
    client = TestClient(create_app(), base_url="http://127.0.0.1")
    assert client.get("/api/devices").status_code == 401
    assert client.get("/api/devices", headers={"X-API-Key": "wrong"}).status_code == 401
    assert client.get("/api/devices", headers={"X-API-Key": "secret123"}).status_code == 200
    assert client.get("/api/devices", headers={"Authorization": "Bearer secret123"}).status_code == 200


def _status(client, token=None):
    return client.get("/api/devices", headers={"X-API-Key": token} if token else {}).status_code


def test_auth_limiter_counts_only_new_guesses(tmp_path):
    deps.init_state(Settings(data_dir=tmp_path, api_token="secret123"))
    client = TestClient(create_app())
    # The dashboard's first load fires a dozen requests before the token
    # dialog is even shown: none of them carries a guess, none may lock out.
    assert [_status(client) for _ in range(20)] == [401] * 20
    # Neither may a browser or a Prometheus that still has the old token.
    assert [_status(client, "old-token") for _ in range(20)] == [401] * 20
    assert _status(client, "secret123") == 200


def test_auth_limiter_blocks_guessing(tmp_path, monkeypatch):
    deps.init_state(Settings(data_dir=tmp_path, api_token="secret123"))
    app = create_app()
    client = TestClient(app)
    assert [_status(client, f"guess-{i}") for i in range(12)] == [401] * 10 + [429] * 2
    # The right token must not stand out from the guesses, on any door.
    resp = client.get("/api/devices", headers={"X-API-Key": "secret123"})
    assert resp.status_code == 429
    assert int(resp.headers["retry-after"]) > 0
    for path in ("/ws/progress", "/ws/events"):
        with (
            pytest.raises(WebSocketDisconnect) as closed,
            client.websocket_connect(f"{path}?token=secret123"),
        ):
            pass
        assert closed.value.code == 4429
    # Only that address is held back, and only until the window is over.
    assert _status(TestClient(app, client=("192.168.1.77", 50000)), "secret123") == 200
    monkeypatch.setattr(app_module, "_AUTH_FAIL_WINDOW_S", 0.0)
    assert _status(client, "secret123") == 200


def test_websocket_guesses_count_too(tmp_path):
    deps.init_state(Settings(data_dir=tmp_path, api_token="secret123"))
    client = TestClient(create_app())
    for i in range(10):
        path = "/ws/progress" if i % 2 else "/ws/events"
        with (
            pytest.raises(WebSocketDisconnect) as closed,
            client.websocket_connect(f"{path}?token=guess-{i}"),
        ):
            pass
        assert closed.value.code == 4401
    assert _status(client, "secret123") == 429


def test_non_ascii_token_is_a_401_not_a_500(tmp_path):
    deps.init_state(Settings(data_dir=tmp_path, api_token="secret123"))
    client = TestClient(create_app())
    resp = client.get("/api/devices", headers={"X-API-Key": "sécret".encode()})
    assert resp.status_code == 401


def test_scan_rejects_public_cidr(tmp_path):
    client = _client(tmp_path)
    resp = client.post("/api/scans", json={"network": "8.8.8.0/24"})
    assert resp.status_code == 400
    resp = client.post("/api/scans", json={"network": "not-a-cidr"})
    assert resp.status_code == 400


def test_wake_rejects_bad_mac(tmp_path):
    client = _client(tmp_path)
    resp = client.post("/api/devices/not-a-mac/wake")
    assert resp.status_code == 400


def test_device_patch_404(tmp_path):
    client = _client(tmp_path)
    resp = client.patch("/api/devices/aa:bb:cc:dd:ee:ff", json={"trusted": True})
    assert resp.status_code == 404


def test_scan_conflict_409_and_start_202(tmp_path, monkeypatch):
    from netscan.models import ScanResult

    monkeypatch.setattr(
        app_module.engine,
        "run_scan",
        lambda **kw: ScanResult(
            network="192.168.1.0/24",
            interface="test",
            local_ip="192.168.1.2",
            total_devices=0,
            duration_s=0.1,
        ),
    )
    client = _client(tmp_path)
    state = deps.get_state()

    # Holding the scan lock must produce a deterministic 409.
    assert state.scan_lock.acquire(blocking=False)
    try:
        resp = client.post("/api/scans", json={})
        assert resp.status_code == 409
    finally:
        state.scan_lock.release()

    resp = client.post("/api/scans", json={})
    assert resp.status_code == 202


def test_ws_progress_requires_token(tmp_path):
    deps.init_state(Settings(data_dir=tmp_path, api_token="t0ken"))
    client = TestClient(create_app(), base_url="http://127.0.0.1")
    with pytest.raises(WebSocketDisconnect), client.websocket_connect("/ws/progress"):
        pass
    with client.websocket_connect("/ws/progress?token=t0ken") as ws:
        data = ws.receive_json()
        assert "stage" in data


def test_unhandled_exception_returns_json_500(tmp_path, monkeypatch):
    """An unexpected error must become a clean JSON 500 with a `detail` message
    the dashboard can display, not a bodyless crash."""
    deps.init_state(Settings(data_dir=tmp_path))
    app = create_app()

    # Force an unexpected error deep inside a real endpoint.
    from netscan import system as system_mod

    def _boom(*_args, **_kwargs):
        raise RuntimeError("algo explotó por dentro")

    monkeypatch.setattr(system_mod, "collect", _boom)

    # raise_server_exceptions=False so the client returns the handler's response
    # instead of re-raising the error into the test.
    client = TestClient(app, base_url="http://127.0.0.1", raise_server_exceptions=False)
    resp = client.get("/api/system")
    assert resp.status_code == 500
    body = resp.json()
    assert "detail" in body
    # The internal message must NOT leak to the client.
    assert "explotó" not in body["detail"]


def test_http_exception_detail_is_preserved(tmp_path):
    """A raised HTTPException keeps its own status and detail (the global handler
    only catches truly unhandled errors)."""
    client = _client(tmp_path)
    resp = client.get("/api/scans/latest")  # 404 with its own detail
    assert resp.status_code == 404
    assert "detail" in resp.json()


def _spa_client(tmp_path, monkeypatch) -> TestClient:
    dist = tmp_path / "dist"
    dist.mkdir()
    (dist / "index.html").write_text("SPA-INDEX")
    (dist / "robots.txt").write_text("ROBOTS")
    (tmp_path / "secret.env").write_text("NETSCAN_API_TOKEN=leak")
    monkeypatch.setattr(deps, "_find_frontend_dist", lambda: dist)
    return _client(tmp_path / "data")


def test_spa_serves_bundle_files(tmp_path, monkeypatch):
    client = _spa_client(tmp_path, monkeypatch)
    assert client.get("/robots.txt").text == "ROBOTS"
    assert client.get("/devices/some-mac").text == "SPA-INDEX"


def test_spa_catchall_rejects_path_traversal(tmp_path, monkeypatch):
    client = _spa_client(tmp_path, monkeypatch)
    secret = (tmp_path / "secret.env").as_posix()
    for path in (
        "/" + secret,
        "/..%2Fsecret.env",
        "/%2e%2e/secret.env",
        "/..%5Csecret.env",
    ):
        resp = client.get(path)
        assert "leak" not in resp.text, path
        assert resp.text == "SPA-INDEX", path
