# El dashboard, pestaña a pestaña

[English](DASHBOARD.md) · **Español** · [← Volver al README](../README.es.md)

El dashboard (`http://localhost:8600`) es una sola página con una cabecera,
nueve pestañas y una terminal acoplada abajo. Solo la pestaña visible consulta
la API; las demás ni siquiera están montadas. El navegador recuerda la última
pestaña que abriste.

> **De dónde salen los datos.** Casi todo lo que sigue se construye a partir
> de dos fuentes: los **escaneos** (descubrimiento + enriquecimiento por
> equipo, a demanda o cada `interval_minutes`, 60 por defecto) y el **monitor
> en vivo** (un sondeo por equipo conocido cada 5 s). Un equipo solo existe
> para NetScan después de que un escaneo lo encuentre; el monitor en vivo no
> descubre hosts nuevos por sí solo. Los paneles que dicen "ejecuta un
> escaneo" están vacíos hasta entonces: es lo esperado, no un fallo.

## Cabecera

- **Las nueve pestañas**, con la abierta subrayada. En el móvil se desplazan en
  horizontal bajo el logo.
- **En vivo / Por sondeo / Sin conexión.** Estado del flujo de eventos: WebSocket,
  respaldo por HTTP o API inaccesible.
- Menú **Escanear** (atajos **R** rápido, **F** completo):
  - *Escaneo rápido* — descubrimiento, DNS inverso, mDNS, los 27 puertos TCP
    más comunes, huella HTTP/TLS de las interfaces web y 5 ecos ICMP por host
    (más `nmap -sV` si está instalado). Unos 20–60 s en una /24.
  - *Escaneo completo* — todo lo anterior sobre 58 puertos TCP, más cada
    herramienta de auditoría instalada (nuclei, whatweb, testssl.sh, cada una
    limitada a 10–20 objetivos). Minutos.
  - *Herramientas sueltas* — ejecuta una sola etapa (solo descubrimiento ARP,
    mDNS, nmap, RustScan, nuclei, whatweb, testssl.sh). Las que no están
    instaladas aparecen con "no instalado".
- Mientras corre un escaneo la cabecera muestra la etapa, los hosts
  `hechos/total`, el tiempo transcurrido, una ETA lineal durante la etapa por
  host y la última línea del backend (clic para saltar a En vivo); ahí mismo
  avisa si el progreso llega por HTTP en lugar de WebSocket.
- **ES/EN** cambia el idioma (arranca en el del navegador), **?** repite el
  tutorial y la **llave** abre el diálogo del token de la API.

El **modo de descubrimiento** está al pie de cada página: `descubrimiento ARP`
(ejecutándose como administrador/root: ARP crudo con scapy) o `barrido ICMP
(sin admin)` (barrido de ping + la caché ARP del sistema: los mismos hosts en
el segmento local, algo más lento, rechazado por encima de un /20). A su lado
sale el backend de los pings (API nativa o sockets ICMP, no un proceso `ping`
por sondeo), o el comando `ping` del sistema si tuvo que recurrir a él.

## Las gráficas 3D

Cinco pestañas empiezan con una gráfica que va de lado a lado de la ventana. Su
texto es HTML normal, siempre del mismo tamaño y sin etiquetas que se tapen.
Apunta a cualquier cosa para ver sus datos, haz clic en un equipo para abrir su
perfil y arrastra para girar la gráfica. El cian es lo vivo o activo, el ámbar
pide una mirada, el rojo es un fallo o un riesgo alto y el gris está
desconectado. En el móvil, y en navegadores sin WebGL2, los mismos datos salen
como lista o gráfica plana. Con "reducir movimiento" activado en el sistema no
se mueve nada.

## 1 · En vivo — "¿está todo arriba ahora mismo?"

![Pestaña En vivo: cifras de latencia en vivo, gráfica LAN/gateway/Internet y tablero de uptime](screenshots/live.es.png)

- **Seis cifras en vivo**: equipos arriba (y cuántos respondieron al último
  tick), RTT medio de la LAN (equipos que responden ICMP/TCP), RTT del
  gateway, RTT de Internet (a `live_wan_targets`, 1.1.1.1 y 8.8.8.8 por
  defecto), pérdida de Internet en el último minuto, y la cadencia de sondeo
  con la duración del último tick.
- **Gráfica de latencia en vivo** de los últimos minutos: una franja para el
  gateway, otra para la media de la LAN y otra para Internet, refrescada cada
  3 s. Apunta para ver los valores de ese momento y cuántos equipos respondían.
