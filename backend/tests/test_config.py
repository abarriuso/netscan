"""Config loading tests.

Copyright (C) 2026 The NetScan contributors.
SPDX-License-Identifier: GPL-2.0-or-later
"""

from pathlib import Path

import pytest

from netscan.config import Settings, load_settings


def test_defaults():
    settings = Settings()
    assert settings.scan.workers == 16
    assert settings.api_port == 8600
    assert settings.api_host == "127.0.0.1"
    assert settings.api_token == ""
    assert settings.proxmox == []
    assert settings.truenas == []


def test_yaml_loading(tmp_path: Path):
    cfg = tmp_path / "netscan.yaml"
    cfg.write_text(
        "api_port: 9999\n"
        "scan:\n  network: 10.0.0.0/24\n  full: true\n"
        "proxmox:\n  - name: pve1\n    host: 10.0.0.11\n"
        "    token_id: root@pam!netscan\n"
        "    token_secret: secret\n"
        "truenas:\n  - name: nas\n    host: 10.0.0.12\n    api_key: key\n",
        encoding="utf-8",
    )
    settings = load_settings(cfg)
    assert settings.api_port == 9999
    assert settings.scan.network == "10.0.0.0/24"
    assert settings.scan.full is True
    assert settings.proxmox[0].name == "pve1"
    assert settings.proxmox[0].port == 8006
    assert settings.truenas[0].api_key == "key"


def test_empty_yaml_keys_use_defaults(tmp_path: Path):
    # netscan.example.yaml ships "notify_urls:" with only commented entries.
    cfg = tmp_path / "netscan.yaml"
    cfg.write_text("notify_urls:\n  # - ntfy://ntfy.sh/topic\nproxmox:\n", encoding="utf-8")
    settings = load_settings(cfg)
    assert settings.notify_urls == []
    assert settings.proxmox == []


def test_example_config_loads():
    example = Path(__file__).resolve().parents[2] / "netscan.example.yaml"
    settings = load_settings(example)
    assert settings.notify_urls == []


def test_missing_yaml_uses_defaults(tmp_path: Path):
    settings = load_settings(tmp_path / "nope.yaml")
    assert settings.api_port == 8600


def test_db_url_default(tmp_path: Path):
    settings = Settings(data_dir=tmp_path)
    assert settings.db_url.startswith("sqlite:///")
    assert str(tmp_path) in settings.db_url


ORIGINS = ["http://panel.lan:5173", "https://other.lan"]


@pytest.mark.parametrize(
    "value",
    [
        "http://panel.lan:5173,https://other.lan",
        " http://Panel.lan:5173/ , https://other.lan/ ,",
        '["http://panel.lan:5173", "https://other.lan"]',
    ],
)
def test_cors_origins_from_env(monkeypatch, tmp_path: Path, value):
    monkeypatch.setenv("NETSCAN_API_CORS_ORIGINS", value)
    assert load_settings(tmp_path / "nope.yaml").api_cors_origins == ORIGINS


def test_empty_cors_origins_allow_nobody(monkeypatch, tmp_path: Path):
    monkeypatch.setenv("NETSCAN_API_CORS_ORIGINS", "")
    assert load_settings(tmp_path / "nope.yaml").api_cors_origins == []


@pytest.mark.parametrize("value", [", ".join(ORIGINS), f"[{', '.join(ORIGINS)}]"])
def test_cors_origins_from_yaml(tmp_path: Path, value):
    cfg = tmp_path / "netscan.yaml"
    cfg.write_text(f"api_cors_origins: {value}\n", encoding="utf-8")
    assert load_settings(cfg).api_cors_origins == ORIGINS
