// A fictitious home network behind NetScan's API, for the README screenshots:
// no real addresses, names or MACs. Serves frontend/dist as well, so it stands
// in for the whole backend. Used by _capture.mjs; needs only Node 22+.
import { createServer } from 'node:http'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'

const DIST = fileURLToPath(new URL('../../frontend/dist/', import.meta.url))
const NOW = Date.now()
const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR
const iso = (t) => new Date(t).toISOString()

// Seeded, so two runs give the same picture.
let seed = 7
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
const r = (v, d = 2) => (v == null ? null : +v.toFixed(d))

const PVE = 'Proxmox Server Solutions GmbH'
const SERVICE = { 22: 'SSH', 53: 'DNS', 80: 'HTTP', 111: 'RPC', 135: 'RPC', 139: 'NetBIOS', 443: 'HTTPS', 445: 'SMB', 554: 'RTSP', 631: 'IPP', 1400: 'Sonos', 1883: 'MQTT', 2049: 'NFS', 2375: 'Docker', 3389: 'RDP', 5432: 'PostgreSQL', 8006: 'Proxmox', 8008: 'HTTP', 8009: 'Cast', 8080: 'HTTP', 8096: 'Jellyfin', 8123: 'Home Assistant', 8443: 'HTTPS', 9000: 'Portainer', 9090: 'Prometheus', 9100: 'JetDirect' }
// name, last octet, mac, vendor, role, latency (null = offline), quality, ports, trusted
const D = [
  ['gateway', 1, '24:5a:4c:1a:2b:01', 'Ubiquiti Inc', 'gateway', 0.42, 100, [22, 53, 80, 443]],
  ['switch-rack', 2, '24:5a:4c:1a:2b:02', 'Ubiquiti Inc', 'network', 0.88, 100, [22]],
  ['unifi-ap-living', 3, '24:5a:4c:1a:2b:03', 'Ubiquiti Inc', 'network', 1.1, 99, [22]],
  ['netscan', 5, 'bc:24:11:7a:11:05', PVE, 'netscan', 0.05, 100, [22, 8600]],
  ['pve-01', 10, 'a8:a1:59:3c:10:10', 'ASRock Incorporation', 'hypervisor', 0.31, 100, [22, 111, 8006]],
  ['pve-02', 11, 'a8:a1:59:3c:10:11', 'ASRock Incorporation', 'hypervisor', 0.33, 100, [22, 111, 8006]],
  ['truenas', 20, 'ac:1f:6b:2d:77:20', 'Super Micro Computer, Inc.', 'nas', 0.38, 100, [22, 80, 111, 443, 445, 2049]],
  ['homeassistant', 30, 'bc:24:11:7a:11:30', PVE, 'iot', 0.7, 100, [1883, 8123]],
  ['adguard', 31, 'bc:24:11:7a:11:31', PVE, 'server', 0.35, 100, [53, 80, 443]],
  ['pihole', 32, 'bc:24:11:7a:11:32', PVE, 'server', 0.41, 100, [53, 80]],
  ['nginx-proxy', 33, 'bc:24:11:7a:11:33', PVE, 'server', 0.44, 100, [80, 443]],
  ['jellyfin', 34, 'bc:24:11:7a:11:34', PVE, 'media', 0.62, 100, [8096]],
  ['grafana', 35, 'bc:24:11:7a:11:35', PVE, 'server', 0.44, 100, [22, 443, 9090]],
  ['docker-01', 36, 'bc:24:11:7a:11:36', PVE, 'server', 0.5, 100, [22, 80, 2375, 9000]],
  ['postgres-01', 37, 'bc:24:11:7a:11:37', PVE, 'server', 0.4, 100, [22, 5432]],
  ['octopi', 40, 'dc:a6:32:5e:09:40', 'Raspberry Pi Trading Ltd', 'server', 1.3, 98, [22, 80]],
  ['desktop-01', 50, 'd8:bb:c1:6d:0e:50', 'Micro-Star INTL CO., LTD.', 'workstation', 0.6, 100, [135, 139, 445, 3389]],
  ['macbook-pro', 51, 'f0:18:98:41:c2:51', 'Apple, Inc.', 'mobile', null, 90, []],
  ['iphone', 60, 'f0:18:98:41:c2:60', 'Apple, Inc.', 'mobile', 12.4, 82, []],
  ['galaxy-s23', 61, '7e:3b:02:4f:11:61', '', 'mobile', 8.2, 70, [], false],
  ['printer-office', 70, '3c:d9:2b:88:20:70', 'Hewlett Packard', 'printer', 2.1, 97, [80, 443, 631, 9100]],
  ['cam-garden', 80, 'c0:56:e3:3a:4f:80', 'Hangzhou Hikvision Digital Technology Co.,Ltd.', 'camera', 0.9, 100, [80, 554]],
  ['cam-door', 81, 'ec:71:db:5b:60:81', 'Reolink Innovation Limited', 'camera', 1.4, 99, [80, 443, 554]],
  ['chromecast-living', 90, 'f4:f5:d8:6c:71:90', 'Google, Inc.', 'media', 4.5, 88, [8008, 8009, 8443]],
  ['sonos-kitchen', 91, '94:9f:3e:12:a0:91', 'Sonos, Inc.', 'media', 6.1, 86, [1400, 1443]],
  ['shelly-plug-01', 100, 'a4:cf:12:9f:a4:00', 'Espressif Inc.', 'iot', 7.2, 78, [80]],
  ['shelly-plug-02', 101, 'a4:cf:12:9f:a4:01', 'Espressif Inc.', 'iot', 6.8, 79, [80]],
  ['esphome-kitchen', 102, 'a4:cf:12:9f:a4:02', 'Espressif Inc.', 'iot', 9.0, 70, [80]],
  ['tuya-bulb-01', 103, '84:e3:42:10:20:03', 'Tuya Smart Inc.', 'iot', null, 58, []],
  ['tuya-bulb-02', 104, '84:e3:42:10:20:04', 'Tuya Smart Inc.', 'iot', 13.0, 64, []],
  ['roborock-s7', 105, 'b0:4a:39:77:01:05', 'Beijing Roborock Technology Co., Ltd.', 'unknown', 22.0, 58, [], false],
].map(([name, n, mac, vendor, role, ms, quality, ports, trusted = true], i) => ({ id: i + 1, name, ip: `192.168.10.${n}`, n, mac, vendor, role, ms, quality, ports, trusted, online: ms != null, random: mac.startsWith('7e') }))