- **Cómo se sondea un equipo:** eco ICMP → conexión TCP a un puerto que ya se
  sabe abierto → ARP (`SendARP` en Windows; en Linux la tabla de vecinos del
  kernel, donde `REACHABLE` cuenta como arriba). El paso ARP demuestra que el
  equipo está, pero no da RTT. Se declara **caído tras 3 sondeos fallidos
  seguidos (15 s)** y vuelve a estar arriba con la primera respuesta. Como
  máximo se sondean 120 equipos por tick (`live_max_devices`).
- **Tablero de uptime**: una fila por equipo con estado actual,
  disponibilidad, barras tipo status page, caídas y cuánto lleva
  arriba/caído. Ventanas **1 h / 24 h / 7 d / 30 d**; filtros *todos / caídos
  / < 99 %*; orden por disponibilidad, nombre, caídas o RTT. Arriba, la
  disponibilidad media de toda la red, la **cobertura** y las caídas en 24 h.
- **Cifras honestas:** la disponibilidad es *sondeos respondidos / sondeos
  enviados mientras NetScan estaba en marcha*. El tiempo con NetScan parado
  sale en gris ("sin datos") y nunca cuenta como caída; la **cobertura** dice
  qué parte de la ventana se observó de verdad. Un "≥" delante de una duración
  significa que el estado empezó antes de que NetScan vigilara ese equipo. Los
  datos se guardan en tramos de 5 minutos durante 35 días.

## 2 · Resumen — la red de un vistazo

Es la pestaña de la captura del principio de este README.

- **Cifras clave**, cada una con una cifra real debajo: equipos en línea
  (nuevos en las últimas 24 h), equipos sin verificar, alertas sin leer,
  calidad media (y el peor equipo), latencia media (y p95), último escaneo
  (duración y próximo escaneo programado). Pasa el ratón por la calidad o
  la latencia para ver su fórmula exacta.
- **Una columna por equipo**, tan alta como su latencia, sus puertos abiertos o
  su calidad. Un equipo desconectado se puede despertar desde su ficha.
- **Estado del sistema** del host de NetScan: CPU por núcleo, RAM/swap,
  discos, tráfico en vivo por interfaz con velocidad de enlace, el proceso de
  NetScan, peticiones servidas, clientes WebSocket, si hay autenticación, si el
  dashboard está compilado, gateway, modo de descubrimiento, próximo escaneo,
  escaneos fallidos y eventos por minuto.
- **Feed de alertas**: equipo nuevo, cambio de IP, equipo caído/recuperado,
  puertos abiertos o cerrados, conflicto de IP y **cambio de MAC del
  gateway**. Filtra las no leídas, marca una o todas como leídas; clic en una
  alerta para abrir ese equipo. Las mismas alertas se envían por Apprise si
  configuraste `notify_urls`.

## 3 · Dispositivos — el inventario

![Pestaña Dispositivos: inventario con rol, latencia, calidad, riesgo y puertos](screenshots/devices.es.png)

- Una fila por equipo: nombre, IP, MAC (clic en IP/MAC para copiar),
  fabricante, **rol inferido** (gateway, hipervisor, NAS, servidor, PC,
  móvil, impresora, multimedia, cámara, IoT, equipo de red, VM…), latencia,
  jitter, pérdida, **calidad 0–100**, **riesgo 0–100**, puertos abiertos (con
  la versión de `nmap -sV` en el tooltip cuando se conoce) y confianza.
- Columnas ordenables (los valores sin dato siempre van al final) y filtro de
  texto. En el móvil la tabla pasa a una lista que conserva todas las métricas.
