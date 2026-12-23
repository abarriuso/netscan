import { useEffect, useMemo, useRef, useState } from 'react'
import Segmented from '@/components/Segmented'
import { Minus, Plus, RotateCcw } from 'lucide-react'
import { GlassPanel } from '@/components/metrics'
import { RoleIcon } from '@/components/RoleIcon'
import { ROLE_ICON } from '@/lib/roles'
import { usePoll } from '@/hooks/useNetscan'
import { api } from '@/lib/api'
import { openDeviceDetail } from '@/lib/deviceDetail'
import { fmtMs } from '@/lib/format'
import type { DeviceRole, MapNode } from '@/types'
import PanelError from './PanelError'
import IpMap from './IpMap'
import { useI18n } from '@/i18n/context'

const W = 1000
const H = 660
const CX = W / 2
const CY = H / 2
const R_MIN = 70
const R_MAX = 290
const R_OFFLINE = 312
// RTT → radius on a log scale: 0.1 ms sits by the gateway, 200 ms at the rim.
const RTT_LO = 0.1
const RTT_HI = 200
const GUIDES = [0.5, 1, 5, 20, 100]

function radiusFor(rtt: number | null, online: boolean): number {
  if (!online || rtt == null) return R_OFFLINE
  const x = Math.min(Math.max(rtt, RTT_LO), RTT_HI)
  const f = Math.log(x / RTT_LO) / Math.log(RTT_HI / RTT_LO)
  return R_MIN + f * (R_MAX - R_MIN)
}

const ROLE_ORDER: DeviceRole[] = [
  'netscan',
  'network',
  'hypervisor',
  'vm',
  'server',
  'nas',
  'workstation',
  'mobile',
  'media',
  'iot',
  'camera',
  'printer',
  'unknown',
]

function ipNum(ip: string): number {
  return ip.split('.').reduce((n, o) => n * 256 + Number(o), 0)
}

interface Placed extends MapNode {
  x: number
  y: number
  r: number
}

function layout(nodes: MapNode[]): { centre: Placed | null; placed: Placed[] } {
  const centreNode = nodes.find((n) => n.role === 'gateway') ?? null
  const rest = nodes.filter((n) => n !== centreNode)
  const byRole = new Map<DeviceRole, MapNode[]>()
  for (const n of rest) byRole.set(n.role, [...(byRole.get(n.role) ?? []), n])
  const roles = [...byRole.keys()].sort((a, b) => ROLE_ORDER.indexOf(a) - ROLE_ORDER.indexOf(b))
  const total = rest.length || 1
  const placed: Placed[] = []
  let angle = -Math.PI / 2
  for (const role of roles) {
    const members = (byRole.get(role) ?? []).sort((a, b) => ipNum(a.ip) - ipNum(b.ip))
    // Each role gets a sector proportional to its size (min. one slot).
    const sector = (Math.max(members.length, 1) / total) * Math.PI * 2
    members.forEach((n, i) => {
      const a = angle + (sector * (i + 0.5)) / members.length
      const r = radiusFor(n.latency_ms, n.online)
      placed.push({ ...n, r, x: CX + r * Math.cos(a), y: CY + r * Math.sin(a) })
    })
    angle += sector
  }
  const centre = centreNode ? { ...centreNode, r: 0, x: CX, y: CY } : null
  return { centre, placed }
}

/** Node radius: grows with the number of open ports. */
const nodeSize = (n: MapNode, isCentre: boolean) => (isCentre ? 17 : 8 + Math.min(n.ports.length, 10) * 0.6)

const TONE_STROKE = (n: MapNode) =>
  !n.online || n.latency_ms == null ? '#5b6573' : n.latency_ms < 30 ? '#2de2e6' : n.latency_ms < 100 ? '#ffc44d' : '#ff5c6c'

/** Latency radar: the gateway at the centre, every device at a distance
 *  proportional to its live RTT (log scale), grouped in sectors by inferred
 *  role. Icon = role, ring = risk, dashed = offline, amber dot = untrusted. */