const by = (name) => D.find((d) => d.name === name)
const GW = D[0]
const SELF = by('netscan')
const up = D.filter((d) => d.online)
const level = (s) => (s >= 70 ? 'critical' : s >= 45 ? 'high' : s >= 20 ? 'medium' : 'low')
const portInfo = (d) => d.ports.map((port) => ({ port, service: SERVICE[port] ?? '', version: port === 2375 ? 'Docker 27.3.1' : port === 22 ? 'OpenSSH 9.6' : '' }))
const virtual = (d) => (d.vendor === PVE ? 'Proxmox VE' : '')
// The same rules as security.py, for the ports and certificates of this network.
const RISKY_PORT = {
  111: [5, 'low', 'RPC portmapper exposed', 'Firewall it if NFS is not served to the LAN.'],
  139: [5, 'low', 'NetBIOS session service', 'Disable NetBIOS over TCP/IP if unused.'],
  445: [10, 'medium', 'SMB exposed', 'Disable SMBv1, keep the host patched, restrict shares.'],
  1883: [15, 'medium', 'MQTT without TLS — often allows anonymous publish', 'Require auth; use 8883/TLS.'],
  2375: [40, 'critical', 'Docker API without TLS — root on the host for anyone on the LAN', 'Bind dockerd to a socket or enable TLS (2376).'],
  3389: [15, 'medium', 'RDP exposed on the LAN', 'Require NLA, restrict to admin hosts.'],
  5432: [10, 'medium', 'PostgreSQL reachable from the LAN', 'Restrict pg_hba.conf / firewall it.'],
}
const F = (id, points, severity, title, evidence, remediation) => ({ id, points, severity, title, evidence, remediation })
const factors = (d) =>
  [
    ...(d.trusted ? [] : [F('untrusted', 15, 'medium', 'Device not verified by you', 'trusted = false', 'Identify it and mark it as trusted, or block it at the router.')]),
    ...(d.name === 'galaxy-s23' ? [F('new', 10, 'medium', 'Joined the network in the last 24 h', `first seen ${iso(firstSeen(d)).slice(0, 16)}`, '')] : []),
    ...portInfo(d).filter((p) => RISKY_PORT[p.port]).map(({ port, version }) => {
      const [points, severity, title, fix] = RISKY_PORT[port]
      return F(`port-${port}`, points, severity, title, `${port}/tcp open${version && ` · ${version}`}`, fix)
    }),
    ...CERTS.filter((c) => c.ip === d.ip).flatMap((c) => [
      ...(c.days_remaining < 14 ? [F(`cert-expiring-${c.url}`, 10, 'medium', 'TLS certificate about to expire', `${c.url} expires in ${c.days_remaining} d`, 'Renew it (or automate with ACME).')] : []),
      ...(c.self_signed ? [F(`self-signed-${c.url}`, 3, 'low', 'Self-signed certificate', `${c.url} · issuer ${c.issuer}`, 'Use an internal CA or ACME so browsers can verify it.')] : []),
    ]),
    ...(d.name === 'docker-01' ? [F(`finding-nuclei-${FINDING.template}`, 25, 'high', `nuclei: ${FINDING.name}`, FINDING.matched_at, 'See the template reference and patch/reconfigure the service.')] : []),
    ...(d.random ? [F('random-mac', 5, 'low', 'Randomized MAC — vendor cannot be identified', d.mac, 'Normal for phones (private Wi-Fi address); verify the owner and mark trusted.')] : []),
  ].sort((a, b) => b.points - a.points)
const risk = (d) => {
  const list = factors(d)
  const score = list.reduce((s, f) => s + f.points, 0)
  return { score, level: level(score), factors: list }
}
const firstSeen = (d) => (d.name === 'galaxy-s23' ? NOW - 55 * MIN : d.name === 'desktop-01' ? NOW - 10 * DAY : NOW - 41 * DAY)
/** Why a device has its role, as classify.py words it. */
const reasons = (d) => ({ gateway: ['IP is the default gateway'], netscan: ['this host (runs NetScan)'], hypervisor: ['port 8006 (Proxmox VE web UI)'], nas: ['TrueNAS web UI title'], printer: ['printing ports (JetDirect/LPD/IPP)'], camera: ['RTSP stream port'], media: ['media server/cast port (Plex/Jellyfin/Cast)'], workstation: ['Windows ports (RDP/RPC)'], server: ['SSH + network services'], unknown: ['no distinctive ports, mDNS services or vendor'] })[d.role] ?? (d.vendor ? [`vendor '${d.vendor}'`] : ['randomized (locally administered) MAC — typical of phones/tablets'])
const LAST_SCAN = NOW - 5 * MIN

