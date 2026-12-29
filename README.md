# NetScan: network and systems monitor for homelabs

[![CI](https://github.com/abarriuso/netscan/actions/workflows/ci.yml/badge.svg)](https://github.com/abarriuso/netscan/actions/workflows/ci.yml)
[![License: GPL v2+](https://img.shields.io/badge/license-GPL--2.0--or--later-blue.svg)](LICENSE)
[![Python 3.11+](https://img.shields.io/badge/python-3.11%2B-blue.svg)](https://www.python.org/)

**English** · [Español](README.es.md)

NetScan scans your local network, keeps an inventory of the devices and alerts
you when a new one shows up or one goes down. It also shows the status of
**Proxmox VE**, **TrueNAS**, **AdGuard Home** and **Pi-hole**, and of any other
service you add as a bookmark with its logo. Integrations are set up from the
web.

**[→ Install in one command](#one-command-install)** · [Dashboard guide](docs/DASHBOARD.md) · [Docker](#docker-linux-host) · [Proxmox LXC](#proxmox-lxc-one-command-from-the-host) · [Configuration](#configuration) · [REST API](#rest-api-excerpt) · [Troubleshooting](#troubleshooting)

![NetScan dashboard: header, tabs and the Overview tab](docs/screenshots/dashboard.png)

<sub>Screenshots come from a demo instance with a fictional homelab (31 devices on 192.168.10.0/24, 27 days of history): the data is invented and the dashboard is the real one.</sub>

> [!WARNING]
> **Work in progress.** NetScan is under active development: the API, the
> database schema and the configuration may change between versions without
> backwards compatibility. Use it on your local network and do not expose the
> dashboard to the Internet.

## The dashboard

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/screenshots/live.png" alt="Tab: Live"><br><b>Live</b>: what is up right now, and whether your LAN or your ISP is failing</td>
    <td width="50%" valign="top"><img src="docs/screenshots/devices.png" alt="Tab: Devices"><br><b>Devices</b>: the full inventory of the network</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><img src="docs/screenshots/map.png" alt="Tab: Map"><br><b>Map</b>: where every device sits</td>
    <td width="50%" valign="top"><img src="docs/screenshots/security.png" alt="Tab: Security"><br><b>Security</b>: exposed ports and the risk of each device</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><img src="docs/screenshots/analytics.png" alt="Tab: Analytics"><br><b>Analytics</b>: how the network evolves</td>
    <td width="50%" valign="top"><img src="docs/screenshots/integrations.png" alt="Tab: Integrations"><br><b>Integrations</b>: Proxmox VE, TrueNAS, AdGuard Home, Pi-hole</td>
  </tr>
</table>

There are nine tabs, plus a terminal, a profile for each device and a tutorial. **[Guide to the dashboard, tab by tab →](docs/DASHBOARD.md)**

Every number has a defined unit and formula: see
[docs/METRICS.md](docs/METRICS.md).

`netscan.sh doctor` / `netscan.bat doctor` checks the installation before starting:

<p align="center">
  <img src="docs/screenshots/doctor-cli.png" width="760" alt="netscan doctor: diagnostic table in the terminal">
</p>

```
┌────────────────────────────────────────────────────────────────┐
│  backend/   Python 3.11+ · FastAPI · SQLite · scapy            │
│  frontend/  React 19 · TypeScript · Vite · Tailwind · shadcn   │
│  CI/CD      GitHub Actions (lint · mypy · pytest · build)      │
│  Licence    GPL-2.0-or-later                                   │
└────────────────────────────────────────────────────────────────┘
```

## One-command install

**Windows:**

```bat
install.bat --run
```

**Linux / macOS / WSL:**

```bash
chmod +x install.sh netscan.sh && ./install.sh --run
```

The script installs Python and Node if missing, creates the virtual environment,
installs the backend and the external tools it can (`nmap`, `RustScan`,
`nuclei`…), builds the dashboard, starts it and opens `http://localhost:8600`.
The options (`--minimal`, `--system`, Windows installer, Docker, WSL with all 6
tools) are in [Quick start](#quick-start).

## What it does

**Discovery and fingerprinting**
- ARP scan (scapy) with vendor lookup by OUI. **Without admin rights**, an ICMP
  sweep plus the OS ARP cache (same result on the local segment)
- Native ICMP (Windows `IcmpSendEcho`, POSIX ICMP sockets): sub-millisecond
  RTTs, no `ping` process per probe
- Role inference per device (gateway, hypervisor, NAS, server, PC, phone,
  printer, media, camera, IoT, network gear, VM) with the reasons behind it
- mDNS/Bonjour (zeroconf) to name IoT devices that do not answer reverse DNS
- Multithreaded port scan + OS heuristics
- HTTP/TLS fingerprint of web UIs: title, `Server`, certificate issuer, expiry
  and self-signed certificates
- Optional external tools, used only if they are installed: `nmap -sV` for real
  service versions, RustScan, nuclei, whatweb, testssl.sh (see
  [Licences](#licences))

**Live monitoring and uptime**
- Every device probed every 5 s (ICMP → TCP → ARP), down after 3 failed probes
- Availability, coverage, outages and MTTR per device; gateway and Internet
  RTT/loss to tell "my LAN" from "my ISP"
- Prometheus endpoint `/metrics` for Grafana

**Security**
- Risk score 0–100 per device with itemized factors (risky services, TLS,
  certificates, nuclei/testssl findings, trust, randomized MACs)
- Alerts for opened/closed ports, IP conflicts and a **gateway MAC change**
  (the ARP-spoofing tell)

**Live inventory (SQLite)**
- Every scan is compared with the stored inventory; per-device timeline
- Alerts for a **new device** (home-made intrusion detection), IP↔MAC changes
  and devices going down/back
- Mark devices as "trusted" from the dashboard
- Notifications through Apprise: ntfy, Telegram, Discord and 80+ services

**Homelab integrations**
- **Proxmox VE** (several nodes/clusters): VM and CT status
- **TrueNAS** CORE/SCALE: pools and system alerts (disks and SMART results are
  collected by the API but not drawn in the panel yet)
- **AdGuard Home** and **Pi-hole** (API v6): DNS queries, blocks, clients
  (cross-referenced with the network inventory)
- Custom bookmarks for any other service: name, URL and your own logo, with an
  up/down check
- Everything is added, edited and deleted **from the web itself**, without
  editing `netscan.yaml` by hand (instances defined there keep working,
  read-only in the panel)

**Speed test and quality metrics**
- Per-device speed test: mean/min/max **latency**, **jitter**, **packet loss**,
  **TCP handshake time per port** and, optionally, **real throughput (Mbps)**
  over HTTP
- A **0–100 quality score** per device and sample history
- On-demand speed test button on every row of the dashboard

**System status**
- Panel with the status of the **server (backend)** and the **frontend**:
  uptime, requests served, scans, WebSocket clients, auth, scheduler
- Host metrics through `psutil`: CPU (per core), RAM/swap, disks, and **live
  traffic per interface** (↓/↑), with the adapter's **link speed**
- **Animated** gauges and counters (no flicker; respects `prefers-reduced-motion`)

**Dashboard**
- Dense device table with ports, latency/jitter/loss/quality, version tooltips
  and filtering
- **Sortable columns** (host/IP/latency/jitter/loss/quality; values with no data
  always go last) and, on mobile, stacked cards that keep every metric instead
  of hiding columns
- Small animations (copying an IP/MAC on click, buttons, active column, row
  entry), which respect `prefers-reduced-motion`
- Proxmox/TrueNAS/AdGuard/Pi-hole panels with pool and guest health, plus an
  integrations manager (add/edit/delete) and custom bookmarks
- Live scan progress over WebSocket, with a visible notice if it falls back to
  HTTP polling
- Alert feed with acknowledge
- Toasts with the API's real message on every action (trust, speed test,
  Wake-on-LAN, copy)
- English and Spanish interface, switchable from the header (it starts in the
  browser's language)

## How it works

One process serves the API, the dashboard and the background jobs; the CLI calls
the same scan engine directly. More detail and the design decisions in
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

```mermaid
flowchart LR
  subgraph clients[" "]
    UI["Dashboard<br/>React 19 · Vite · Tailwind"]
    CLI["CLI (typer)<br/>up · scan · doctor · speedtest"]
  end
  subgraph proc["netscan (one process, port 8600)"]
    API["FastAPI<br/>REST + WebSocket /ws/progress"]
    SCHED["Scheduler<br/>periodic scans"]
    ENGINE["engine.run_scan()"]
    STORE[("SQLite<br/>inventory · scans · alerts · metrics")]
    LIVE["LiveMonitor<br/>pings known devices"]
    INTEG["integrations.collect_all()"]
    SYS["system.py<br/>host metrics (psutil)"]
    NOTIFY["Apprise<br/>ntfy · Telegram · Discord…"]
  end
  UI <-->|REST / WebSocket| API
  CLI --> ENGINE
  API --> ENGINE
  SCHED --> ENGINE
  ENGINE -->|record_scan: diff by MAC| STORE
  STORE -->|new alerts| NOTIFY
  API --> STORE & LIVE & INTEG & SYS
  ENGINE --> LAN(("LAN"))
  LIVE --> LAN
  INTEG --> PVE["Proxmox VE"] & TN["TrueNAS"] & AG["AdGuard Home"] & PH["Pi-hole"]
```

What a scan does, stage by stage (each optional tool is skipped cleanly when it
is not installed):

```mermaid
flowchart TD
  A["ARP sweep (scapy)<br/>every host on the L2 segment"] --> B["OUI vendors + mDNS names<br/>main thread: not thread-safe"]
  B --> C["Per-device enrichment, thread pool"]
  C --> C1["reverse DNS · ping"]
  C --> C2["open ports: RustScan full range,<br/>or the built-in threaded scan"]
  C2 --> C3["nmap -sV versions (+ OS guess)"]
  C --> C4["HTTP/TLS fingerprint:<br/>title, server, certificate"]
  C --> C5["speed test: latency, jitter,<br/>loss, throughput (optional)"]
  C1 & C3 & C4 & C5 --> D["web UIs found → nuclei · whatweb · testssl.sh<br/>(only if installed; nuclei capped)"]
  D --> E["record_scan: diff with the inventory, keyed by MAC"]
  E -->|unknown MAC| F1["new_device"]
  E -->|IP ↔ MAC change| F2["mac_changed"]
  E -->|host missing| F3["device_down"]
  F1 & F2 & F3 --> G["Apprise notification"]
```

## Quick start

After installing, **`netscan up`** starts the API **and** the built-in
dashboard in a single process and port (`http://localhost:8600`) and opens the
browser.

**Windows:**

```bat
install.bat --run
```

It installs Python/Node (through winget if missing), creates the venv, installs
the backend and the external tools (nmap, RustScan, nuclei, Npcap), **builds
the dashboard** and, with `--run`, launches it. After that you only need:

```bat
netscan.bat up            REM  API + dashboard + browser (self-elevating)
```

`install.bat --minimal` skips the external tools. With no arguments,
`netscan.bat` already runs `up`.

**Linux / macOS:**

```bash
chmod +x install.sh netscan.sh
./install.sh --run        # install everything and launch (or just ./install.sh)
./netscan.sh up           # API + dashboard + browser (elevates itself with sudo)
```

`./install.sh` detects apt/dnf/pacman/brew for the system dependencies. Whatever
it cannot install, it skips.

**Windows installer (a regular program):**

```bat
winget install JRSoftware.InnoSetup
iscc packaging\windows\netscan.iss        REM  -> packaging\windows\Output\NetScan-Setup.exe
```

`NetScan-Setup.exe` shows up in "Add or remove programs", creates Start menu
shortcuts and leaves everything ready. In CI it is built by `installer.yml`
(`workflow_dispatch`, or reused by `release.yml`), which also builds the Linux
package (`.tar.gz` with the backend + `frontend/dist` + `install.sh`) and
attaches both, together with the Python package, to every release of a `v*`
tag.

> **If a tool you just installed does not show up in `netscan doctor` or
> `netscan caps`**, close and reopen the terminal (or the dashboard). On Windows,
> changing the user PATH does not update windows that are already open or
> existing shortcuts. `install.bat` handles it in its own run; it only affects
> consoles opened *before* installing.

### Windows with all 6 tools

NetScan can use **6 external tools**: `nmap`, `RustScan`, `nuclei`, `whatweb`,
`testssl.sh` and `masscan` (it detects the last one but does not use it yet).
They are launched from the dashboard's "actions" menu or with
`netscan scan --full`.

**`install.bat` (native Windows) can only install 3 of the 6**: `nmap`,
`RustScan` and `nuclei` (with winget, or a SHA256-verified download). `whatweb`
and `testssl.sh` are Linux tools (a Ruby gem and a bash script on top of OpenSSL)
with no native Windows version. `masscan` compiles on Windows but has no
maintained winget package, so it is not installed either.

To get all 6, run NetScan inside **WSL** (Linux inside Windows). Install WSL
first, then NetScan inside it:

**1. Install WSL (once, if you do not have it yet):**

Open PowerShell **as administrator** (right click → "Run as administrator") and
type:

```powershell
wsl --install
```

This installs Ubuntu by default. If it asks you to restart the PC, do so. After
restarting (or if it was not needed), look for **"Ubuntu"** in the Start menu
and open it. The first time it asks you to create a Linux user and password
(anything you like; it does not have to match your Windows account). That window
is your Linux terminal.

**2. In that Ubuntu window, install the tools:**

Copy and paste this (one line, then Enter; it asks for the password you just
created):

```bash
sudo apt update && sudo apt install -y whatweb testssl.sh nmap masscan
```

If `testssl.sh` is not available in your Ubuntu version (some versions do not
package it), install it this way instead:

```bash
git clone --depth 1 https://github.com/drwetter/testssl.sh.git ~/testssl.sh
sudo ln -s ~/testssl.sh/testssl.sh /usr/local/bin/testssl.sh
```

**3. Start NetScan from inside WSL** (not with `netscan.bat`, which is only for
the native Windows NetScan). Your `C:\` drive is visible from WSL under
`/mnt/c/`, so you go into the same repository you already have:

```bash
cd /mnt/c/path/to/netscan
./install.sh
./netscan.sh up
```

`./install.sh` installs RustScan and nuclei just like `install.bat` does on
Windows (and detects that `whatweb`/`testssl.sh` are already there from step 2),
and creates its own virtual environment in `backend/.venv-linux`, **separate**
from the `backend/.venv` used by Windows even though it is the same checkout seen
from `/mnt/c/`: a Windows venv (`Scripts/python.exe`) and a Linux one
(`bin/python`) break each other if they share a folder. `./netscan.sh up` starts
the API and the dashboard and opens the browser; if it does not open, go to
`http://localhost:8600`. WSL2 shares the network with Windows, so it works like
the native one.

If `python3 -m venv` fails with `ensurepip is not available` (Ubuntu ships the
`venv` module as a separate package), `install.sh` detects it, installs the
missing package (`python3.XX-venv`) and retries.

**4. Check that you see them all:**

```bash
./netscan.sh doctor
```

You should see all 6 in green (or "OK") except `masscan`, which shows as
detected but is not used by the engine yet (see the table below).

> You now have two *separate* NetScans: the native Windows one (`netscan.bat`,
> with 3 tools) and the WSL one (`netscan.sh`, with all 6). You do not need to
> uninstall the Windows one. To start the WSL one when the PC boots, create a
> Windows scheduled task that runs `wsl ./netscan.sh up --no-browser`.

| Tool | Native Windows (`install.bat`) | WSL (`install.sh`) | Used by the engine? |
|---|---|---|---|
| nmap | ✅ | ✅ | Yes |
| RustScan | ✅ | ✅ | Yes |
| nuclei | ✅ | ✅ | Yes |
| whatweb | ❌ | ✅ | Yes |
| testssl.sh | ❌ | ✅ | Yes |
| masscan | ❌ | ✅ (via apt) | Not yet, only detected |

### Web service on Linux (systemd)

To run NetScan as a **web service** reachable on the LAN:

```bash
./install.sh --system
```

This creates `/etc/netscan/netscan.env` (bound to `0.0.0.0:8600` + a
**generated API token**), installs the `netscan.service` unit with the network
capabilities it needs (`CAP_NET_RAW`) and starts it. The dashboard is at
`http://<server-ip>:8600/`.

```bash
systemctl status netscan        # service status
journalctl -u netscan -f        # live logs
cat /etc/netscan/netscan.env    # get the token back if you no longer have it
```

The first time the dashboard makes a request without a valid token, a dialog
asking for it opens by itself (it is then saved in the browser); you can also
open it any time with the key icon 🔑 in the header, for example to change it
after rotating the token.

Manually (without systemd), as a foreground service:

```bash
NETSCAN_API_HOST=0.0.0.0 NETSCAN_API_TOKEN=my-token \
  ./netscan.sh up --no-browser --port 8600
```

Other useful commands: `netscan speedtest` (network speed test),
`netscan doctor` (full diagnosis), `netscan scan --full`.

### Proxmox LXC (one command from the host)

To run NetScan in its own container, visible from the whole LAN, from the
**Proxmox host shell** (not inside a container):

```bash
curl -fsSLO https://raw.githubusercontent.com/abarriuso/netscan/main/packaging/proxmox/create-lxc.sh
curl -fsSLO https://raw.githubusercontent.com/abarriuso/netscan/main/packaging/proxmox/bootstrap-lxc.sh
chmod +x create-lxc.sh
./create-lxc.sh
```

(`bootstrap-lxc.sh` has to sit next to `create-lxc.sh`, which copies it into the
new container; you do not run it yourself.) If you would rather not leave those
two files on the host, use this command. As it does not find `bootstrap-lxc.sh`
next to it, it fetches it into a temporary file in `/tmp`:

```bash
VMID=201 OS_TEMPLATE=ubuntu-26.04-standard bash -c "$(curl -fsSL https://raw.githubusercontent.com/abarriuso/netscan/main/packaging/proxmox/create-lxc.sh)"
```

To delete the two files when you are done:

```bash
rm -f create-lxc.sh bootstrap-lxc.sh
```

In a terminal, it asks for the VMID, name, template, bridge and IP one by one
(Enter accepts the proposed value). It does not ask for anything already set
through an environment variable, and with no real terminal (from a pipe or
something automated) it asks nothing and uses the defaults.

It creates an unprivileged CT with **Ubuntu 26.04 LTS** (any Debian/Ubuntu
template works, see `OS_TEMPLATE`), 2 vCPU and **2 GB of RAM**. 1 GB is not
enough: `oom-kill` kills the service halfway through the install, especially
while building the dashboard. Then it starts the CT, clones the repository
inside, runs `install.sh --system` and prints the dashboard URL and where the
token is.

Everything can be set through environment variables (`VMID`, `CT_NAME`,
`BRIDGE`, `IP`, `CORES`, `MEMORY_MB`, `OS_TEMPLATE`, ...); the full list is in
the header of `packaging/proxmox/create-lxc.sh`. For example, to use Debian 12
instead of Ubuntu without being asked for the template:

```bash
OS_TEMPLATE=debian-12-standard ./create-lxc.sh
```

The install does not need you there. `install.sh` and `bootstrap-lxc.sh` silence
the `needrestart` dialog of Debian/Ubuntu, which would leave `apt-get install`
hanging for a key that never arrives through `pct exec`, and they install
Node.js 20+ if the container does not have it, so the dashboard can be built.

**Check `BRIDGE` before creating the container** (default `vmbr0`). It must be a
bridge connected to your physical LAN, not NAT or an isolated SDN zone, because
the ARP scan only discovers what is on its own L2 segment. It cannot be fixed
from inside the container afterwards.

If you already have a Linux CT/VM (with a properly connected network) and only
want the install part, `bootstrap-lxc.sh` on its own is enough, run as root
inside the container:

```bash
curl -fsSL https://raw.githubusercontent.com/abarriuso/netscan/main/packaging/proxmox/bootstrap-lxc.sh | bash
```

### Docker (Linux host)

```bash
cp netscan.example.yaml netscan.yaml
docker compose up --build -d
# API + dashboard on http://localhost:8600
```

A single image builds the dashboard and serves it together with the API on port
8600, like `netscan up`. The container uses host networking
(`network_mode: host`) so that ARP discovery sees your LAN, which needs a
**Linux** Docker host; on Docker Desktop (Windows/macOS) use the native install
or WSL instead.

By default it only listens on `127.0.0.1`. To reach the dashboard from other
machines, put both variables in a `.env` file next to `docker-compose.yml`:

```bash
NETSCAN_API_HOST=0.0.0.0
NETSCAN_API_TOKEN=a-long-random-token
```

## Configuration

All configuration lives in `netscan.yaml` (see `netscan.example.yaml`) and can
be overridden with `NETSCAN_*` environment variables:

```bash
NETSCAN_PROXMOX__0__TOKEN_SECRET=xxxx   # token secret for pve1
NETSCAN_TRUENAS__0__API_KEY=xxxx
NETSCAN_NOTIFY_URLS__0=ntfy://ntfy.sh/my-topic
```

`netscan.yaml` and `config.local.yaml` are git-ignored, but secrets should still
**always** go in environment variables, never in the YAML file.

### Credentials you need

| Service | What to create | Where |
|---|---|---|
| Proxmox VE | API token (`PVEAPIToken`) | Datacenter → Permissions → API Tokens |
| TrueNAS | API key | UI → Credentials → API Keys |
| AdGuard Home | web UI user/password | — |
| Pi-hole | admin password | — (API v6) |

## REST API (excerpt)

| Endpoint | Description |
|---|---|
| `POST /api/scans` | Start a scan (`{"full": true}`) |
| `GET /api/scans/latest` | Latest full result |
| `GET /api/scans/progress` · `WS /ws/progress` | Live progress |
| `GET /api/devices` · `PATCH /api/devices/{mac}` | Inventory and trust |
| `GET /api/alerts` · `POST /api/alerts/{id}/ack` | Alerts |
| `GET /api/integrations/proxmox\|truenas\|adguard\|pihole\|custom` | Integration health |
| `GET /api/overview` · `GET /api/capabilities` | Summary and toolchain |
| `GET /api/system` · `GET /api/status` | Server/host/frontend status (all in one) |
| `GET /api/metrics/summary` | Aggregated quality metrics |
| `GET /api/devices/{mac}/metrics` | Latency/jitter/quality history |
| `POST /api/devices/{mac}/speedtest` | On-demand speed test for a device |
| `POST /api/devices/{mac}/wake` | Wake-on-LAN |
| `GET /api/devices/{mac}/profile` · `/timeline` · `/uptime` | Everything known about a device, its event history, its availability |
| `GET /api/live` | Live monitor snapshot (per-device state, LAN/gateway/WAN series) |
| `GET /api/uptime?hours=24&slots=48` | Availability, coverage, outages and MTTR per device |
| `GET /api/map` · `GET /api/ipmap` | Network map nodes (role, risk, RTT) · IP address map |
| `GET /api/security` | Risk ranking, exposure, certificates, findings, gateway integrity |
| `GET /api/export/devices?format=csv\|json` | Inventory export |
| `GET /api/events?since=N` · `WS /ws/events` | Event feed (the terminal) |
| `POST /api/tools/{ping,traceroute,dns,dns-bench,tcp,portscan,http,tls,subnet,mac}` | Diagnostics toolbox |
| `POST /api/alerts/ack-all` | Acknowledge every alert |
| `GET /metrics` | Prometheus exposition (seconds, ratios 0–1) |

With the dashboard built, the API **and** the web UI are served on the same port
(`/` = dashboard, `/api/...` = API). Interactive docs at
`http://localhost:8600/docs` (OpenAPI).

### Error messages

API errors arrive as JSON `{"detail": "..."}` with a readable message, which the
dashboard shows in a toast. An unexpected server error returns a `500` with its
`detail`; the traceback stays in the NetScan log.

| Code | Meaning | What to check |
|---|---|---|
| `400` | Malformed request (e.g. invalid network range) | Check the request body/parameters |
| `401` | Missing or wrong token | Set the token in the dashboard (key icon) or `NETSCAN_API_TOKEN` |
| `403` | Origin not allowed, or no token while reaching the API by a non-localhost name | Add the origin to `NETSCAN_API_CORS_ORIGINS`; without `NETSCAN_API_TOKEN` only `localhost`/`127.0.0.1` are accepted |
| `404` | Resource does not exist (e.g. no scan yet) | Run a scan; check the MAC/path |
| `409` | Conflict (e.g. a scan is already running) | Wait for the running scan to finish |
| `413` | File too large (e.g. integration logo) | The logo cannot exceed 2 MB |
| `415` | Unsupported content type | Upload PNG/JPG/SVG for the logo |
| `422` | Field validation failed | The `detail` lists which field fails |
| `429` | Ten different wrong tokens from your address within a minute | Wait a minute; until then the right token is refused too |
| `500` | Unhandled internal error | Check the NetScan logs (see below) |

## Troubleshooting

- **The dashboard loads blank / no data appears.** Check that the API answers:
  `curl http://localhost:8600/api/health` must return `{"status":"ok"}`. If not,
  the service is not running (see systemd above).
- **`401` when opening the dashboard.** A token is set on the server but the
  browser does not have it. Press the key icon in the header and enter it; it is
  saved in the browser. The token is `NETSCAN_API_TOKEN`.
- **The port is already in use.** Change `NETSCAN_API_PORT` (and
  `NETSCAN_API_HOST` if you only want to listen on localhost). On Linux:
  `ss -tlnp | grep 8600` shows what is using it.
- **The ARP scan finds no devices.** Without privileges NetScan now falls back
  to an ICMP sweep + the OS ARP cache by itself (the header shows "ICMP sweep
  (no admin)"); it covers the local segment but refuses networks larger than a
  /20. A raw ARP scan needs privileges (on Linux, `cap_net_raw` or root; the
  systemd service already grants it). In LXC, the container must be bridged
  onto the same VLAN you want to scan.
- **What is NetScan doing right now?** Open the terminal (key `` ` ``): every
  probe, request and command is there, with its timing. Filter by source or
  level, or export it as a `.log` for a bug report.
- **`403` / CORS errors from another machine.** Add the browser's origin (e.g.
  `http://192.168.1.50:3000`) to `NETSCAN_API_CORS_ORIGINS` (comma-separated
  list; with Docker, set `api_cors_origins` in `netscan.yaml`).
- **An integration (Proxmox/TrueNAS/AdGuard) shows red.** Check the URL,
  credentials and that the target is reachable from the NetScan host. The
  integration error's `detail` says what failed (DNS, TLS, auth…).
- **Where are the logs?** In `NETSCAN_DATA_DIR/netscan.log` (as well as standard
  output). With systemd: `journalctl -u netscan -f`.

## Development

```bash
cd backend
pytest                    # full suite
ruff check .              # lint
ruff format --check .     # formatting
mypy src/netscan          # types

cd ../frontend
pnpm lint && pnpm typecheck && pnpm build
```

CI in `.github/workflows/ci.yml`: Ubuntu/Windows × Python 3.11/3.12 matrix,
frontend lint+build, dependency licence check, vulnerability audit
(`pip-audit` + `pnpm audit`) and automatic releases when `v*` tags are pushed
(backend + Windows installer + Linux bundle, see `release.yml`).

## Layout

```
├── backend/src/netscan/
│   ├── scanner/        # discovery (ARP/sweep), icmp, enrich, mDNS, fingerprint, tools, speed, engine
│   ├── events.py       # event bus behind the terminal (/ws/events)
│   ├── live.py         # live monitor: probe chain, hysteresis, uptime buckets
│   ├── insights.py     # uptime, map, IP map, security report, Prometheus
│   ├── classify.py · security.py · diag.py   # roles · risk score · toolbox
│   ├── db/             # SQLModel: inventory, scans, alerts, metric samples
│   ├── integrations/   # proxmox · truenas · adguard · pihole
│   ├── api/            # FastAPI + WebSocket + scheduler + static dashboard
│   ├── alerts/         # Apprise
│   ├── system.py       # host/process/frontend status (psutil)
│   ├── config.py       # YAML + env (pydantic-settings)
│   └── cli.py          # typer: up · scan · speedtest · doctor · caps · serve · wake
├── frontend/src/
│   ├── sections/       # Header, StatCards, SystemStatus, DevicesTable, Integrations…
│   ├── components/     # Logo, HeroTitle, metrics.tsx (animated number, gauge, quality badge)
│   ├── hooks/          # polling + WebSocket + animations
│   └── lib/api.ts      # REST/WS client
├── packaging/
│   ├── windows/        # netscan.iss (Inno Setup → NetScan-Setup.exe)
│   └── linux/          # netscan.service (systemd) · netscan.desktop
├── install.sh · netscan.sh   # Linux/macOS installer and launcher
├── install.bat · netscan.bat # Windows installer and launcher
├── docker/             # Dockerfile: API + dashboard in one image
├── legacy/             # the original netscan.py (historical reference)
└── .github/workflows/  # CI + release + installer + dependabot
```

## Licences

NetScan is released under **GPL-2.0-or-later** (required by scapy,
GPL-2.0-only). The imported dependencies are compatible (MIT/BSD/Apache/LGPL).
The GPL/AGPL/NPSL tools (nmap, RustScan, masscan, nuclei, whatweb, testssl.sh)
**are not distributed**: they are invoked as external processes when installed
("mere aggregation"), and without them NetScan skips that feature. Full
attribution in [NOTICE](NOTICE).

## Contributing

See [CONTRIBUTING.md](docs/CONTRIBUTING.md). Issues and PRs welcome.
