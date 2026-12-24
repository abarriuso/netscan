import { useState } from 'react'
import { ArrowDown, ArrowLeftRight, ArrowUp, Check, DoorOpen, Plus, ShieldAlert, TriangleAlert, type LucideIcon } from 'lucide-react'
import { toast } from 'sonner'
import Section from '@/components/Section'
import Segmented from '@/components/Segmented'
import { Button } from '@/components/ui/button'
import { usePoll } from '@/hooks/useNetscan'
import { useI18n } from '@/i18n/context'
import { api } from '@/lib/api'
import { openDeviceDetail } from '@/lib/deviceDetail'
import { fmtAgo, fmtDateTime } from '@/lib/format'
import type { AlertRecord } from '@/types'
import PanelError from './PanelError'

const LOOK: Record<AlertRecord['kind'], { Icon: LucideIcon; tone: string }> = {
  new_device: { Icon: Plus, tone: 'text-foreground' },
  mac_changed: { Icon: ArrowLeftRight, tone: 'text-warn' },
  device_down: { Icon: ArrowDown, tone: 'text-destructive' },
  device_back: { Icon: ArrowUp, tone: 'text-foreground' },
  ports_changed: { Icon: DoorOpen, tone: 'text-warn' },
  ip_conflict: { Icon: TriangleAlert, tone: 'text-destructive' },
  gateway_mac_changed: { Icon: ShieldAlert, tone: 'text-destructive' },
}

const SHOWN = 50
const all = () => api.alerts(false)
const unreadOnly = () => api.alerts(true)

/** What has changed in the network, the newest first. */
export default function AlertsFeed({ refreshKey }: { refreshKey: number }) {
  const [filter, setFilter] = useState<'all' | 'unread'>('all')
  // Each filter is another list on the server, so another feed.
  return <Feed key={filter} filter={filter} onFilter={setFilter} refreshKey={refreshKey} />
}

function Feed({ filter, onFilter, refreshKey }: { filter: 'all' | 'unread'; onFilter: (f: 'all' | 'unread') => void; refreshKey: number }) {
  const { t } = useI18n()
  const { data, error, refresh } = usePoll(filter === 'all' ? all : unreadOnly, 15_000, refreshKey)
  const alerts = data ?? []

  const acknowledge = async (request: () => Promise<unknown>) => {
    try {
      await request()
      refresh()
    } catch (e) {
      toast.error(t('ackFailed'), { description: (e as Error).message })
    }
  }

  return (
    <Section
      title={t('alertsTitle')}
      hint={t('alertsHint')}
      actions={
        <div className="flex flex-wrap items-center gap-x-8 gap-y-3 xl:flex-col xl:items-start">
          <Segmented
            label={t('alertsTitle')}
            value={filter}
            onChange={onFilter}
            options={[
              { value: 'all', label: t('alertsAll') },
              { value: 'unread', label: t('alertsUnread') },
            ]}
          />
          {alerts.some((a) => !a.acknowledged) && (
            <Button onClick={() => acknowledge(async () => toast.success(t('ackAllDone', (await api.ackAllAlerts()).acknowledged)))}>
              <Check /> {t('ackAll')}
            </Button>
          )}
        </div>
      }
      aside={alerts.length > 0 && <p className="text-xs text-muted-foreground">{t('alertsShown', Math.min(alerts.length, SHOWN), alerts.length)}</p>}
    >
      <PanelError error={error} onRetry={refresh} />
      {data && alerts.length === 0 && <p className="text-sm text-muted-foreground">{t('allQuietHere')}</p>}
      <ul className="max-h-[36rem] overflow-y-auto">
        {alerts.slice(0, SHOWN).map((a) => {
          const { Icon, tone } = LOOK[a.kind] ?? LOOK.new_device
          return (
            <li key={a.id} className="grid grid-cols-[1.25rem_minmax(0,1fr)_auto_2rem] items-center gap-x-4 border-t border-white/[0.06] py-3 text-[0.8125rem] first:border-t-0">
              <Icon className={`h-4 w-4 ${a.acknowledged ? 'text-muted-foreground' : tone}`} aria-hidden />
              <button onClick={() => a.device_mac && openDeviceDetail(a.device_mac)} className={`group text-left ${a.acknowledged ? 'text-muted-foreground' : ''}`}>
                <span className="flex items-center gap-2 font-medium group-hover:text-primary">
                  {t('alertKind', a.kind)}
                  {!a.acknowledged && <i className="h-1.5 w-1.5 rounded-full bg-warn" title={t('unread')} />}
                </span>
                <span className="block break-words text-xs tabular-nums text-muted-foreground">{t('backendText', a.detail)}</span>
              </button>
              <time dateTime={a.created_at} className="text-right text-xs tabular-nums text-muted-foreground">
                {t('ago', fmtAgo(a.created_at))}
                <span className="block">{fmtDateTime(a.created_at)}</span>
              </time>
              {!a.acknowledged && (
                <button onClick={() => acknowledge(() => api.ackAlert(a.id))} title={t('markRead')} aria-label={t('markRead')} className="icon-button">
                  <Check />
                </button>
              )}
            </li>
          )
        })}
      </ul>
    </Section>
  )
}