const device = (d) => ({
  id: d.id, mac: d.mac, ip: d.ip, hostname: d.name, vendor: d.vendor, mdns_name: '', os_guess: d.role === 'workstation' ? 'Windows 11' : d.vendor === PVE ? 'Linux 6.8' : '', notes: '', trusted: d.trusted,
  first_seen: iso(firstSeen(d)), last_seen: iso(d.online ? NOW : NOW - 9 * HOUR), last_latency_ms: d.ms, open_ports_json: JSON.stringify(portInfo(d)), online: d.online,
  jitter_ms: r(d.ms && d.ms * 0.22), packet_loss_pct: d.online ? 0 : null, tcp_connect_avg_ms: r(d.ms && d.ms * 1.2), throughput_mbps: d.role === 'nas' ? 942 : d.vendor === PVE ? 880 : null, quality: d.quality,
})
const uptimePct = (d) => (d.name === 'tuya-bulb-01' ? 61.4 : d.name === 'macbook-pro' ? 48.2 : d.name === 'roborock-s7' ? 97.9 : d.name === 'cam-door' ? 99.62 : 100)
const live = (d) => ({ mac: d.mac, ip: d.ip, name: d.name, vendor: d.vendor, trusted: d.trusted, up: d.online, answered: d.online, latency_ms: d.ms, method: d.online ? 'icmp' : '', failures: d.online ? 0 : 900, since: iso(d.online ? NOW - 6 * DAY : NOW - 9 * HOUR), since_exact: true, recent_up_pct: d.online ? 100 : 0 })

const series = Array.from({ length: 180 }, (_, i) => {
  const spike = i === 48 || i === 121 ? 6 : 0
  const wave = Math.sin(i / 11) * 0.5
  return { t: iso(NOW - (179 - i) * 5000), latency_ms: r(3.4 + wave + rnd() * 1.6 + spike), online: up.length, total: D.length, gateway_ms: r(0.45 + rnd() * 0.5 + (i % 37 === 0 ? 1.4 : 0)), wan_ms: r(9.2 + Math.sin(i / 17) * 0.8 + rnd() * 1.1 + (i === 90 ? 5 : 0)), wan_loss_pct: 0, tick_ms: r(410 + rnd() * 60, 1) }
})

const scans = Array.from({ length: 24 }, (_, i) => {
  const n = Math.min(31, 26 + Math.floor(i / 4))
  return { t: iso(LAST_SCAN - (23 - i) * HOUR), avg_latency_ms: r(3.3 + Math.sin(i / 3) * 0.6 + rnd() * 0.5), avg_quality: r(91 + Math.sin(i / 4) * 2 + rnd(), 1), avg_packet_loss_pct: r(i === 9 ? 0.8 : rnd() * 0.15), avg_throughput_mbps: r(862 + Math.sin(i / 5) * 40 + rnd() * 20, 1), devices: n, devices_responding: n - 2 }
})
const summary = { devices_total: D.length, devices_online: up.length, avg_latency_ms: 3.4, p95_latency_ms: 13, avg_quality: 92, avg_packet_loss_pct: 0, max_throughput_mbps: 942, worst_quality: 58, devices_measured: up.length }

const TOOLS = { nmap: ['NPSL', 'Service/version detection, OS fingerprinting, NSE scripts'], rustscan: ['GPL-3.0-only', 'Ultra-fast port scanning (feeds nmap)'], masscan: ['AGPL-3.0-only', 'Large-scale port scanning'], nuclei: ['MIT', 'Template-based vulnerability scanning'], whatweb: ['GPL-2.0-only', 'Web technology fingerprinting'], testssl: ['GPL-2.0-only', 'TLS configuration auditing'] }
const caps = { ...Object.fromEntries(Object.keys(TOOLS).map((k) => [k, k !== 'masscan'])), mdns: true }