- Acciones por fila: **marcar como confiable** (quita el factor de riesgo "no
  verificado" y la marca de revisión), **test de velocidad**
  (latencia/jitter/pérdida/handshake TCP a demanda) y, en los desconectados,
  **Wake-on-LAN**.
- **Exportar** a CSV o JSON con rol, riesgo y disponibilidad de 24 h.
- Clic en un nombre abre el **perfil del equipo** (ver abajo).

## 4 · Mapa — dónde está cada equipo

![Pestaña Mapa: radar de latencia en 3D y mapa de direcciones IP](screenshots/map.es.png)

- **Radar de latencia**: el gateway en el centro; cada equipo a una distancia
  igual a su RTT en vivo en escala logarítmica (anillos en 0,5 / 1 / 5 / 20 /
  100 ms, y uno discontinuo para los desconectados o sin medir). Sector e icono
  = rol, tamaño del bloque = puertos abiertos, enlace y nombre en rojo = riesgo
  alto/crítico, punto ámbar = sin verificar, y la luz de cada enlace va más
  lenta cuanto más tarda en responder. Elige un rol para dejar encendidos solo
  sus equipos. Arrastra para girar, zoom con los botones, etiquetas por nombre,
  IP o ninguna; clic en un equipo para su perfil.
- **Mapa de direcciones IP** de la subred escaneada: cada dirección coloreada
  como red, broadcast, gateway, este host, en uso (en línea/desconectado) o
  libre, con el porcentaje de ocupación. Admite hasta una /22 (1024
  direcciones).

## 5 · Seguridad — qué está expuesto y por qué importa

![Pestaña Seguridad: resumen de riesgo, una torre por equipo y ranking](screenshots/security.es.png)

- Resumen del **riesgo de la red**: puntuación media, equipos en cada
  nivel, equipos sin verificar, MACs aleatorias, certificados que caducan en
  < 30 días y hallazgos de los escáneres.
- **Una torre por equipo**, tan alta como su puntuación, de mayor a menor (los
  48 con más riesgo).
- **Ranking de riesgo**: cada equipo con su puntuación 0–100 y cada factor
  desglosado con puntos, evidencia y solución. Escala: 0–19 bajo · 20–44 medio
  · 45–69 alto · 70–100 crítico. Los factores son heurísticos y
  transparentes, por ejemplo Telnet (+30), API de Docker / Redis / MongoDB sin
  autenticación, VNC, FTP, RDP, MQTT, SMB, bases de datos accesibles desde la
  LAN, > 10 puertos abiertos, certificados caducados o a punto de caducar, TLS
  < 1.2, certificados autofirmados, páginas de login por HTTP plano, hallazgos
  de nuclei/testssl, conflictos de IP, no confiable, llegó en las últimas
  24 h, MAC aleatoria. El total se limita a 100.
- **Integridad del gateway**: la MAC del gateway se registra en cada escaneo;
  un cambio significa un router sustituido… o ARP spoofing. Los conflictos de
  IP (una IP que responde desde varias MACs) también aparecen aquí.
- **Servicios de riesgo expuestos** agrupados por puerto, **certificados TLS**
  (sujeto, emisor, caducidad, autofirmado) y **hallazgos de los escáneres**.
- **Alcance realista:** es una revisión de exposición de tu LAN, no una
  prueba de penetración. Los hallazgos solo aparecen tras un escaneo
  *completo* con nuclei y/o testssl.sh instalados (testssl.sh y whatweb solo
  funcionan en Linux/WSL).

## 6 · Analítica — cómo evoluciona la red

![Pestaña Analítica: matriz de puertos y tendencias por escaneo](screenshots/analytics.es.png)

- **Matriz de puertos**: equipos en filas, puertos en columnas y un bloque por
  cada puerto abierto, ámbar si es de riesgo (hasta 40 equipos y 28 puertos).
- **Tendencias en el tiempo**, un punto por escaneo: latencia media, calidad
  media, throughput medio, equipos por escaneo, pérdida de paquetes y equipos
  que responden ICMP. Necesita al menos 2 escaneos; se guardan los últimos
  200.
- **Top de fabricantes, sistemas operativos y puertos abiertos** de todo el
  inventario (el SO es una estimación de `nmap`/heurística, no una verdad
  absoluta).
- **Servicios web y TLS**: cada interfaz web encontrada en el último escaneo
  con su título, servidor, estado del certificado (válido/caducado, días
  restantes, autofirmado) y sus hallazgos de seguridad.

## 7 · Herramientas — diagnóstico desde el host de NetScan

![Pestaña Herramientas: resultados de tiempos HTTP, ping y traceroute](screenshots/tools.es.png)

Todo se ejecuta en el **servidor**, así que los resultados muestran la red
vista desde la máquina que ejecuta NetScan, no desde tu navegador. No hacen
falta binarios externos, y cada sondeo se emite también a la terminal (filtro
"tools").

| Herramienta | Qué hace |
|---|---|
| Ping | Ecos ICMP nativos: mín/media/máx, desviación, jitter, pérdida |
| Traceroute | ICMP con TTL limitado salto a salto con RTT y nombres inversos (hasta 30 saltos) |
| Tiempos HTTP | GET con fases DNS / TCP / TLS / TTFB / transferencia, código, cabeceras clave y cabeceras de seguridad que faltan |
| Inspector TLS | Protocolo, cifrado, ALPN, tiempo de handshake, confianza de la cadena (almacén del sistema), SANs, clave, caducidad |
| Consulta DNS | Cualquier tipo de registro contra cualquier resolver, cronometrado (cliente RFC 1035 propio) |
| Benchmark de resolvers | La misma consulta al gateway, tu AdGuard/Pi-hole y 1.1.1.1 / 8.8.8.8 / 9.9.9.9 — mediana de 3 |
| Comprobación TCP | Tiempo de handshake a un puerto (×3) y el banner, si lo envía |
| Escaneo de puertos | Escaneo TCP connect de **una IPv4 privada** (solo RFC 1918, máximo 4096 puertos); vacío = los 58 puertos por defecto |
| Calculadora de subred | Red, máscara, wildcard, broadcast y rango de hosts de un CIDR |
| Consulta de MAC | Fabricante (OUI), detección de MAC aleatoria/privada y de NIC virtual |

## 8 · Integraciones — los servicios de tu homelab

![Pestaña Integraciones: Proxmox VE, TrueNAS, AdGuard Home, Pi-hole y marcadores](screenshots/integrations.es.png)

- **Proxmox VE** (varios nodos/clústeres): invitados (VMs y CTs) con estado,
  vCPUs y memoria, CPU y memoria de cada nodo, invitados en marcha/total y
  versión de PVE.
- **TrueNAS** CORE/SCALE: pools con capacidad usada y salud, y alertas del
  sistema. (La API también recoge discos y resultados SMART; el panel todavía
  no los dibuja.)
- **AdGuard Home**: consultas de hoy, bloqueadas, tasa de bloqueo, tiempo
  medio de procesamiento, clientes.
- **Pi-hole** (API v6): consultas, bloqueadas, dominios en la lista de
  bloqueo, clientes activos / totales.
- **Marcadores propios**: nombre, URL y tu propio logo (PNG/SVG/JPG/WEBP,
  máx. 2 MB) con comprobación de arriba/caído.
- Se añaden, editan y borran **desde la web**, sin tocar el YAML. Las
  instancias definidas en `netscan.yaml` aparecen como "definido en config" y
  aquí son de solo lectura. Los paneles se refrescan cada 30 s mientras la
  pestaña está abierta; un error muestra el motivo (DNS, TLS, auth…).

## 9 · Sistema — ¿está sano el propio NetScan?

![Pestaña Sistema: toolchain y consola de log en vivo](screenshots/system.es.png)

- **Toolchain y capacidades**: qué herramientas externas están instaladas
  (nmap, RustScan, nuclei, whatweb, testssl.sh, masscan), su versión, licencia
  y para qué sirven. `masscan` se detecta pero el motor aún no lo usa.
- **Consola en vivo**: las últimas 300 líneas de `netscan.log`, refrescadas
  cada 5 s.

## Terminal (tecla `` ` ``)

![Terminal acoplada: eventos del backend y del navegador con filtros](screenshots/terminal.es.png)

Un panel acoplado abajo en todas las pestañas con **todos los eventos**: cada
sondeo ARP/ICMP, puerto abierto, respuesta DNS, petición HTTP, certificado, la
línea de comando exacta de cada herramienta externa, los ticks del monitor y
las llamadas a la API (**BE**), mezclados con cada petición que hace tu
navegador (**FE**). Filtra por grupo (scan, puertos, web/tls, dns/icmp, live,
api, navegador, alertas, herramientas, logs) y nivel mínimo, busca por texto o
`/regex/`, pausa, limpia y descarga como `.log` para un informe de fallo.

## Perfil del equipo

<p align="center"><img src="screenshots/device-profile.es.png" width="560" alt="Perfil del equipo, pestaña riesgo: cada factor con evidencia y solución"></p>

Se abre desde el nombre de un equipo, un nodo del mapa, una alerta o el
ranking de riesgo. Pestañas: **resumen** (rol y los motivos, tipo de MAC —
fabricante, aleatoria o NIC virtual —, primera/última vez visto, notas
editables), **uptime** (barras de 24 h, caídas, caída más larga),
**métricas** (historial de latencia/calidad/pérdida, un punto por escaneo o
test de velocidad), **servicios** (puertos con versiones de `nmap -sV`,
interfaces web y certificados), **riesgo** (cada factor con evidencia y
solución) y **línea temporal** (cada evento registrado de ese equipo).

## Tutorial de primera visita

En la primera visita un **tutorial guiado** (foco sobre cada elemento y
contador de pasos; → / Enter, ← y Esc) recorre
todas las secciones y ofrece lanzar el primer escaneo rápido. Repítelo cuando
quieras con el botón **?**.
