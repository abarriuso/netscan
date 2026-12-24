import { useMemo, useRef, useState } from 'react'
import { Maximize, Minus, Plus } from 'lucide-react'
import Empty from '@/components/Empty'
import Legend from '@/components/Legend'
import { RoleIcon } from '@/components/RoleIcon'
import type { SceneControls } from '@/components/Scene3D'
import Segmented from '@/components/Segmented'
import Stage from '@/components/Stage'
import { usePoll } from '@/hooks/useNetscan'
import { useI18n } from '@/i18n/context'
import { api } from '@/lib/api'
import { fmtNum } from '@/lib/format'
import { AMBER, CYAN, RED, SLATE } from '@/lib/palette'
import IpMap from '@/sections/IpMap'
import NetworkMap, { type Naming } from '@/sections/NetworkMap'
import type { DeviceRole } from '@/types'
import type { PageProps } from './Home'

const NAMINGS = { name: 'mapLabelName', ip: 'mapLabelIp', none: 'mapLabelNone' } as const

/** Where everything is: the network seen from its gateway, and the subnet address by address. */
export default function NetworkMapPage({ refreshKey }: PageProps) {
  const { t } = useI18n()
  const { data, error, refresh } = usePoll(api.map, 10_000, refreshKey)
  const [picked, setPicked] = useState<DeviceRole | null>(null)
  const [naming, setNaming] = useState<Naming>('name')
  const scene = useRef<SceneControls>(null)

  const roles = useMemo(() => (Object.entries(data?.roles ?? {}) as [DeviceRole, number][]).sort((a, b) => b[1] - a[1]), [data])
  // A role that is no longer in the network cannot stay picked.
  const role = roles.some(([r]) => r === picked) ? picked : null

  return (
    <>
      <Stage
        title={t('tabMap')}
        error={error}
        onRetry={refresh}
        lead={data ? { label: t('mapLead', data.network), value: fmtNum(data.nodes.length), sub: t('mapLeadSub', data.gateway_ip ?? '—') } : undefined}
        beside={
          <div role="group" aria-label={t('mapRoles')} className="flex max-w-[56rem] flex-wrap gap-x-7 gap-y-3 xl:justify-end">
            {roles.map(([r, n]) => (
              <button
                key={r}
                aria-pressed={role === r}
                onClick={() => setPicked(role === r ? null : r)}
                className={`word flex items-center gap-2 py-1.5 text-[0.9375rem] ${role === null ? '!text-foreground' : ''}`}
              >
                <RoleIcon role={r} className="h-4 w-4 text-muted-foreground" />
                {t('roleName', r)}
                <span className="tabular-nums text-muted-foreground">{n}</span>
              </button>
            ))}
          </div>
        }
        hint={t('mapHint')}
        controls={
          <>
            <Legend
              items={[
                { color: CYAN, label: t('online') },
                { color: SLATE, label: t('offline') },
                { color: AMBER, label: t('unverified'), dot: true },
                { color: RED, label: t('mapRiskRing') },
              ]}
            />
            <Segmented label={t('mapLabels')} value={naming} onChange={setNaming} options={(Object.keys(NAMINGS) as Naming[]).map((n) => ({ value: n, label: t(NAMINGS[n]) }))} />
            <span className="hidden gap-1 lg:flex">
              <button onClick={() => scene.current?.zoom(1.25)} title={t('zoomIn')} aria-label={t('zoomIn')} className="icon-button">
                <Plus />
              </button>
              <button onClick={() => scene.current?.zoom(0.8)} title={t('zoomOut')} aria-label={t('zoomOut')} className="icon-button">
                <Minus />
              </button>
              <button onClick={() => scene.current?.reset()} title={t('zoomReset')} aria-label={t('zoomReset')} className="icon-button">
                <Maximize />
              </button>
            </span>
          </>
        }
      >
        {data?.nodes.length ? <NetworkMap ref={scene} nodes={data.nodes} role={role} naming={naming} /> : <Empty>{data && t('noDevices')}</Empty>}
      </Stage>
      <IpMap />
    </>
  )
}