const cert = (ip, port, subject, issuer, days) => ({ url: `https://${ip}:${port}/`, ip, subject, issuer, not_before: iso(NOW - 60 * DAY), not_after: iso(NOW + days * DAY), days_remaining: days, self_signed: subject === issuer, version: 'TLSv1.3' })
const LE = "E7, Let's Encrypt"
const CERTS = [cert('192.168.10.70', 443, 'HP LaserJet', 'HP LaserJet', 12), cert('192.168.10.33', 443, '*.home.example', LE, 54), cert('192.168.10.35', 443, 'grafana.home.example', LE, 61), cert('192.168.10.20', 443, 'truenas.home.example', LE, 61), cert('192.168.10.10', 8006, 'pve-01.home.example', 'Proxmox Virtual Environment', 402), cert('192.168.10.11', 8006, 'pve-02.home.example', 'Proxmox Virtual Environment', 402), cert('192.168.10.1', 443, 'unifi.local', 'unifi.local', 611)]
const FINDING = { tool: 'nuclei', template: 'docker-api-unauthenticated', severity: 'high', name: 'Docker API - Unauthenticated', matched_at: 'http://192.168.10.36:2375/version' }
const web = (name, port, title, server, tech = []) => {
  const ip = by(name).ip
  const tls = CERTS.find((c) => c.url === `https://${ip}:${port}/`) ?? null
  return { url: `${tls ? 'https' : 'http'}://${ip}:${port}/`, status_code: 200, title, server, tls, tech, final_url: '', error: '' }
}
const WEB = { gateway: [web('gateway', 443, 'UniFi Network', 'nginx')], 'pve-01': [web('pve-01', 8006, 'pve-01 - Proxmox Virtual Environment', 'pve-api-daemon/3.0')], 'pve-02': [web('pve-02', 8006, 'pve-02 - Proxmox Virtual Environment', 'pve-api-daemon/3.0')], truenas: [web('truenas', 443, 'TrueNAS', 'nginx', ['Angular'])], homeassistant: [web('homeassistant', 8123, 'Home Assistant', 'aiohttp')], adguard: [web('adguard', 80, 'AdGuard Home', '')], pihole: [web('pihole', 80, 'Pi-hole Admin', 'lighttpd')], 'nginx-proxy': [web('nginx-proxy', 443, 'Nginx Proxy Manager', 'openresty', ['OpenResty'])], jellyfin: [web('jellyfin', 8096, 'Jellyfin', 'Kestrel', ['ASP.NET'])], grafana: [web('grafana', 443, 'Grafana', '', ['Grafana 11'])], 'docker-01': [web('docker-01', 9000, 'Portainer', '')], 'printer-office': [web('printer-office', 443, 'HP LaserJet', 'HP HTTP Server')] }
const latest = { scan_time: iso(LAST_SCAN), started_at: iso(LAST_SCAN), network: '192.168.10.0/24', interface: 'eth0', local_ip: SELF.ip, total_devices: D.length, duration_s: 41.2, devices: D.map((d) => ({ ip: d.ip, mac: d.mac, hostname: d.name, vendor: d.vendor, mdns_name: '', open_ports: portInfo(d), http: WEB[d.name] ?? [] })), vulnerabilities: [FINDING], capabilities: caps, discovery_method: 'arp', mode: 'full', gateway_ip: GW.ip, skipped: [], stage_timings: [] }

/** The same change, as the history of a device calls it. */
const EVENT_KIND = { new_device: 'new', ports_changed: 'ports_changed', device_down: 'down', device_back: 'up' }
const ALERTS = [
  ['new_device', 'galaxy-s23', 'New device: 192.168.10.61 (galaxy-s23.local)', 55 * MIN, false],
  ['ports_changed', 'docker-01', '192.168.10.36: opened 2375/docker', 3 * DAY, false],
  ['device_down', 'tuya-bulb-01', 'Device down: 192.168.10.103 (Tuya Smart Inc.)', 4 * DAY, true],
  ['device_back', 'cam-door', 'Device back: 192.168.10.81 (Reolink Innovation Limited)', 6 * DAY, true],
  ['new_device', 'desktop-01', 'New device: 192.168.10.50 (Micro-Star INTL CO., LTD.)', 10 * DAY, true],
  ['new_device', 'macbook-pro', 'New device: 192.168.10.51 (Apple, Inc.)', 10 * DAY, true],
].map(([kind, name, detail, ago, acknowledged], i) => ({ id: 40 - i, created_at: iso(NOW - ago), kind, device_mac: by(name).mac, device_ip: by(name).ip, detail, acknowledged }))

function uptime(hours, slots, list = D) {
  const slot = (hours * HOUR) / slots
  return {
    generated_at: iso(NOW), hours, slots, slot_s: slot / 1000, interval_s: 5, definitions: {},
    devices: list.map((d) => {
      const pct = uptimePct(d)
      const bad = Math.round(((100 - pct) / 100) * slots)
      const from = d.online ? Math.floor(slots * 0.55) : slots - bad
      const w = (p) => ({ availability_pct: p, coverage_pct: 100, probes: 17280 })
      const out = pct < 100 ? [{ start: iso(NOW - (d.online ? 10 * HOUR : 9 * HOUR)), end: d.online ? iso(NOW - 10 * HOUR + 6 * MIN) : null, duration_s: d.online ? 360 : 32400, ongoing: !d.online }] : []
      return {
        mac: d.mac, ip: d.ip, name: d.name, vendor: d.vendor, trusted: d.trusted, online: d.online, state_since: iso(d.online ? NOW - 6 * DAY : NOW - 9 * HOUR), state_since_exact: true, method: d.online ? 'icmp' : '', latency_ms: d.ms, last_seen: iso(d.online ? NOW : NOW - 9 * HOUR),
        windows: { '1h': w(d.online ? 100 : 0), '24h': w(pct), '7d': w(pct), '30d': w(pct) },
        timeline: Array.from({ length: slots }, (_, i) => {
          const down = bad > 0 && i >= from && i < from + bad
          const small = !bad && pct < 100 && i === from
          const ms = d.ms ?? 5
          return { start: iso(NOW - (slots - i) * slot), availability_pct: down ? 0 : small ? 82 : 100, probes: 360, rtt_avg_ms: down ? null : r(ms * (0.9 + rnd() * 0.3)), rtt_min_ms: down ? null : r(ms * 0.7), rtt_max_ms: down ? null : r(ms * 1.8) }
        }),
        outages: out, outages_24h: out.length, outages_30d: out.length, longest_outage_s: out[0]?.duration_s ?? null, mttr_s: d.online && out.length ? 360 : null,
      }
    }),
  }
}

