import Section from '@/components/Section'
import { Meter } from '@/components/metrics'
import { usePoll } from '@/hooks/useNetscan'
import { useI18n } from '@/i18n/context'
import { api } from '@/lib/api'
import { openDeviceDetail } from '@/lib/deviceDetail'
import { fmtDateTime, fmtNum, fmtPct } from '@/lib/format'
import type { IpState } from '@/types'
import PanelError from './PanelError'

const CELL: Record<IpState, string> = {
  network: 'text-muted-foreground',
  broadcast: 'text-muted-foreground',
  gateway: 'bg-foreground text-background',
  self: 'bg-foreground/70 text-background',
  online: 'bg-primary text-primary-foreground',
  offline: 'bg-white/20 text-foreground',
  free: 'text-muted-foreground',
}
const LEGEND: readonly IpState[] = ['gateway', 'self', 'online', 'offline', 'free']

const subnet = () => api.ipMap()

/** Every address of the subnet: which are taken, by whom, and which one to give the next device. */
export default function IpMap() {
  const { t } = useI18n()
  const { data, error, refresh } = usePoll(subnet, 30_000)
  return (
    <Section
      title={t('ipmapTitle')}
      hint={t('ipmapHint')}
      aside={
        data && (
          <>
            <Meter percent={data.utilization_pct} label={data.network} value={fmtPct(data.utilization_pct)} />
            <p className="text-xs text-muted-foreground">{t('ipmapUsed', fmtNum(data.used), fmtNum(data.usable))}</p>
            <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-muted-foreground xl:flex-col">
              {LEGEND.map((s) => (
                <li key={s} className="flex items-center gap-2.5">
                  <i className={`h-3 w-3 ${s === 'free' ? 'ring-1 ring-inset ring-white/20' : CELL[s]}`} />
                  {t('ipState', s)}
                  <span className="tabular-nums text-foreground">{data.counts[s] ?? 0}</span>
                </li>
              ))}
            </ul>
          </>
        )
      }
    >
      <PanelError error={error} onRetry={refresh} />
      <div className="grid grid-cols-10 gap-px sm:grid-cols-16 lg:grid-cols-32">
        {data?.cells.map((c) => {
          const title = [c.ip, t('ipState', c.state), c.name, c.mac, c.last_seen && t('ipmapLastSeen', fmtDateTime(c.last_seen))].filter(Boolean).join(' · ')
          const look = `grid aspect-square place-items-center text-[0.6875rem] tabular-nums ${CELL[c.state]}`
          const last = c.ip.slice(c.ip.lastIndexOf('.') + 1)
          return c.mac ? (
            <button key={c.ip} title={title} aria-label={title} onClick={() => openDeviceDetail(c.mac)} className={`${look} font-medium transition-[filter] hover:brightness-125`}>
              {last}
            </button>
          ) : (
            <span key={c.ip} title={title} className={look}>
              {last}
            </span>
          )
        })}
      </div>
    </Section>
  )
}