export default function NetworkMap() {
  const { t } = useI18n()
  const { data, error, refresh } = usePoll(api.map, 10000)
  const [hover, setHover] = useState<Placed | null>(null)
  const [focusRole, setFocusRole] = useState<DeviceRole | null>(null)
  const [labels, setLabels] = useState<'name' | 'ip' | 'none'>('name')
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null)
  const svgRef = useRef<SVGSVGElement>(null)

  // Wheel zoom with a native, non-passive listener: React's onWheel is
  // passive, so the page scrolled underneath every time the map zoomed.
  useEffect(() => {
    const el = svgRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      setZoom((z) => Math.min(Math.max(z * (e.deltaY < 0 ? 1.1 : 1 / 1.1), 0.5), 4))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  })

  const { centre, placed } = useMemo(() => layout(data?.nodes ?? []), [data])
  const roles = useMemo(
    () => Object.entries(data?.roles ?? {}).sort((a, b) => b[1] - a[1]) as [DeviceRole, number][],
    [data],
  )

  const toSvg = (dx: number, dy: number) => {
    const el = svgRef.current
    if (!el) return { x: dx, y: dy }
    const scale = W / el.clientWidth
    return { x: dx * scale, y: dy * scale }
  }

  const all = centre ? [centre, ...placed] : placed
  const label = (n: Placed) => (labels === 'ip' ? n.ip : labels === 'name' ? (n.name.length > 18 ? `${n.name.slice(0, 17)}…` : n.name) : '')

  return (
    <div className="space-y-12">
      <GlassPanel
        title={t('mapTitle')}
        right={
          <div className="-mb-1.5 flex flex-wrap items-center justify-end gap-1.5">
            <Segmented
              label={t('mapLabelName')}
              value={labels}
              onChange={setLabels}
              options={(['name', 'ip', 'none'] as const).map((l) => ({
                value: l,
                label: t(l === 'name' ? 'mapLabelName' : l === 'ip' ? 'mapLabelIp' : 'mapLabelNone'),
              }))}
            />
            <span className="mx-2 h-4 w-px bg-white/10" />
            <button className="press rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground" onClick={() => setZoom((z) => Math.min(z * 1.25, 4))} aria-label="zoom in">
              <Plus className="h-3.5 w-3.5" />
            </button>
            <button className="press rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground" onClick={() => setZoom((z) => Math.max(z / 1.25, 0.5))} aria-label="zoom out">
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              className="press rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground"
              onClick={() => {
                setZoom(1)
                setPan({ x: 0, y: 0 })
              }}
              aria-label="reset view"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        }
      >
        <PanelError error={error} onRetry={refresh} />
        <div className="flex flex-wrap gap-1.5 pb-4">
          {roles.map(([role, n]) => (
            <button
              key={role}
              onClick={() => setFocusRole((r) => (r === role ? null : role))}
              aria-pressed={focusRole === role}
              className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs transition-colors ${focusRole === role ? 'bg-white/[0.1] text-foreground' : 'text-muted-foreground hover:border-white/20 hover:text-foreground'}`}
            >
              <RoleIcon role={role} className="h-3 w-3" />
              {t('role', role)} <span className="text-muted-foreground">{n}</span>
            </button>
          ))}
        </div>
        {all.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">{t('mapEmpty')}</p>
        ) : (
          <div className="relative overflow-hidden rounded-xl bg-[radial-gradient(circle_at_center,rgba(45,226,230,0.06),transparent_60%)]">
            <svg
              ref={svgRef}
              viewBox={`0 0 ${W} ${H}`}
              className="h-[min(66vh,620px)] w-full cursor-grab touch-none select-none active:cursor-grabbing"
              onPointerDown={(e) => {
                drag.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y }
                ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
              }}
              onPointerMove={(e) => {
                if (!drag.current) return
                const d = toSvg(e.clientX - drag.current.x, e.clientY - drag.current.y)
                setPan({ x: drag.current.px + d.x / zoom, y: drag.current.py + d.y / zoom })
              }}
              onPointerUp={() => (drag.current = null)}
              onPointerCancel={() => (drag.current = null)}
              role="img"
              aria-label={t('mapAria', all.length)}
            >
              <g transform={`translate(${CX} ${CY}) scale(${zoom}) translate(${-CX + pan.x} ${-CY + pan.y})`}>
                {GUIDES.map((ms) => {
                  const r = radiusFor(ms, true)
                  return (
                    <g key={ms}>
                      <circle cx={CX} cy={CY} r={r} fill="none" stroke="rgba(233,236,241,0.09)" strokeDasharray="2 5" />
                      <text x={CX + 4} y={CY - r - 3} fill="rgba(233,236,241,0.5)" fontSize={10} fontFamily="Geist Variable, sans-serif">
                        {ms} ms
                      </text>
                    </g>
                  )
                })}
                <circle cx={CX} cy={CY} r={R_OFFLINE} fill="none" stroke="rgba(233,236,241,0.14)" strokeDasharray="4 6" />
                <text x={CX + 4} y={CY - R_OFFLINE - 3} fill="rgba(233,236,241,0.5)" fontSize={10} fontFamily="Geist Variable, sans-serif">
                  {t('mapOfflineRing')}
                </text>

                {centre &&
                  placed.map((n) => (
                    <line
                      key={`e-${n.id}`}
                      x1={CX}
                      y1={CY}
                      x2={n.x}
                      y2={n.y}
                      stroke={TONE_STROKE(n)}
                      strokeOpacity={focusRole && n.role !== focusRole ? 0.05 : n.online ? 0.28 : 0.12}
                      strokeDasharray={n.online ? undefined : '3 4'}
                    />
                  ))}

                {all.map((n) => {
                  const dim = focusRole != null && n.role !== focusRole && n !== centre
                  const size = nodeSize(n, n === centre)
                  const color = n === centre ? '#2de2e6' : n.online ? '#aeb8c4' : '#5b6573'
                  const Icon = ROLE_ICON[n.role] ?? ROLE_ICON.unknown
                  const risky = n.risk_level === 'high' || n.risk_level === 'critical'
                  return (
                    <g
                      key={n.id}
                      transform={`translate(${n.x} ${n.y})`}
                      opacity={dim ? 0.18 : n.online ? 1 : 0.55}
                      className="cursor-pointer"
                      onPointerEnter={() => setHover(n)}
                      onPointerLeave={() => setHover((h) => (h?.id === n.id ? null : h))}
                      onClick={(e) => {
                        e.stopPropagation()
                        if (n.mac) openDeviceDetail(n.mac)
                      }}
                    >
                      {risky && (
                        <circle r={size + 6} fill="none" stroke={'#ff5c6c'} strokeWidth={1.5} strokeOpacity={0.8}>
                          <animate attributeName="r" values={`${size + 4};${size + 9};${size + 4}`} dur="2.4s" repeatCount="indefinite" />
                        </circle>
                      )}
                      <circle
                        r={size}
                        fill="#0b0e12"
                        stroke={color}
                        strokeWidth={hover?.id === n.id ? 2.5 : 1.5}
                        strokeDasharray={n.online ? undefined : '3 3'}
                      />
                      <Icon x={-size * 0.58} y={-size * 0.58} width={size * 1.16} height={size * 1.16} color={color} strokeWidth={2} aria-hidden />
                      {!n.trusted && n !== centre && <circle cx={size * 0.75} cy={-size * 0.75} r={3} fill="#ffc44d" />}
                    </g>
                  )
                })}

                {/* Names go in a second pass, on top of every node, and point
                    away from the gateway so neighbours don't cover each other. */}
                {labels !== 'none' &&
                  all.map((n) => {
                    const size = nodeSize(n, n === centre)
                    const dx = n.x - CX
                    const dy = n.y - CY
                    const cos = dx / (Math.hypot(dx, dy) || 1)
                    const side = n !== centre && Math.abs(cos) > 0.4 ? Math.sign(cos) : 0
                    // At the very bottom of the outer ring there is no room below.
                    const above = !side && n !== centre && (dy < 0 || !n.online)
                    return (
                      <text
                        key={`t-${n.id}`}
                        x={n.x + side * (size + 6)}
                        y={n.y + (side ? 3.5 : above ? -size - 6 : size + 13)}
                        textAnchor={side > 0 ? 'start' : side < 0 ? 'end' : 'middle'}
                        fontSize={n === centre ? 12 : 10.5}
                        opacity={focusRole != null && n.role !== focusRole && n !== centre ? 0.18 : 1}
                        fill={n.online ? 'rgba(233,236,241,0.88)' : 'rgba(233,236,241,0.5)'}
                        stroke="#040507"
                        strokeWidth={3}
                        paintOrder="stroke"
                        className="pointer-events-none"
                      >
                        {label(n)}
                      </text>
                    )
                  })}
              </g>
            </svg>
            {hover && (
              <div className="pointer-events-none absolute left-3 top-3 w-[290px] rounded-lg border border-white/10 bg-popover/95 p-3.5 text-xs shadow-hard-lg backdrop-blur-md">
                <div className="flex items-center gap-2 text-[13px] font-medium text-foreground">
                  <RoleIcon role={hover.role} />
                  <span className="truncate">{hover.name}</span>
                </div>
                <div className="mt-1 tabular-nums text-[11px] text-muted-foreground">
                  {hover.ip}
                  {hover.mac ? ` · ${hover.mac}` : ''}
                </div>
                <div className="text-muted-foreground">{hover.vendor || '—'}{hover.virtual ? ` · ${hover.virtual}` : ''}{hover.randomized_mac ? ` · ${t('mapRandomMac')}` : ''}</div>
                <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-0.5">
                  <dt className="text-muted-foreground">{t('mapState')}</dt>
                  <dd className={hover.online ? 'text-foreground' : 'text-muted-foreground'}>
                    {hover.online ? 'up' : 'down'}
                    {hover.method ? ` · ${hover.method}` : ''}
                  </dd>
                  <dt className="text-muted-foreground">RTT</dt>
                  <dd>{fmtMs(hover.latency_ms)}</dd>
                  <dt className="text-muted-foreground">{t('mapRole')}</dt>
                  <dd>{t('role', hover.role)}</dd>
                  <dt className="text-muted-foreground">{t('mapRisk')}</dt>
                  <dd className={hover.risk_level === 'low' ? 'text-foreground' : hover.risk_level === 'medium' ? 'text-warn' : 'text-destructive'}>
                    {hover.risk_score}/100 · {t('riskLevel', hover.risk_level)}
                  </dd>
                  <dt className="text-muted-foreground">{t('colPorts')}</dt>
                  <dd className="truncate">{hover.ports.join(', ') || '—'}</dd>
                </dl>
                <p className="mt-2 text-[11px] leading-snug text-muted-foreground">{hover.role_reasons.join(' · ')}</p>
              </div>
            )}
          </div>
        )}
        <p className="mt-3 max-w-4xl text-xs leading-relaxed text-muted-foreground">{t('mapLegend')}</p>
      </GlassPanel>
      <IpMap />
    </div>
  )
}