const node = (d) => ({ id: d.mac, mac: d.mac, ip: d.ip, name: d.name, vendor: d.vendor, role: d.role, role_reasons: [], online: d.online, method: d.online ? 'icmp' : '', latency_ms: d.ms, ports: d.ports, web: (WEB[d.name] ?? []).length, trusted: d.trusted, risk_score: risk(d).score, risk_level: risk(d).level, randomized_mac: d.random, virtual: virtual(d) })
const count = (list, key) => list.reduce((o, x) => ({ ...o, [key(x)]: (o[key(x)] ?? 0) + 1 }), {})
const cells = Array.from({ length: 256 }, (_, i) => {
  const d = D.find((x) => x.n === i)
  const state = i === 0 ? 'network' : i === 255 ? 'broadcast' : !d ? 'free' : d === GW ? 'gateway' : d === SELF ? 'self' : d.online ? 'online' : 'offline'
  return { ip: `192.168.10.${i}`, state, mac: d?.mac ?? '', name: d?.name ?? '', last_seen: d ? iso(NOW) : null }
})
const ranked = [...D].sort((a, b) => risk(b).score - risk(a).score)
const exposure = [111, 445, 1883, 2375, 5432, 3389, 139].map((port) => ({ port, devices: D.filter((d) => d.ports.includes(port)).length }))

const GiB = 2 ** 30
const guest = (vmid, name, maxcpu, gib, status = 'running') => ({ vmid, name, type: 'lxc', status, cpu: 0.03, maxcpu, mem: gib * GiB * 0.4, maxmem: gib * GiB, node: 'pve-01' })
const guests = [guest(100, 'homeassistant', 2, 4), guest(101, 'adguard', 1, 0.5), guest(102, 'pihole', 1, 0.5), guest(103, 'jellyfin', 4, 4), guest(104, 'nginx-proxy', 1, 1), guest(105, 'netscan', 2, 2), guest(106, 'grafana', 2, 2), guest(107, 'docker-01', 4, 8), guest(108, 'postgres-01', 2, 2), guest(109, 'win-test', 4, 8, 'stopped'), guest(110, 'old-wiki', 1, 1, 'stopped')]
const INTEGRATIONS = [['custom', 'Portainer'], ['custom', 'Grafana'], ['custom', 'Jellyfin'], ['custom', 'Home Assistant'], ['pihole', 'Pi-hole'], ['adguard', 'AdGuard Home'], ['truenas', 'TrueNAS'], ['proxmox', 'Proxmox cluster']]
const mark = (id, name, url, ms) => ({ id, name, url, status: 'up', logo_url: null, http_status: 200, ms })

const LOG = [
  ['INFO', 'netscan.scheduler: scheduled scan started (full, every 60 min)'], ['INFO', 'netscan.scan: arp: 254 hosts, 31 answered in 2.1 s'], ['INFO', 'netscan.scan: nmap: 31 hosts, 58 ports in 24.8 s'],
  ['WARNING', 'netscan.events: [alert] ports_changed: 192.168.10.36: opened 2375/docker'], ['INFO', 'netscan.scan: http: 12 web interfaces, 7 certificates'], ['WARNING', 'netscan.events: [vuln] nuclei: Docker API - Unauthenticated at 192.168.10.36:2375'],
  ['INFO', 'netscan.scan: finished: 31 devices, 58 open ports, 1 finding in 41.2 s'], ['WARNING', 'netscan.events: [alert] new_device: 192.168.10.61 (galaxy-s23.local)'], ['INFO', 'netscan.live: tick: 29/31 up in 412 ms'],
].map(([lvl, msg], i) => `${iso(LAST_SCAN + i * 4000).replace('T', ' ').replace('Z', '').replace('.', ',')} ${lvl} ${msg}`)

const EVENTS = [
  ['scan', 'info', 'full scan started on 192.168.10.0/24 (eth0)'], ['discovery', 'info', 'arp who-has 192.168.10.0/24: 31 replies in 2.1 s'], ['mdns', 'info', 'homeassistant.local → 192.168.10.30 (_home-assistant._tcp)'],
  ['tool', 'info', 'nmap -sV -O --open -oX - 192.168.10.1 192.168.10.2 … (31 hosts)'], ['ports', 'info', '192.168.10.36 open 22/ssh 80/http 2375/docker 9000/portainer'], ['ports', 'info', '192.168.10.50 open 135/rpc 139/netbios 445/smb 3389/rdp'],
  ['dns', 'debug', 'PTR 192.168.10.20 → truenas.home.example (1.2 ms)'], ['http', 'info', 'GET https://192.168.10.35/ 200 "Grafana" (34 ms)'], ['tls', 'warning', '192.168.10.70:443 certificate expires in 12 d'],
  ['vuln', 'error', 'nuclei: Docker API - Unauthenticated at http://192.168.10.36:2375/version'], ['alert', 'warning', 'new device 192.168.10.61 (galaxy-s23.local)'], ['speed', 'info', '192.168.10.20 942 Mbit/s over 445/tcp'],
  ['scan', 'info', 'finished: 31 devices, 58 open ports, 1 finding in 41.2 s'], ['api', 'debug', 'GET /api/overview 200 (3.1 ms)'], ['live', 'debug', 'tick 29/31 up · 412 ms'], ['live', 'info', 'cam-door is UP again via icmp · 1.4 ms'],
].map(([source, lvl, msg], i) => ({ seq: i + 1, ts: iso(NOW - (16 - i) * 2600), level: lvl, source, msg }))

