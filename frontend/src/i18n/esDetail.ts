// The backend writes its alerts, its proofs of a risk and its reasons for a role
// in English, with the facts inside the sentence. Each pattern puts the same facts in a Spanish one; what
// the heading of the alert already says is left out.

const PATTERNS: readonly [RegExp, string][] = [
  [/^New device: (\S+) \((.+)\)$/, '$1 ($2)'],
  [/^IP of (\S+) changed (\S+) → (\S+)$/, 'La IP de $1 ha pasado de $2 a $3'],
  [/^Device back: (\S+) \((.+)\)$/, '$1 ($2)'],
  [/^Device down: (\S+) \((.+)\)$/, '$1 ($2)'],
  [/^IP conflict on (\S+): answered by (.+)$/, 'Conflicto de IP en $1: responden $2'],
  [/^Gateway (\S+) now answers from (\S+) \(was (\S+)\).*$/, 'El gateway $1 responde ahora desde $2 (antes $3): router nuevo, o ARP spoofing'],
  [/^▲ (\S+) \((.+)\) is UP again via (.+)$/, '$1 ($2) responde de nuevo por $3'],
  [/^▼ (\S+) \((.+)\) is DOWN — .* for (\d+) ticks$/, '$1 ($2) no responde: ni ICMP, ni TCP, ni ARP en $3 sondeos'],
  [/^changed from the dashboard$/, 'Cambiado desde el panel'],

  [/^(\d+)\/tcp open( · .+)?$/, '$1/tcp abierto$2'],
  [/^(\d+) open TCP ports$/, '$1 puertos TCP abiertos'],
  [/^trusted = false$/, 'Sin marcar como de confianza'],
  [/^first seen (.+)T(.+)$/, 'Visto por primera vez el $1 a las $2'],
  [/^(\S+) expired (\d+) d ago$/, '$1 caducó hace $2 d'],
  [/^(\S+) expires in (\d+) d$/, '$1 caduca en $2 d'],
  [/^(\S+) · issuer (.+)$/, '$1 · emisor $2'],
  [/^answered from (.+)$/, 'Responden $1'],

  [/^IP is the default gateway$/, 'su IP es la del gateway'],
  [/^this host \(runs NetScan\)$/, 'es quien ejecuta NetScan'],
  [/^port 8006 \(Proxmox VE web UI\)$/, 'puerto 8006 (web de Proxmox VE)'],
  [/^VMware ESXi signature$/, 'firma de VMware ESXi'],
  [/^ports 5000\/5001 \+ Synology DSM$/, 'puertos 5000/5001 y Synology DSM'],
  [/^TrueNAS web UI title$/, 'título de la web de TrueNAS'],
  [/^file-sharing ports (.+)$/, 'puertos de archivos compartidos $1'],
  [/^printing ports (.+)$/, 'puertos de impresión $1'],
  [/^RTSP stream port$/, 'puerto de vídeo RTSP'],
  [/^media server\/cast port (.+)$/, 'puerto multimedia $1'],
  [/^MQTT broker port$/, 'puerto de un broker MQTT'],
  [/^port 62078 \(iOS lockdown\/sync\)$/, 'puerto 62078 (sincronización de iOS)'],
  [/^Windows ports (.+)$/, 'puertos de Windows $1'],
  [/^SMB without SSH .*$/, 'SMB sin SSH, como un Windows'],
  [/^SSH \+ network services$/, 'SSH y servicios de red'],
  [/^SNMP agent$/, 'agente SNMP'],
  [/^web UI title matches (.+)$/, 'el título de su web contiene $1'],
  [/^mDNS service (.+)$/, 'servicio mDNS $1'],
  [/^vendor '(.+)'$/, "fabricante '$1'"],
  [/^hostname '(.+)'$/, "nombre de host '$1'"],
  [/^OS guess '(.+)'$/, "sistema '$1'"],
  [/^MAC OUI of (.+)$/, 'MAC de $1'],
  [/^randomized \(locally administered\) MAC .*$/, 'MAC aleatoria, como en móviles y tablets'],
  [/^no distinctive ports, mDNS services or vendor$/, 'sin puertos, servicios mDNS ni fabricante que lo delaten'],
]

export function esDetail(detail: string): string {
  const found = PATTERNS.find(([pattern]) => pattern.test(detail))
  if (found) return detail.replace(found[0], found[1]).replace('(unknown)', '(desconocido)')
  // "192.168.1.5: opened 80/http; closed 22"
  return detail.replace(/(^|[:;] )opened /g, '$1abre ').replace(/(^|[:;] )closed /g, '$1cierra ')
}
