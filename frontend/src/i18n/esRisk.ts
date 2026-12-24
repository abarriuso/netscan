// The backend scores and explains each risk factor in English. The Spanish
// titles and remedies go by factor id, without the "-<url>" some of them carry.
const TEXT: Record<string, [string, string]> = {
  untrusted: ['Equipo no verificado por ti', 'Identifícalo y márcalo como de confianza, o bloquéalo en el router.'],
  new: ['Se unió a la red en las últimas 24 h', ''],
  surface: ['Superficie de ataque amplia', 'Cierra los servicios que no uses.'],
  'cert-expired': ['Certificado TLS caducado', 'Renueva el certificado.'],
  'cert-expiring': ['Certificado TLS a punto de caducar', 'Renuévalo (o automatízalo con ACME).'],
  'weak-tls': ['Protocolo TLS obsoleto negociado', 'Desactiva TLS < 1.2.'],
  'self-signed': ['Certificado autofirmado', 'Usa una CA interna o ACME para que los navegadores puedan verificarlo.'],
  'cleartext-login': ['Página de login servida por HTTP sin cifrar', 'Sirve la interfaz por HTTPS.'],
  'ip-conflict': [
    'Conflicto de IP / posible ARP spoofing',
    'Localiza ambas MAC en el switch; revisa IPs estáticas duplicadas o herramientas MITM.',
  ],
  'random-mac': [
    'MAC aleatoria — no se puede identificar el fabricante',
    'Normal en móviles (dirección Wi-Fi privada); verifica el dueño y márcalo de confianza.',
  ],
  finding: ['', 'Consulta la referencia de la plantilla y parchea o reconfigura el servicio.'],
  'port-23': ['Telnet abierto — las credenciales viajan en claro', 'Desactiva Telnet; usa SSH.'],
  'port-2375': [
    'API de Docker sin TLS — root en el host para cualquiera de la LAN',
    'Enlaza dockerd a un socket o activa TLS (2376).',
  ],
  'port-6379': ['Redis accesible — sin autenticación por defecto', 'Configura requirepass/ACLs y enlázalo a localhost.'],
  'port-27017': ['MongoDB accesible — a menudo desplegado sin auth', 'Activa la autorización y enlázalo a localhost.'],
  'port-9200': ['API HTTP de Elasticsearch accesible', 'Activa la seguridad (xpack) o fíltralo con el firewall.'],
  'port-5900': ['VNC expuesto — contraseña débil o inexistente con frecuencia', 'Túnel por SSH o restríngelo en el firewall.'],
  'port-21': ['FTP abierto — credenciales en claro', 'Usa SFTP/FTPS.'],
  'port-3389': ['RDP expuesto en la LAN', 'Exige NLA y restríngelo a equipos de administración.'],
  'port-1883': ['MQTT sin TLS — suele permitir publicar de forma anónima', 'Exige autenticación; usa 8883/TLS.'],
  'port-445': ['SMB expuesto', 'Desactiva SMBv1, mantén el equipo parcheado y limita los recursos compartidos.'],
  'port-5985': ['WinRM sobre HTTP', 'Usa WinRM sobre HTTPS (5986) o desactívalo.'],
  'port-3306': ['MySQL/MariaDB accesible desde la LAN', 'Enlázalo a localhost o fíltralo con el firewall.'],
  'port-5432': ['PostgreSQL accesible desde la LAN', 'Restringe pg_hba.conf o fíltralo con el firewall.'],
  'port-1433': ['MS SQL Server accesible desde la LAN', 'Fíltralo con el firewall.'],
  'port-1521': ['Listener de Oracle accesible desde la LAN', 'Fíltralo con el firewall.'],
  'port-139': ['Servicio de sesión NetBIOS', 'Desactiva NetBIOS sobre TCP/IP si no lo usas.'],
  'port-111': ['Portmapper RPC expuesto', 'Fíltralo si no sirves NFS a la LAN.'],
}

export function esRisk(id: string, field: 0 | 1, fallback: string): string {
  const key = Object.keys(TEXT).find((k) => id === k || id.startsWith(`${k}-`))
  const text = key ? TEXT[key][field] : ''
  return text || fallback
}
