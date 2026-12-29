# NetScan: monitor de red y sistemas para homelabs

[![CI](https://github.com/abarriuso/netscan/actions/workflows/ci.yml/badge.svg)](https://github.com/abarriuso/netscan/actions/workflows/ci.yml)
[![License: GPL v2+](https://img.shields.io/badge/license-GPL--2.0--or--later-blue.svg)](LICENSE)
[![Python 3.11+](https://img.shields.io/badge/python-3.11%2B-blue.svg)](https://www.python.org/)

[English](README.md) · **Español**

NetScan escanea tu red local, guarda un inventario de los equipos y avisa cuando
aparece uno nuevo o se cae alguno. También muestra el estado de **Proxmox VE**,
**TrueNAS**, **AdGuard Home** y **Pi-hole**, y de cualquier otro servicio que
añadas como marcador con su logo. Las integraciones se configuran desde la web.

**[→ Instalar en un comando](#instalación-en-un-comando)** · [Guía del dashboard](docs/DASHBOARD.es.md) · [Docker](#docker-host-linux) · [Proxmox LXC](#proxmox-lxc-un-comando-desde-el-host) · [Configuración](#configuración) · [API REST](#api-rest-extracto) · [Problemas frecuentes](#resolución-de-problemas)

![Dashboard de NetScan: cabecera, pestañas y la pestaña Resumen](docs/screenshots/dashboard.es.png)

<sub>Las capturas salen de una instancia de demostración con un homelab ficticio (31 equipos en 192.168.10.0/24, 27 días de historial): los datos son inventados y el dashboard es el real.</sub>

> [!WARNING]
> **Proyecto en desarrollo.** NetScan está en desarrollo activo: la API, el
> esquema de la base de datos y la configuración pueden cambiar entre
> versiones sin compatibilidad hacia atrás. Úsalo en tu red local y no
> expongas el dashboard a Internet.

## El dashboard

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/screenshots/live.es.png" alt="Pestaña: En vivo"><br><b>En vivo</b>: qué está arriba ahora mismo, y si falla tu red o tu operadora</td>
    <td width="50%" valign="top"><img src="docs/screenshots/devices.es.png" alt="Pestaña: Dispositivos"><br><b>Dispositivos</b>: el inventario completo de la red</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><img src="docs/screenshots/map.es.png" alt="Pestaña: Mapa"><br><b>Mapa</b>: dónde está cada equipo</td>
    <td width="50%" valign="top"><img src="docs/screenshots/security.es.png" alt="Pestaña: Seguridad"><br><b>Seguridad</b>: puertos expuestos y riesgo de cada equipo</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><img src="docs/screenshots/analytics.es.png" alt="Pestaña: Analítica"><br><b>Analítica</b>: cómo evoluciona la red</td>
    <td width="50%" valign="top"><img src="docs/screenshots/integrations.es.png" alt="Pestaña: Integraciones"><br><b>Integraciones</b>: Proxmox VE, TrueNAS, AdGuard Home, Pi-hole</td>
  </tr>
</table>

Son nueve pestañas, más una terminal, un perfil por equipo y un tutorial. **[Guía del dashboard, pestaña a pestaña →](docs/DASHBOARD.es.md)**

Cada número tiene unidad y fórmula definidas: ver
[docs/METRICS.md](docs/METRICS.md) (en inglés).

`netscan.sh doctor` / `netscan.bat doctor` comprueba la instalación antes de arrancar:

<p align="center">
  <img src="docs/screenshots/doctor-cli.png" width="760" alt="netscan doctor: tabla de diagnóstico en terminal">
</p>

```
┌────────────────────────────────────────────────────────────────┐
│  backend/   Python 3.11+ · FastAPI · SQLite · scapy            │
│  frontend/  React 19 · TypeScript · Vite · Tailwind · shadcn   │
│  CI/CD      GitHub Actions (lint · mypy · pytest · build)      │
│  Licencia   GPL-2.0-or-later                                   │
└────────────────────────────────────────────────────────────────┘
```

## Instalación en un comando

**Windows:**

```bat
install.bat --run
```

**Linux / macOS / WSL:**

```bash
chmod +x install.sh netscan.sh && ./install.sh --run
```

El script instala Python y Node si faltan, crea el entorno virtual, instala el
backend y las herramientas externas que puede (`nmap`, `RustScan`, `nuclei`…),
compila el dashboard, lo arranca y abre `http://localhost:8600`. Las opciones
(`--minimal`, `--system`, instalador de Windows, Docker, WSL con las 6
herramientas) están en [Arranque rápido](#arranque-rápido).

## Qué hace

**Descubrimiento y fingerprinting**
- ARP scan (scapy) con lookup de vendor por OUI. **Sin permisos de
  administrador**, barrido ICMP + caché ARP del sistema (mismo resultado en el
  segmento local)
- ICMP nativo (`IcmpSendEcho` en Windows, sockets ICMP en Linux/macOS): RTT por
  debajo del milisegundo, sin lanzar un proceso `ping` por sondeo
- Rol inferido por equipo (gateway, hipervisor, NAS, servidor, PC, móvil,
  impresora, multimedia, cámara, IoT, equipo de red, VM) con sus motivos
- mDNS/Bonjour (zeroconf) para nombrar IoT que no responden a DNS inverso
- Escaneo de puertos multihilo + heurística de OS
- Fingerprint HTTP/TLS de las web UIs: título, `Server`, emisor del
  certificado, caducidad y autofirmados
- Herramientas externas opcionales, que se usan solo si están instaladas:
  `nmap -sV` para versiones reales de servicio, RustScan, nuclei, whatweb,
  testssl.sh (ver [Licencias](#licencias))

**Monitorización en vivo y uptime**
- Cada equipo se sondea cada 5 s (ICMP → TCP → ARP); caído tras 3 fallos seguidos
- Disponibilidad, cobertura, caídas y MTTR por equipo; RTT y pérdida del
  gateway y de Internet para distinguir "mi LAN" de "mi operador"
- Endpoint Prometheus `/metrics` para Grafana

**Seguridad**
- Riesgo 0–100 por equipo con factores desglosados (servicios de riesgo, TLS,
  certificados, hallazgos de nuclei/testssl, confianza, MACs aleatorias)
- Alertas de puertos abiertos/cerrados, conflictos de IP y **cambio de MAC del
  gateway** (el indicio de ARP spoofing)

**Inventario vivo (SQLite)**
- Cada escaneo se compara con el inventario persistido; historial por equipo
- Alertas de **dispositivo nuevo** (detección de intrusos casera), cambio de
  IP↔MAC y dispositivo caído/de vuelta
- Marca dispositivos como "de confianza" desde el dashboard
- Notificaciones vía Apprise: ntfy, Telegram, Discord y +80 servicios

**Integraciones homelab**
- **Proxmox VE** (múltiples nodos/clusters): estado de VMs y CTs
- **TrueNAS** CORE/SCALE: pools y alertas del sistema (la API recoge también
  discos y resultados SMART, pero el panel aún no los dibuja)
- **AdGuard Home** y **Pi-hole** (API v6): consultas DNS, bloqueos, clientes
  (cruzable con el inventario de red)
- Marcadores personalizados para cualquier otro servicio: nombre, URL y
  logo propio, con comprobación de arriba/abajo
- Todo se añade, edita y borra **desde la propia web**, sin tocar
  `netscan.yaml` a mano (las instancias definidas ahí siguen funcionando,
  de solo lectura en el panel)

**Speed test y métricas de calidad**
- Test de velocidad por dispositivo: **latencia** media/mín/máx, **jitter**,
  **pérdida de paquetes**, **tiempo de handshake TCP por puerto** y, opcional,
  **throughput real (Mbps)** por HTTP
- Puntuación de **calidad 0–100** por dispositivo e histórico de muestras
- Botón de speed test bajo demanda en cada fila del dashboard

**Estado del sistema**
- Panel con el estado del **servidor (backend)** y del **frontend**:
  uptime, peticiones servidas, escaneos, clientes WebSocket, auth, scheduler
- Métricas del host vía `psutil`: CPU (por núcleo), RAM/swap, discos, y
  **tráfico en vivo por interfaz** (↓/↑), con **link speed** del adaptador
- Medidores y contadores **animados** (sin parpadeos; respeta `prefers-reduced-motion`)

**Dashboard**
- Tabla densa de dispositivos con puertos, latencia/jitter/pérdida/calidad,
  tooltips de versión y filtrado
- **Columnas ordenables** (host/IP/latencia/jitter/pérdida/calidad; los valores
  sin dato caen siempre al final) y, en móvil, tarjetas apiladas que conservan
  todas las métricas en vez de ocultar columnas
- Animaciones pequeñas (copiar IP/MAC al clic, botones, columna activa, entrada
  de filas), que respetan `prefers-reduced-motion`
- Paneles de Proxmox/TrueNAS/AdGuard/Pi-hole con salud de pools y guests, más
  gestor de integraciones (alta/edición/borrado) y marcadores personalizados
- Progreso de escaneo en vivo por WebSocket, con aviso visible si cae a sondeo HTTP
- Feed de alertas con acknowledge
- Avisos (toasts) con el mensaje real de la API en cada acción (trust, speed
  test, Wake-on-LAN, copiar)
- Interfaz en inglés y en español, con selector en la cabecera (arranca en el
  idioma del navegador)

## Cómo funciona

Un único proceso sirve la API, el panel y las tareas en segundo plano; la CLI
llama directamente al mismo motor de escaneo. Más detalle y las decisiones de
diseño en [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

```mermaid
flowchart LR
  subgraph clients[" "]
    UI["Panel web<br/>React 19 · Vite · Tailwind"]
    CLI["CLI (typer)<br/>up · scan · doctor · speedtest"]
  end
  subgraph proc["netscan (un proceso, puerto 8600)"]
    API["FastAPI<br/>REST + WebSocket /ws/progress"]
    SCHED["Planificador<br/>escaneos periódicos"]
    ENGINE["engine.run_scan()"]
    STORE[("SQLite<br/>inventario · escaneos · alertas · métricas")]
    LIVE["LiveMonitor<br/>ping a los equipos conocidos"]
    INTEG["integrations.collect_all()"]
    SYS["system.py<br/>métricas del host (psutil)"]
    NOTIFY["Apprise<br/>ntfy · Telegram · Discord…"]
  end
  UI <-->|REST / WebSocket| API
  CLI --> ENGINE
  API --> ENGINE
  SCHED --> ENGINE
  ENGINE -->|record_scan: diff por MAC| STORE
  STORE -->|alertas nuevas| NOTIFY
  API --> STORE & LIVE & INTEG & SYS
  ENGINE --> LAN(("LAN"))
  LIVE --> LAN
  INTEG --> PVE["Proxmox VE"] & TN["TrueNAS"] & AG["AdGuard Home"] & PH["Pi-hole"]
```

Qué hace un escaneo, etapa a etapa (cada herramienta opcional se salta sin
error si no está instalada):

```mermaid
flowchart TD
  A["Barrido ARP (scapy)<br/>todos los equipos del segmento L2"] --> B["Fabricante por OUI + nombres mDNS<br/>hilo principal: no son thread-safe"]
  B --> C["Enriquecimiento por equipo, pool de hilos"]
  C --> C1["DNS inverso · ping"]
  C --> C2["puertos abiertos: RustScan en todo el rango,<br/>o el escáner propio multihilo"]
  C2 --> C3["versiones con nmap -sV (+ SO)"]
  C --> C4["huella HTTP/TLS:<br/>título, servidor, certificado"]
  C --> C5["test de velocidad: latencia, jitter,<br/>pérdida, caudal (opcional)"]
  C1 & C3 & C4 & C5 --> D["interfaces web → nuclei · whatweb · testssl.sh<br/>(solo si están instaladas; nuclei acotado)"]
  D --> E["record_scan: diff con el inventario, por MAC"]
  E -->|MAC desconocida| F1["new_device"]
  E -->|cambio IP ↔ MAC| F2["mac_changed"]
  E -->|equipo ausente| F3["device_down"]
  F1 & F2 & F3 --> G["Notificación con Apprise"]
```

## Arranque rápido

Tras instalar, **`netscan up`** arranca la API **y** el dashboard integrado en
un único proceso y puerto (`http://localhost:8600`) y abre el navegador.

**Windows:**

```bat
install.bat --run
```

Instala Python/Node (vía winget si faltan), crea el venv, instala el backend,
las herramientas externas (nmap, RustScan, nuclei, Npcap), **compila el
dashboard** y con `--run` lo lanza. Luego basta con:

```bat
netscan.bat up            REM  API + dashboard + navegador (auto-elevado)
```

`install.bat --minimal` omite las herramientas externas. Sin argumentos,
`netscan.bat` ya ejecuta `up`.

**Linux / macOS:**

```bash
chmod +x install.sh netscan.sh
./install.sh --run        # instala todo y lanza (o ./install.sh a secas)
./netscan.sh up           # API + dashboard + navegador (se auto-eleva con sudo)
```

`./install.sh` detecta apt/dnf/pacman/brew para las dependencias del sistema. Lo
que no puede instalar se lo salta.

**Instalador de Windows (programa normal):**

```bat
winget install JRSoftware.InnoSetup
iscc packaging\windows\netscan.iss        REM  -> packaging\windows\Output\NetScan-Setup.exe
```

`NetScan-Setup.exe` aparece en "Agregar o quitar programas", crea accesos en
el menú Inicio y deja todo listo. En CI lo compila `installer.yml`
(`workflow_dispatch` o reutilizado por `release.yml`), que también genera el
paquete Linux (`.tar.gz` con backend + `frontend/dist` + `install.sh`) y
adjunta ambos, junto al paquete Python, a cada release de un tag `v*`.

> **Si una herramienta recién instalada no aparece en `netscan doctor` o
> `netscan caps`**, cierra y reabre la terminal (o el dashboard). En Windows,
> cambiar el PATH de usuario no actualiza las ventanas ya abiertas ni los accesos
> directos. `install.bat` lo resuelve en su propia ejecución; solo afecta a las
> consolas abiertas *antes* de instalar.

### Windows con las 6 herramientas

NetScan puede usar **6 herramientas externas**: `nmap`, `RustScan`, `nuclei`,
`whatweb`, `testssl.sh` y `masscan` (esta última la detecta, pero aún no la
usa). Se lanzan desde el menú "acciones" del dashboard o con
`netscan scan --full`.

**`install.bat` (Windows nativo) solo puede instalar 3 de las 6**: `nmap`,
`RustScan` y `nuclei` (con winget, o con una descarga verificada por SHA256).
`whatweb` y `testssl.sh` son herramientas de Linux (una gema de Ruby y un script
de bash sobre OpenSSL) sin versión nativa de Windows. `masscan` compila en
Windows, pero no tiene un paquete winget mantenido, así que tampoco se instala.

Para tener las 6, ejecuta NetScan dentro de **WSL** (Linux dentro de Windows).
Primero se instala WSL y luego NetScan dentro:

**1. Instala WSL (una vez, si no lo tienes ya):**

Abre PowerShell **como administrador** (clic derecho → "Ejecutar como
administrador") y escribe:

```powershell
wsl --install
```

Esto instala Ubuntu por defecto. Si te pide reiniciar el PC, reinicia.
Después de reiniciar (o si no hacía falta), busca **"Ubuntu"** en el menú
de inicio y ábrelo. La primera vez te pedirá crear un usuario y contraseña
de Linux (pon lo que quieras, no tiene que coincidir con tu cuenta de Windows).
Esa ventana es tu terminal de Linux.

**2. Dentro de esa ventana de Ubuntu, instala las herramientas:**

Copia y pega esto (una línea, luego Enter; te pedirá la contraseña que
acabas de crear):

```bash
sudo apt update && sudo apt install -y whatweb testssl.sh nmap masscan
```

Si `testssl.sh` no aparece disponible en tu versión de Ubuntu (algunas
versiones no lo traen empaquetado), instálalo así en su lugar:

```bash
git clone --depth 1 https://github.com/drwetter/testssl.sh.git ~/testssl.sh
sudo ln -s ~/testssl.sh/testssl.sh /usr/local/bin/testssl.sh
```

**3. Arranca NetScan desde dentro de WSL** (no con `netscan.bat`, que es solo
para el NetScan nativo de Windows). Tu disco `C:\` se ve desde WSL en
`/mnt/c/`, así que entras al mismo repo que ya tienes:

```bash
cd /mnt/c/ruta/a/netscan
./install.sh
./netscan.sh up
```

`./install.sh` instala RustScan y nuclei igual que hace `install.bat` en
Windows (y detecta que `whatweb`/`testssl.sh` ya están, del paso 2), y crea
su propio entorno virtual en `backend/.venv-linux`, **separado** del
`backend/.venv` que usa Windows aunque sea el mismo checkout visto desde
`/mnt/c/`: un venv de Windows (`Scripts/python.exe`) y uno de Linux
(`bin/python`) se estropean si comparten carpeta. `./netscan.sh up` arranca la
API y el dashboard y abre el navegador; si no se abre, entra en
`http://localhost:8600`. WSL2 comparte red con Windows, así que funciona igual
que el nativo.

Si `python3 -m venv` falla con `ensurepip is not available` (Ubuntu separa
el módulo `venv` en un paquete aparte), `install.sh` lo detecta, instala el
paquete que falta (`python3.XX-venv`) y reintenta.

**4. Comprueba que las ves todas:**

```bash
./netscan.sh doctor
```

Deberías ver las 6 en verde (o "OK") salvo `masscan`, que aparece detectada
pero el motor todavía no la usa (ver tabla más abajo).

> Ahora tienes dos NetScan *separados*: el nativo de Windows (`netscan.bat`, con
> 3 herramientas) y el de WSL (`netscan.sh`, con las 6). No hace falta
> desinstalar el de Windows. Para que el de WSL arranque al encender el PC, crea
> una tarea programada de Windows que lance `wsl ./netscan.sh up --no-browser`.

| Herramienta | Windows nativo (`install.bat`) | WSL (`install.sh`) | ¿El motor la usa? |
|---|---|---|---|
| nmap | ✅ | ✅ | Sí |
| RustScan | ✅ | ✅ | Sí |
| nuclei | ✅ | ✅ | Sí |
| whatweb | ❌ | ✅ | Sí |
| testssl.sh | ❌ | ✅ | Sí |
| masscan | ❌ | ✅ (vía apt) | Todavía no, solo la detecta |

### Servicio web en Linux (systemd)

Para dejar NetScan como **servicio web** accesible en la LAN:

```bash
./install.sh --system
```

Esto crea `/etc/netscan/netscan.env` (bind a `0.0.0.0:8600` + **token de API
generado**), instala la unidad `netscan.service` con las capacidades de red
necesarias (`CAP_NET_RAW`) y la arranca. El dashboard queda en
`http://<ip-del-servidor>:8600/`.

```bash
systemctl status netscan        # estado del servicio
journalctl -u netscan -f        # logs en vivo
cat /etc/netscan/netscan.env    # recuperar el token si ya no lo tienes a mano
```

La primera vez que el dashboard hace una petición sin token válido, se abre
solo un diálogo pidiéndolo (guardado luego en el navegador); también puedes
abrirlo cuando quieras con el icono de llave 🔑 del header, por ejemplo para
cambiarlo tras rotar el token.

Manual (sin systemd), como servicio en primer plano:

```bash
NETSCAN_API_HOST=0.0.0.0 NETSCAN_API_TOKEN=mi-token \
  ./netscan.sh up --no-browser --port 8600
```

Otros comandos útiles: `netscan speedtest` (test de velocidad de la red),
`netscan doctor` (diagnóstico completo), `netscan scan --full`.

### Proxmox LXC (un comando desde el host)

Para correr NetScan en su propio contenedor, visible desde toda la LAN,
desde la **shell del host Proxmox** (no dentro de un contenedor):

```bash
curl -fsSLO https://raw.githubusercontent.com/abarriuso/netscan/main/packaging/proxmox/create-lxc.sh
curl -fsSLO https://raw.githubusercontent.com/abarriuso/netscan/main/packaging/proxmox/bootstrap-lxc.sh
chmod +x create-lxc.sh
./create-lxc.sh
```

(`bootstrap-lxc.sh` tiene que quedar junto a `create-lxc.sh`, que lo copia
dentro del contenedor nuevo; no hace falta ejecutarlo a mano.) Si prefieres no
dejar esos dos ficheros en el host, usa este comando. Como no encuentra
`bootstrap-lxc.sh` a su lado, lo baja a un temporal en `/tmp`:

```bash
VMID=201 OS_TEMPLATE=ubuntu-26.04-standard bash -c "$(curl -fsSL https://raw.githubusercontent.com/abarriuso/netscan/main/packaging/proxmox/create-lxc.sh)"
```

Para borrar los dos ficheros cuando termines:

```bash
rm -f create-lxc.sh bootstrap-lxc.sh
```

Si lo lanzas en una terminal, te pregunta VMID, nombre, plantilla, bridge e IP
uno a uno (Enter acepta el valor propuesto). No pregunta lo que ya venga fijado
por variable de entorno, y sin una terminal real (desde un pipe o algo
automatizado) no pregunta nada y usa los valores por defecto.

Crea un CT sin privilegiar con **Ubuntu 26.04 LTS** (vale cualquier plantilla
Debian/Ubuntu, ver `OS_TEMPLATE`), 2 vCPU y **2 GB de RAM**. Con 1 GB no llega:
`oom-kill` mata el servicio a mitad de instalación, sobre todo al compilar el
dashboard. Después lo arranca, clona el repo dentro, ejecuta
`install.sh --system` e imprime la URL del dashboard y dónde está el token.

Todo se puede ajustar por variable de entorno (`VMID`, `CT_NAME`, `BRIDGE`,
`IP`, `CORES`, `MEMORY_MB`, `OS_TEMPLATE`, ...); la lista completa está en la
cabecera de `packaging/proxmox/create-lxc.sh`. Por ejemplo, para usar Debian 12
en vez de Ubuntu sin que te pregunte la plantilla:

```bash
OS_TEMPLATE=debian-12-standard ./create-lxc.sh
```

La instalación no necesita que estés delante. `install.sh` y `bootstrap-lxc.sh`
silencian el diálogo de `needrestart` de Debian/Ubuntu, que dejaría el
`apt-get install` colgado esperando una tecla que no llega por `pct exec`, e
instalan Node.js 20+ si el contenedor no lo trae, para poder compilar el
dashboard.

**Revisa `BRIDGE` antes de crear el contenedor** (por defecto `vmbr0`). Tiene que
ser un bridge conectado a tu LAN física, no NAT ni una zona SDN aislada, porque
el escaneo ARP solo descubre lo que está en su mismo segmento L2. Desde dentro
del contenedor no se puede arreglar después.

Si ya tienes un CT/VM Linux creado (con red bien conectada) y solo quieres
la parte de instalación, basta con `bootstrap-lxc.sh` a solas, ejecutado
como root dentro del contenedor:

```bash
curl -fsSL https://raw.githubusercontent.com/abarriuso/netscan/main/packaging/proxmox/bootstrap-lxc.sh | bash
```

### Docker (host Linux)

```bash
cp netscan.example.yaml netscan.yaml
docker compose up --build -d
# API + dashboard en http://localhost:8600
```

Una sola imagen compila el dashboard y lo sirve junto a la API en el puerto
8600, igual que `netscan up`. El contenedor usa la red del host
(`network_mode: host`) para que el escaneo ARP vea tu LAN, lo que exige un host
Docker **Linux**; en Docker Desktop (Windows/macOS) usa la instalación nativa o
WSL.

Por defecto solo escucha en `127.0.0.1`. Para abrir el dashboard a otros
equipos, pon estas dos variables en un `.env` junto a `docker-compose.yml`:

```bash
NETSCAN_API_HOST=0.0.0.0
NETSCAN_API_TOKEN=un-token-largo-y-aleatorio
```

## Configuración

Toda la configuración vive en `netscan.yaml` (ver `netscan.example.yaml`) y
puede sobreescribirse con variables de entorno `NETSCAN_*`:

```bash
NETSCAN_PROXMOX__0__TOKEN_SECRET=xxxx   # secreto del token de pve1
NETSCAN_TRUENAS__0__API_KEY=xxxx
NETSCAN_NOTIFY_URLS__0=ntfy://ntfy.sh/mi-topic
```

`netscan.yaml` y `config.local.yaml` están git-ignored, pero los secretos deben
ir **siempre** en variables de entorno, nunca en el YAML.

### Credenciales necesarias

| Servicio | Qué crear | Dónde |
|---|---|---|
| Proxmox VE | API Token (`PVEAPIToken`) | Datacenter → Permissions → API Tokens |
| TrueNAS | API Key | UI → Credentials → API Keys |
| AdGuard Home | usuario/contraseña de la web UI | — |
| Pi-hole | contraseña de administrador | — (API v6) |

## API REST (extracto)

| Endpoint | Descripción |
|---|---|
| `POST /api/scans` | Lanza un escaneo (`{"full": true}`) |
| `GET /api/scans/latest` | Último resultado completo |
| `GET /api/scans/progress` · `WS /ws/progress` | Progreso en vivo |
| `GET /api/devices` · `PATCH /api/devices/{mac}` | Inventario y trust |
| `GET /api/alerts` · `POST /api/alerts/{id}/ack` | Alertas |
| `GET /api/integrations/proxmox\|truenas\|adguard\|pihole\|custom` | Salud de integraciones |
| `GET /api/overview` · `GET /api/capabilities` | Resumen y toolchain |
| `GET /api/system` · `GET /api/status` | Estado del server/host/frontend (todo en uno) |
| `GET /api/metrics/summary` | Métricas de calidad agregadas |
| `GET /api/devices/{mac}/metrics` | Histórico de latencia/jitter/calidad |
| `POST /api/devices/{mac}/speedtest` | Speed test bajo demanda de un dispositivo |
| `POST /api/devices/{mac}/wake` | Wake-on-LAN |
| `GET /api/devices/{mac}/profile` · `/timeline` · `/uptime` | Todo lo conocido de un equipo, su historial, su disponibilidad |
| `GET /api/live` | Instantánea del monitor en vivo (estado por equipo, series LAN/gateway/WAN) |
| `GET /api/uptime?hours=24&slots=48` | Disponibilidad, cobertura, caídas y MTTR por equipo |
| `GET /api/map` · `GET /api/ipmap` | Nodos del mapa (rol, riesgo, RTT) · mapa de direcciones IP |
| `GET /api/security` | Ranking de riesgo, exposición, certificados, hallazgos, integridad del gateway |
| `GET /api/export/devices?format=csv\|json` | Exportación del inventario |
| `GET /api/events?since=N` · `WS /ws/events` | Feed de eventos (la terminal) |
| `POST /api/tools/{ping,traceroute,dns,dns-bench,tcp,portscan,http,tls,subnet,mac}` | Caja de herramientas de diagnóstico |
| `POST /api/alerts/ack-all` | Marca todas las alertas como leídas |
| `GET /metrics` | Exposición Prometheus (segundos, ratios 0–1) |

Con el dashboard compilado, la API **y** la web se sirven en el mismo puerto
(`/` = dashboard, `/api/...` = API). Docs interactivas en
`http://localhost:8600/docs` (OpenAPI).

### Mensajes de error

Los errores de la API llegan como JSON `{"detail": "..."}` con un mensaje
legible en inglés, que el dashboard muestra en un aviso (toast). Un error
inesperado del servidor devuelve un `500` con su `detail`; la traza queda en el
log de NetScan.

| Código | Significado | Qué mirar |
|---|---|---|
| `400` | Petición mal formada (ej. rango de red inválido) | Revisa el cuerpo/parámetros de la petición |
| `401` | Falta el token o es incorrecto | Configura el token en el dashboard (icono de llave) o `NETSCAN_API_TOKEN` |
| `403` | Origen no permitido, o sin token y accediendo por un nombre que no es localhost | Añade el origen a `NETSCAN_API_CORS_ORIGINS`; sin `NETSCAN_API_TOKEN` solo se aceptan `localhost`/`127.0.0.1` |
| `404` | Recurso inexistente (ej. aún no hay ningún scan) | Lanza un scan; comprueba la MAC/ruta |
| `409` | Conflicto (ej. ya hay un scan en curso) | Espera a que termine el scan activo |
| `413` | Fichero demasiado grande (ej. logo de integración) | El logo no puede superar 2 MB |
| `415` | Tipo de contenido no soportado | Sube PNG/JPG/SVG para el logo |
| `422` | Validación de campos fallida | El `detail` lista qué campo falla |
| `429` | Diez tokens incorrectos distintos desde tu dirección en un minuto | Espera un minuto; hasta entonces tampoco se acepta el correcto |
| `500` | Error interno no controlado | Revisa los logs de NetScan (ver abajo) |

## Resolución de problemas

- **El dashboard carga en blanco / no aparecen datos.** Comprueba que la API
  responde: `curl http://localhost:8600/api/health` debe devolver
  `{"status":"ok"}`. Si no, el servicio no está arrancado (ver systemd abajo).
- **`401` al abrir el dashboard.** Hay un token configurado en el servidor pero
  el navegador no lo tiene. Pulsa el icono de llave en la cabecera e introdúcelo;
  se guarda en el navegador. El token es `NETSCAN_API_TOKEN`.
- **El puerto ya está en uso.** Cambia `NETSCAN_API_PORT` (y `NETSCAN_API_HOST`
  si solo quieres escuchar en localhost). En Linux: `ss -tlnp | grep 8600` para
  ver qué lo ocupa.
- **El escaneo ARP no encuentra dispositivos.** Sin privilegios, NetScan pasa
  solo a barrido ICMP + caché ARP del sistema (la cabecera muestra "barrido
  ICMP (sin admin)"); cubre el segmento local pero rechaza redes mayores de una
  /20. El ARP en crudo necesita privilegios (en Linux, `cap_net_raw` o root; el
  servicio systemd ya lo concede). En LXC, el contenedor debe estar en modo
  bridge sobre la misma VLAN que quieres escanear.
- **¿Qué está haciendo NetScan ahora mismo?** Abre la terminal (tecla `` ` ``):
  cada sondeo, petición y comando está ahí con su tiempo. Filtra por origen o
  nivel, o expórtala como `.log` para reportar un fallo.
- **`403` / errores de CORS desde otro equipo.** Añade el origen del navegador
  (ej. `http://192.168.1.50:3000`) a `NETSCAN_API_CORS_ORIGINS` (lista separada
  por comas; con Docker, en `api_cors_origins` de `netscan.yaml`).
- **Una integración (Proxmox/TrueNAS/AdGuard) sale en rojo.** Verifica URL,
  credenciales y que el destino sea alcanzable desde el host de NetScan. El
  `detail` del error de la integración dice qué falló (DNS, TLS, auth…).
- **¿Dónde están los logs?** En `NETSCAN_DATA_DIR/netscan.log` (además de la
  salida estándar). Con systemd: `journalctl -u netscan -f`.

## Desarrollo

```bash
cd backend
pytest                    # suite completa
ruff check .              # lint
ruff format --check .     # formato
mypy src/netscan          # tipos

cd ../frontend
pnpm lint && pnpm typecheck && pnpm build
```

CI en `.github/workflows/ci.yml`: matriz Ubuntu/Windows × Python 3.11/3.12,
lint+build del frontend, chequeo de licencias de dependencias, auditoría de
vulnerabilidades (`pip-audit` + `pnpm audit`) y releases automáticos al
pushear tags `v*` (backend + instalador Windows + bundle Linux, ver
`release.yml`).

## Estructura

```
├── backend/src/netscan/
│   ├── scanner/        # discovery (ARP/barrido), icmp, enrich, mDNS, fingerprint, tools, speed, engine
│   ├── events.py       # bus de eventos de la terminal (/ws/events)
│   ├── live.py         # monitor en vivo: cadena de sondas, histéresis, buckets de uptime
│   ├── insights.py     # uptime, mapa, mapa de IPs, informe de seguridad, Prometheus
│   ├── classify.py · security.py · diag.py   # roles · riesgo · herramientas
│   ├── db/             # SQLModel: inventario, escaneos, alertas, muestras de métricas
│   ├── integrations/   # proxmox · truenas · adguard · pihole
│   ├── api/            # FastAPI + WebSocket + scheduler + estático del dashboard
│   ├── alerts/         # Apprise
│   ├── system.py       # estado del host/proceso/frontend (psutil)
│   ├── config.py       # YAML + env (pydantic-settings)
│   └── cli.py          # typer: up · scan · speedtest · doctor · caps · serve · wake
├── frontend/src/
│   ├── sections/       # Header, StatCards, SystemStatus, DevicesTable, Integrations…
│   ├── components/     # Logo, HeroTitle, metrics.tsx (número animado, medidor, badge de calidad)
│   ├── hooks/          # polling + WebSocket + animaciones
│   └── lib/api.ts      # cliente REST/WS
├── packaging/
│   ├── windows/        # netscan.iss (Inno Setup → NetScan-Setup.exe)
│   └── linux/          # netscan.service (systemd) · netscan.desktop
├── install.sh · netscan.sh   # instalador y lanzador Linux/macOS
├── install.bat · netscan.bat # instalador y lanzador Windows
├── docker/             # Dockerfile: API + dashboard en una sola imagen
├── legacy/             # netscan.py original (referencia histórica)
└── .github/workflows/  # CI + release + installer + dependabot
```

## Licencias

NetScan se distribuye bajo **GPL-2.0-or-later** (requerido por scapy,
GPL-2.0-only). Las dependencias importadas son compatibles (MIT/BSD/Apache/
LGPL). Las herramientas GPL/AGPL/NPSL (nmap, RustScan, masscan, nuclei,
whatweb, testssl.sh) **no se distribuyen**: se invocan como procesos externos
cuando están instaladas ("mere aggregation"), y sin ellas NetScan se salta esa
función. Atribución completa en [NOTICE](NOTICE).

## Contribuir

Ver [CONTRIBUTING.md](docs/CONTRIBUTING.md). Issues y PRs bienvenidos.

