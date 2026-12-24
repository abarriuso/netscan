import { useMemo, useState, type Ref } from 'react'
import { RoleIcon } from '@/components/RoleIcon'
import Scene3D, { type SceneControls, type SceneLabel } from '@/components/Scene3D'
import SceneCard from '@/components/SceneCard'
import { Bar } from '@/components/metrics'
import { useI18n } from '@/i18n/context'
import { arc, linkColor, pulseSpeed, radar, RADAR_VIEW, reach, RINGS, WIDER, type Station } from '@/lib/charts/radar'
import { openDeviceDetail } from '@/lib/deviceDetail'
import { DASH, fmtMs, fmtNum } from '@/lib/format'
import type { Insets } from '@/lib/gl/camera'
import type { Geometry, RGBA } from '@/lib/gl/geometry'
import type { Side } from '@/lib/gl/labels'
import { hex, type Vec3 } from '@/lib/gl/math'
import { GL } from '@/lib/palette'
import { LEVEL_TEXT } from '@/lib/risk'
import type { DeviceRole, MapNode } from '@/types'

export type Naming = 'name' | 'ip' | 'none'

const INSET: Insets = { top: 40, right: 110, bottom: 40, left: 110 }

const isRisky = (n: MapNode) => n.risk_level === 'high' || n.risk_level === 'critical'

/** Which way a name may go, best first: away from the gateway. */
function sidesOf({ angle, r }: Station): Side[] {
  if (r === 0) return ['up']
  const [x, z] = [Math.sin(angle), Math.cos(angle)]
  const across: Side[] = x > 0 ? ['right', 'left'] : ['left', 'right']
  const along: Side[] = z > 0 ? ['down', 'up'] : ['up', 'down']
  return Math.abs(x) > 0.35 ? [across[0], ...along, across[1]] : [along[0], ...across, along[1]]
}

const cap = ({ block }: Station): Vec3 => [block.x, block.h, block.z]

/**
 * The network seen from the gateway: each device stands at a distance that grows
 * with its round-trip time (by logarithm), in the sector of its role, and the
 * light on its link runs slower the longer it takes to answer.
 */