const profile = (d) => ({
  device: device(d), classification: { role: d.role, reasons: reasons(d), confidence: d.role === 'unknown' ? 0 : 80 }, mac_info: { oui: d.mac.slice(0, 8), locally_administered: d.random, randomized: d.random, virtual_platform: virtual(d) },
  ports: portInfo(d), http: WEB[d.name] ?? [], mdns_services: [], findings: d.name === 'docker-01' ? [FINDING] : [], risk: risk(d), live: live(d), scan_time: iso(LAST_SCAN),
})

const GET = {
  overview: () => ({ version: '0.1.0', devices_total: D.length, devices_online: up.length, devices_untrusted: 2, devices_new_24h: 1, alerts_unacknowledged: 2, last_scan: iso(LAST_SCAN), last_scan_duration_s: 41.2, next_scan: iso(LAST_SCAN + HOUR), last_scan_error: null, capabilities: caps, metrics: summary }),
  system: () => ({
    timestamp: iso(NOW), host: { hostname: 'netscan', os: 'Linux', os_release: '6.8.12-4-pve', os_version: '', arch: 'x86_64', boot_time: iso(NOW - 6 * DAY), uptime_seconds: 518400, cpu_model: '' },
    cpu: { available: true, percent: 14, per_core: [18, 9, 22, 7], logical: 4, physical: 4, freq_mhz: 3001, freq_max_mhz: 3001, load_avg: [0.21, 0.18, 0.15] }, memory: { available: true, total: 2 * GiB, used: 0.71 * GiB, free: 1.1 * GiB, available_bytes: 1.29 * GiB, percent: 35.5, swap_total: 0, swap_used: 0, swap_percent: 0 },
    disks: [{ mount: '/', device: '/dev/sda1', fstype: 'ext4', total: 16 * GiB, used: 5.3 * GiB, free: 10.7 * GiB, percent: 33 }],
    network: { available: true, interfaces: [{ name: 'eth0', is_up: true, speed_mbps: 10000, mtu: 1500, ipv4: SELF.ip, mac: SELF.mac, bytes_sent: 4.1e9, bytes_recv: 9.7e9, up_bps: 62400, down_bps: 45300, tx_bytes_per_s: 62400, rx_bytes_per_s: 45300 }] },
    process: { pid: 412, uptime_seconds: 518000, python: '3.12.3', executable: '/opt/netscan/venv/bin/python', cpu_percent: 1.2, rss: 135e6, threads: 15, open_files: 12, connections: 9, create_time: iso(NOW - 6 * DAY) },
    frontend: { built: true, path: '/opt/netscan/frontend/dist', files: 54, size_bytes: 1320171, built_at: iso(NOW - 6 * DAY), served_by_backend: true }, psutil: true,
    server: { version: '0.1.0', uptime_seconds: 518000, requests_served: 48213, scans_completed: 144, scans_failed: 0, last_scan_duration_s: 41.2, last_scan_error: null, scan_in_progress: false, ws_clients: 2, scheduler_interval_min: 60, next_scan: iso(LAST_SCAN + HOUR), api_host: '0.0.0.0', api_port: 8600, auth_enabled: true, db_url: 'sqlite:////var/lib/netscan/netscan.db', privileged: true, events: { last_seq: 16, buffered: 16, capacity: 5000, events_last_60s: 60, by_source: {} }, gateway_ip: GW.ip, local_ip: SELF.ip, network: '192.168.10.0/24' },
  }),
  'metrics/summary': () => summary,
  'metrics/history': () => ({ points: scans }),
  'scans/history': () => ({ scans: scans.map((p) => ({ started_at: p.t, duration_s: 41, total_devices: p.devices, network: '192.168.10.0/24' })) }),
  'scans/progress': () => ({ stage: 'done', done: 1, total: 1, elapsed_s: 41.2, started_at: iso(LAST_SCAN) }),
  'scans/latest': () => ({ started_at: iso(LAST_SCAN), result: latest }),
  live: () => ({ series, devices: D.map(live), online: up.length, total: D.length, interval_s: 5, updated_at: iso(NOW), down_after: 3, icmp_backend: 'raw', gateway_ip: GW.ip, wan_targets: ['1.1.1.1', '8.8.8.8'], tick_ms: 412, monitoring_since: iso(NOW - 6 * DAY), enabled: true }),
  capabilities: () => ({ capabilities: caps, tools: Object.fromEntries(Object.entries(TOOLS).map(([k, [license, purpose]]) => [k, { available: caps[k], license, purpose }])), runtime: { icmp_backend: 'raw', privileged: true, discovery: 'arp' } }),
  logs: () => ({ path: 'netscan.log', lines: LOG }),
  devices: () => D.map(device),
  alerts: () => ALERTS,
  uptime: (q) => uptime(+q.get('hours') || 24, +q.get('slots') || 48),
  map: () => ({ network: '192.168.10.0/24', gateway_ip: GW.ip, local_ip: SELF.ip, nodes: D.map(node), edges: D.slice(1).map((d) => ({ source: GW.mac, target: d.mac, latency_ms: d.ms })), roles: count(D, (d) => d.role) }),
  ipmap: () => ({ network: '192.168.10.0/24', size: 256, usable: 254, used: D.length, utilization_pct: 12.2, counts: count(cells, (c) => c.state), cells }),
  security: () => ({
    summary: { devices: D.length, by_level: { critical: 0, high: 0, medium: 0, low: 0, ...count(D, (d) => risk(d).level) }, avg_score: r(D.reduce((s, d) => s + risk(d).score, 0) / D.length, 1), network_level: 'low', untrusted: 2, randomized_macs: 1, findings: 1, certificates: CERTS.length, certs_expiring_30d: 1 },
    devices: ranked.map((d) => ({ ...risk(d), mac: d.mac, ip: d.ip, name: d.name, vendor: d.vendor, role: d.role, trusted: d.trusted, online: d.online })), exposure, certificates: CERTS, findings: [FINDING], conflicts: [], gateway: { ip: GW.ip, mac: GW.mac, history: [] }, scale: '0-19 low · 20-44 medium · 45-69 high · 70-100 critical',
  }),
  events: () => ({ events: EVENTS, dropped: 0 }),
  'integrations/proxmox': () => [{ name: 'Proxmox cluster', host: '192.168.10.10', version: '8.4.1', nodes: [{ node: 'pve-01', status: 'online', cpu: 0.12, maxcpu: 16, mem: 28 * GiB, maxmem: 64 * GiB, uptime: 518400 }], guests, guests_running: 9, guests_total: 11 }],
  'integrations/truenas': () => [{ name: 'TrueNAS', host: '192.168.10.20', version: '25.04', hostname: 'truenas', uptime_seconds: 576000, loadavg: [0.4, 0.3, 0.3], cores: 8, pools: [{ name: 'tank', status: 'ONLINE', healthy: true, size: 26.4 * 1024 * GiB, allocated: 15.8 * 1024 * GiB, free: 10.6 * 1024 * GiB }, { name: 'fast', status: 'ONLINE', healthy: true, size: 1.7 * 1024 * GiB, allocated: 577 * GiB, free: 1163 * GiB }], pools_healthy: 2, pools_total: 2, disks: [], alerts: [] }],
  'integrations/adguard': () => [{ name: 'AdGuard Home', host: '192.168.10.31', version: 'v0.107', clients: Array.from({ length: 18 }, (_, i) => ({ name: `c${i}`, ip: [] })), num_dns_queries: 48213, num_blocked_filtering: 7104, avg_processing_time_ms: 11.4 }],
  'integrations/pihole': () => [{ name: 'Pi-hole', host: '192.168.10.32', num_dns_queries: 21544, num_blocked_filtering: 3410, percent_blocked: 15.8, domains_being_blocked: 812345, unique_clients: 14, total_clients: 19 }],
  'integrations/custom': () => [mark(1, 'Portainer', 'http://192.168.10.36:9000', 18), mark(2, 'Grafana', 'https://192.168.10.35', 35.7), mark(3, 'Jellyfin', 'http://192.168.10.34:8096', 16), mark(4, 'Home Assistant', 'http://192.168.10.30:8123', 34.4)],
  'settings/integrations': () => INTEGRATIONS.map(([kind, name], i) => ({ id: i + 1, kind, name, enabled: true, config: {}, logo_url: null, editable: true })),
}
const hop = (ttl, ip, host, rtt_ms) => ({ ttl, ip, host, rtt_ms })
const resolver = (server, median_ms, min_ms) => ({ server, median_ms, min_ms, answered: 3, rounds: 3, rcode: 'NOERROR', answers: ['172.66.147.243'] })
const POST = {
  'tools/ping': { target: '1.1.1.1', ip: '1.1.1.1', dns_ms: 0, count: 10, rtts_ms: [8.9, 9.4, 8.6, 9.1, 12.8, 9, 8.8, 9.3, 8.7, 9.2], min_ms: 8.6, avg_ms: 9.38, max_ms: 12.8, stddev_ms: 1.16, jitter_ms: 1.21, loss_pct: 0 },
  'tools/traceroute': { target: '1.1.1.1', ip: '1.1.1.1', reached: true, hops: [hop(1, '192.168.10.1', 'gateway.home.example', 0.42), hop(2, '198.51.100.1', '', 3.1), hop(3, null, '', null), hop(4, '203.0.113.18', 'core1.isp.example', 6.4), hop(5, '1.1.1.1', 'one.one.one.one', 9.1)] },
  'tools/dns-bench': { name: 'example.com', type: 'A', results: [resolver('192.168.10.31', 0.9, 0.7), resolver('192.168.10.1', 1.4, 1.1), resolver('1.1.1.1', 8.7, 8.4), resolver('9.9.9.9', 11.9, 10.8), resolver('8.8.8.8', 12.6, 12.1)] },
  'tools/tcp': { target: '192.168.10.1', ip: '192.168.10.1', port: 443, open: true, connect_ms: [0.61, 0.55, 0.58], avg_ms: 0.58, banner: '' },
  'tools/portscan': { target: '192.168.10.1', scanned: 58, open: portInfo(GW) },
  'tools/subnet': { network: '192.168.10.0', prefix: 24, cidr: '192.168.10.0/24', netmask: '255.255.255.0', wildcard: '0.0.0.255', broadcast: '192.168.10.255', addresses: 256, usable_hosts: 254, first_host: '192.168.10.1', last_host: '192.168.10.254', private: true, version: 4 },
  'tools/mac': { mac: 'bc:24:11:7a:11:36', vendor: PVE, oui: 'bc:24:11', locally_administered: false, randomized: false, virtual_platform: 'Proxmox VE' },
  'tools/http': { url: 'https://one.one.one.one/', ip: '1.1.1.1', http_version: '1.1', status: 200, reason: 'OK', headers: { server: 'cloudflare', 'content-type': 'text/html; charset=utf-8', 'content-length': '56614', 'x-frame-options': 'DENY', 'x-content-type-options': 'nosniff', 'cache-control': 'public, max-age=0, must-revalidate' }, body_bytes: 56614, truncated: false, tls_version: 'TLSv1.3', timing: { dns_ms: 0.54, connect_ms: 34.7, tls_ms: 28.9, ttfb_ms: 69.8, transfer_ms: 2.5, total_ms: 136.4 }, throughput_mbps: null, security_headers_missing: ['strict-transport-security'] },
  'tools/tls': { target: 'one.one.one.one', ip: '1.1.1.1', port: 443, version: 'TLSv1.3', cipher: 'TLS_AES_256_GCM_SHA384', cipher_bits: 256, alpn: 'h2', connect_ms: 15.6, handshake_ms: 14.1, trusted: true, trust_error: '', certificate: { subject: 'CN=cloudflare-dns.com', issuer: 'CN=SSL.com SSL Intermediate CA ECC R2', san: ['cloudflare-dns.com', '*.cloudflare-dns.com', 'one.one.one.one', '1.0.0.1', '1.1.1.1'], not_before: iso(NOW - 200 * DAY), not_after: iso(NOW + 160 * DAY), key: 'EC secp256r1', signature_algorithm: 'sha384', days_remaining: 160, self_signed: false } },
  'tools/dns': { name: 'example.com', type: 'A', server: '1.1.1.1', rcode: 'NOERROR', ms: 8.7, answers: ['172.66.147.243', '104.20.23.154'].map((data) => ({ name: 'example.com.', type: 'A', ttl_s: 153, data })) },
}

