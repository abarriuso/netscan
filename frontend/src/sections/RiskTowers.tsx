import { useMemo, useState } from 'react'
import Scene3D, { type SceneLabel } from '@/components/Scene3D'
import SceneCard from '@/components/SceneCard'
import { useI18n } from '@/i18n/context'
import { LEVELS, POINT, towers, towersView } from '@/lib/charts/towers'
import { openDeviceDetail } from '@/lib/deviceDetail'
import type { Insets } from '@/lib/gl/camera'
import type { Geometry } from '@/lib/gl/geometry'
import { hex, type Vec3 } from '@/lib/gl/math'
import { AMBER, GL, RED } from '@/lib/palette'
import { LEVEL_TEXT } from '@/lib/risk'
import type { SecurityDevice } from '@/types'

const INSET: Insets = { top: 40, right: 40, bottom: 84, left: 96 }
const LEVEL_LINE = { medium: hex(AMBER), high: hex(RED), critical: hex(RED) }

/** What makes each device risky: a tower per device, a storey per factor, the
 *  worst on the left. The lines behind are where the risk becomes medium, high
 *  and critical. */
export default function RiskTowers({ devices }: { devices: SecurityDevice[] }) {
  const { t } = useI18n()
  const [hovered, setHovered] = useState<string | null>(null)

  const row = useMemo(() => towers(devices), [devices])
  const blocks = useMemo(() => row.flatMap((d) => d.storeys), [row])
  const worst = row[0]?.device.score ?? 0
  const view = useMemo(() => towersView(row.length, worst), [row.length, worst])
  const half = view.bounds[1][0]
  const levels = useMemo(() => LEVELS.filter((_, i) => i === 0 || worst >= LEVELS[i - 1].from), [worst])

  const backdrop = useMemo(
    () => (g: Geometry) => {
      g.hairline([-half * 1.5, 0, 0.5], [half * 1.5, 0, 0.5], [...GL.line, 0.28], 0.2)
      for (const { from, level } of levels) {
        g.stroke([[-half, from * POINT, -0.5], [half, from * POINT, -0.5], [half * 1.5, from * POINT, -0.5]], [...LEVEL_LINE[level], 0.4], { alphas: [1, 0.6, 0] })
      }
    },
    [half, levels],
  )

  const labels = useMemo<SceneLabel[]>(
    () => [
      ...levels.map(({ from, level }) => ({
        id: level,
        at: [-half, from * POINT, -0.5] as Vec3,
        sides: ['left'] as const,
        node: (
          <span className={`flex flex-col items-end text-xs leading-tight ${LEVEL_TEXT[level]}`}>
            {t('riskLevel', level)}
            <span className="tabular-nums text-muted-foreground">{t('riskFrom', from)}</span>
          </span>
        ),
      })),
      ...row
        .filter((d) => d.device.score > 0)
        .map((d) => ({
          id: `${d.device.mac}/score`,
          at: { block: d.storeys[d.storeys.length - 1].id },
          sides: ['up'] as const,
          node: <span className={`text-[0.8125rem] tabular-nums ${LEVEL_TEXT[d.device.level]}`}>{d.device.score}</span>,
        })),
      ...row.map((d) => ({
        id: d.device.mac,
        at: { block: d.storeys[0].id, face: 'front' as const },
        sides: ['down'] as const,
        pick: d.device.mac,
        node: (
          <span className={`flex items-center gap-1.5 text-[0.6875rem] ${d.device.online ? '' : 'text-muted-foreground'}`}>
            {!d.device.trusted && <i className="h-1.5 w-1.5 rounded-full bg-warn" title={t('unverified')} />}
            {d.device.name}
          </span>
        ),
      })),
    ],
    [row, levels, half, t],
  )

  // By the right end of each line, where the towers are the lowest.
  const narrowLabels = useMemo<SceneLabel[]>(
    () =>
      levels.map(({ from, level }) => ({
        id: level,
        at: [half * 0.6, from * POINT, -0.5],
        sides: ['down'],
        node: (
          <span className={`text-xs ${LEVEL_TEXT[level]}`}>
            {t('riskLevel', level)} <span className="tabular-nums text-muted-foreground">{t('riskFrom', from)}</span>
          </span>
        ),
      })),
    [levels, half, t],
  )

  const card = (mac: string) => {
    const d = devices.find((x) => x.mac === mac)
    if (!d) return null
    return (
      <SceneCard
        title={d.name}
        aside={<span className={LEVEL_TEXT[d.level]}>{`${d.score} · ${t('riskLevel', d.level)}`}</span>}
        sub={d.ip}
        rows={d.factors.map((f) => [t('riskTitle', f.id, f.title), `+${f.points}`, LEVEL_TEXT[f.severity]])}
      >
        {d.factors.length === 0 && <p className="mt-2 text-muted-foreground">{t('riskNone')}</p>}
      </SceneCard>
    )
  }

  return (
    <Scene3D
      title={t('towersAria', devices.length)}
      blocks={blocks}
      backdrop={backdrop}
      labels={labels}
      narrowLabels={narrowLabels}
      view={view}
      inset={INSET}
      hovered={hovered}
      onHover={setHovered}
      onPick={openDeviceDetail}
      card={card}
      flat={null}
    />
  )
}