export default function NetworkMap({ nodes, role, naming, ref }: { nodes: MapNode[]; role: DeviceRole | null; naming: Naming; ref?: Ref<SceneControls> }) {
  const { t } = useI18n()
  const [hovered, setHovered] = useState<string | null>(null)

  const stations = useMemo(() => radar(nodes), [nodes])
  const inFocus = useMemo(() => (s: Station) => role === null || s.node.role === role, [role])
  const blocks = useMemo(() => stations.map((s) => (inFocus(s) ? s.block : { ...s.block, alpha: 0.16, glow: 0.1 })), [stations, inFocus])
  const gateway = stations.find((s) => s.r === 0)

  const backdrop = useMemo(
    () => (g: Geometry, enter: number) => {
      for (const { ms, r } of RINGS) g.ring(r * enter, [...GL.line, ms === null ? 0.3 : 0.2], { dashed: ms === null, wider: WIDER })
      stations.forEach((s, i) => {
        const { node, block, r } = s
        const shown = inFocus(s) ? 1 : 0.15
        if (isRisky(node)) g.halo(block.x, block.z, 0.62, [...GL.red, 0.9 * shown])
        if (!gateway || r === 0) return
        const col: RGBA = [...hex(linkColor(node)), (node.online ? 0.34 : 0.2) * shown * enter]
        g.stroke(arc(cap(gateway), cap(s)), col, node.online && node.latency_ms !== null && shown === 1 ? { width: 1.2, speed: pulseSpeed(node.latency_ms), phase: (i * 0.37) % 1 } : {})
      })
    },
    [stations, gateway, inFocus],
  )
  const marker = useMemo(() => {
    const s = stations.find((x) => x.node.id === hovered)
    if (!s || !gateway || s.r === 0) return undefined
    return (g: Geometry) => {
      g.stroke(arc(cap(gateway), cap(s)), [...hex(linkColor(s.node)), 1], { width: 2.4 })
      g.ring(s.r, [...GL.line, 0.7], { width: 1.4, wider: WIDER })
    }
  }, [stations, gateway, hovered])

  const labels = useMemo<SceneLabel[]>(
    () => [
      ...stations.filter(inFocus).map((s) => {
        const { node } = s
        return {
          id: node.id,
          at: { block: node.id },
          sides: sidesOf(s),
          pick: node.id,
          node: (
            <span className={`flex items-center gap-1.5 text-xs leading-tight ${isRisky(node) ? 'text-destructive' : node.online ? '' : 'text-muted-foreground'}`}>
              <RoleIcon role={node.role} className="h-3.5 w-3.5 shrink-0" />
              {naming === 'none' ? null : naming === 'ip' ? node.ip : node.name}
              {!node.trusted && <i className="h-1.5 w-1.5 rounded-full bg-warn" title={t('unverified')} />}
            </span>
          ),
        }
      }),
      ...RINGS.map(({ ms, r }) => ({
        id: `ring${ms}`,
        at: [0, 0, r] as Vec3,
        sides: ['down'] as const,
        node: <span className="text-[0.6875rem] tabular-nums text-muted-foreground">{ms === null ? t('mapOfflineRing') : `${fmtNum(ms, ms < 1 ? 1 : 0)} ms`}</span>,
      })),
    ],
    [stations, inFocus, naming, t],
  )

  const card = (id: string) => {
    const n = nodes.find((x) => x.id === id)
    if (!n) return null
    return (
      <SceneCard
        title={n.name}
        aside={n.online ? t('online') : t('offline')}
        sub={[n.ip, n.mac].filter(Boolean).join(' · ')}
        rows={[
          [t('role'), t('roleName', n.role)],
          ['RTT', n.method ? `${fmtMs(n.latency_ms)} · ${n.method}` : fmtMs(n.latency_ms)],
          [t('risk'), `${n.risk_score} · ${t('riskLevel', n.risk_level)}`, LEVEL_TEXT[n.risk_level]],
          [t('vendor'), [n.vendor, n.virtual, n.randomized_mac && t('randomMac')].filter(Boolean).join(' · ') || DASH],
          [t('openPorts'), n.ports.join(', ') || DASH],
        ]}
      >
        {n.role_reasons.length > 0 && <p className="mt-2 text-muted-foreground">{n.role_reasons.join(' · ')}</p>}
        {!n.trusted && <p className="mt-2 text-warn">{t('unverified')}</p>}
      </SceneCard>
    )
  }

  return (
    <Scene3D
      ref={ref}
      title={t('mapAria', nodes.length)}
      blocks={blocks}
      backdrop={backdrop}
      marker={marker}
      labels={labels}
      view={RADAR_VIEW}
      inset={INSET}
      reflect={0.12}
      hovered={hovered}
      onHover={setHovered}
      onPick={(id) => {
        const mac = nodes.find((n) => n.id === id)?.mac
        if (mac) openDeviceDetail(mac)
      }}
      card={card}
      flat={<Distances stations={stations.filter(inFocus)} naming={naming} />}
    />
  )
}

/** The same map as a list by role, each device with a bar as long as its distance:
 *  for phones and browsers without WebGL2. */
function Distances({ stations, naming }: { stations: Station[]; naming: Naming }) {
  const { t } = useI18n()
  const roles = [...new Set(stations.map((s) => s.node.role))]
  return (
    <div className="grid gap-8 md:grid-cols-2">
      {roles.map((role) => (
        <section key={role}>
          <h2 className="flex items-center gap-2 pb-2 text-[0.8125rem] text-muted-foreground">
            <RoleIcon role={role} />
            {t('roleName', role)}
          </h2>
          <ul>
            {stations
              .filter((s) => s.node.role === role)
              .map(({ node, r }) => (
                <li key={node.id} className="border-t border-white/[0.06]">
                  <button
                    onClick={() => node.mac && openDeviceDetail(node.mac)}
                    className="grid w-full grid-cols-[minmax(0,1.2fr)_1fr_minmax(4.5rem,auto)] items-center gap-4 py-2.5 text-left text-[0.8125rem] hover:bg-white/[0.03]"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span className={node.online ? '' : 'text-muted-foreground'}>{naming === 'ip' ? node.ip : node.name}</span>
                      {!node.trusted && <i className="h-1.5 w-1.5 shrink-0 rounded-full bg-warn" title={t('unverified')} />}
                      {isRisky(node) && <span className="text-xs text-destructive">{node.risk_score}</span>}
                    </span>
                    <Bar percent={(r / reach(null)) * 100} className={node.online ? undefined : 'bg-white/20'} />
                    <span className="text-right tabular-nums text-muted-foreground">{node.online ? fmtMs(node.latency_ms) : t('offline')}</span>
                  </button>
                </li>
              ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