function api(req, url) {
  const path = decodeURIComponent(url.pathname.slice(5))
  if (req.method === 'POST') return POST[path] ?? { ok: true }
  const m = /^devices\/([^/]+)\/(\w+)$/.exec(path)
  if (m) {
    const d = D.find((x) => x.mac === m[1])
    if (!d) return null
    if (m[2] === 'profile') return profile(d)
    if (m[2] === 'uptime') { const u = uptime(+url.searchParams.get('hours') || 24, +url.searchParams.get('slots') || 96, [d]); return { ...u, device: u.devices[0] } }
    if (m[2] === 'metrics') return { mac: d.mac, samples: scans.map((p) => ({ t: p.t, latency_ms: r((d.ms ?? 1) * (0.9 + rnd() * 0.3)), jitter_ms: r((d.ms ?? 1) * (0.18 + rnd() * 0.08)), packet_loss_pct: 0, tcp_connect_avg_ms: d.ms, throughput_mbps: 880, quality: d.quality })) }
    if (m[2] === 'timeline') return { mac: d.mac, events: ALERTS.filter((a) => a.device_mac === d.mac).map((a) => ({ at: a.created_at, kind: EVENT_KIND[a.kind], detail: a.detail, data: {} })) }
  }
  return GET[path]?.(url.searchParams) ?? null
}

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.ico': 'image/x-icon' }
const frame = (text) => {
  const b = Buffer.from(text)
  return Buffer.concat([b.length < 126 ? Buffer.from([0x81, b.length]) : Buffer.from([0x81, 126, b.length >> 8, b.length & 255]), b])
}

/** Listens on 127.0.0.1 only; resolves to the http.Server. */
export function startDemo(port = 0) {
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://demo')
    if (url.pathname.startsWith('/api/')) {
      const body = api(req, url)
      if (!body) console.warn(`demo: no data for ${req.method} ${url.pathname}`)
      res.writeHead(body ? 200 : 404, { 'content-type': 'application/json' })
      return res.end(JSON.stringify(body ?? { detail: 'not in the demo' }))
    }
    const file = join(DIST, normalize(url.pathname).replace(/^([/\\]|\.\.)+/, ''))
    const target = extname(file) && file.startsWith(DIST) && existsSync(file) ? file : join(DIST, 'index.html')
    res.writeHead(200, { 'content-type': MIME[extname(target)] ?? 'application/octet-stream' })
    res.end(readFileSync(target))
  })
  server.on('upgrade', (req, socket) => {
    const accept = createHash('sha1').update(`${req.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64')
    socket.on('error', () => {})
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`)
    if (!req.url.startsWith('/ws/events')) return void socket.write(frame(JSON.stringify(GET['scans/progress']())))
    socket.write(frame(JSON.stringify({ type: 'hello', dropped: 0 })))
    for (const e of EVENTS) socket.write(frame(JSON.stringify(e)))
  })
  return new Promise((ok) => server.listen(port, '127.0.0.1', () => ok(server)))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const s = await startDemo(8700)
  console.log(`demo network on http://127.0.0.1:${s.address().port}`)
}
