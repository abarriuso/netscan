import { useState, type ReactNode } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import IntegrationFormDialog from '@/components/IntegrationFormDialog'
import PageTitle from '@/components/PageTitle'
import Section from '@/components/Section'
import { Figure, Meter, type FigureProps } from '@/components/metrics'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { usePoll } from '@/hooks/useNetscan'
import { useI18n } from '@/i18n/context'
import { api } from '@/lib/api'
import { DASH, fmtBytes, fmtDuration, fmtMs, fmtNum, fmtPct } from '@/lib/format'
import { SERVICE_NAME } from '@/lib/integrations'
import PanelError from '@/sections/PanelError'
import type { AdGuardSummary, CustomBookmark, IntegrationSetting, PiholeSummary, ProxmoxSummary, TrueNASSummary } from '@/types'

const POLL_MS = 30_000

/** The other services of the house, seen from here. */
export default function Integrations() {
  const { t } = useI18n()
  /** What the form is editing: an integration, a new one (null), or nothing. */
  const [editing, setEditing] = useState<IntegrationSetting | null | undefined>(undefined)
  // Goes up when an integration is added, changed or deleted: ask for everything again.
  const [version, setVersion] = useState(0)
  const changed = () => setVersion((v) => v + 1)

  return (
    <>
      <PageTitle title={t('tabIntegrations')} hint={t('integrationsHint')}>
        <Button look="primary" onClick={() => setEditing(null)}>
          <Plus /> {t('add')}
        </Button>
      </PageTitle>
      <Service name={SERVICE_NAME.proxmox} getter={api.proxmox} version={version}>
        {(s) => <Proxmox summary={s} />}
      </Service>
      <Service name={SERVICE_NAME.truenas} getter={api.truenas} version={version}>
        {(s) => <TrueNAS summary={s} />}
      </Service>
      <Service name={SERVICE_NAME.adguard} getter={api.adguard} version={version}>
        {(s) => <AdGuard summary={s} />}
      </Service>
      <Service name={SERVICE_NAME.pihole} getter={api.pihole} version={version}>
        {(s) => <Pihole summary={s} />}
      </Service>
      <Links version={version} />
      <Configured version={version} onEdit={setEditing} onChanged={changed} />
      <IntegrationFormDialog key={editing?.id ?? 'new'} open={editing !== undefined} editing={editing} onClose={() => setEditing(undefined)} onSaved={changed} />
    </>
  )
}

/** Every instance of one service, or why it has nothing to show. */
function Service<T extends { name: string; host: string; version?: string; error?: string }>({
  name,
  getter,
  version,
  children,
}: {
  name: string
  getter: () => Promise<T[]>
  version: number
  children: (summary: T) => ReactNode
}) {
  const { t } = useI18n()
  const { data, error, refresh } = usePoll(getter, POLL_MS, version)
  return (
    <Section title={name} hint={data?.map((s) => [s.name, s.host, s.version && `v${s.version.replace(/^v/, '')}`].filter(Boolean).join(' · ')).join('\n')}>
      <PanelError error={error} onRetry={refresh} />
      {!data && !error && <Skeleton className="h-24" />}
      {data?.length === 0 && <p className="text-sm text-muted-foreground">{t('noInstances')}</p>}
      <div className="space-y-14">
        {data?.map((s) => (
          <div key={`${s.name}@${s.host}`}>
            {s.error ? (
              <p className="text-sm text-destructive">
                {s.name}: {s.error}
              </p>
            ) : (
              children(s)
            )}
          </div>
        ))}
      </div>
    </Section>
  )
}

function Figures({ items }: { items: readonly FigureProps[] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-8 gap-y-8 sm:grid-cols-3 lg:grid-cols-5">
      {items.map((f) => (
        <Figure key={f.label} {...f} />
      ))}
    </dl>
  )
}

function Proxmox({ summary: s }: { summary: ProxmoxSummary }) {
  const { t } = useI18n()
  return (
    <>
      <div className="grid gap-x-12 gap-y-8 lg:grid-cols-[14rem_minmax(0,1fr)]">
        <dl>
          <Figure label={t('guestsRunning')} value={`${s.guests_running ?? 0} / ${s.guests_total ?? 0}`} />
        </dl>
        <div className="grid gap-x-12 gap-y-6 sm:grid-cols-2">
          {s.nodes?.map((n) => (
            <div key={n.node} className="space-y-4">
              <Meter percent={(n.cpu ?? 0) * 100} label={`${n.node} · CPU`} value={`${fmtPct((n.cpu ?? 0) * 100, 0)} · ${t('nCores', n.maxcpu ?? 0)}`} />
              {!!n.maxmem && <Meter percent={((n.mem ?? 0) / n.maxmem) * 100} label={`${n.node} · ${t('memory')}`} value={`${fmtBytes(n.mem)} / ${fmtBytes(n.maxmem)}`} />}
            </div>
          ))}
        </div>
      </div>
      <ul className="mt-10 grid gap-x-12 text-[0.8125rem] sm:grid-cols-2 2xl:grid-cols-3">
        {s.guests?.map((g) => {
          const running = g.status === 'running'
          return (
            <li key={g.vmid} className={`flex items-baseline justify-between gap-4 border-t border-white/[0.06] py-2.5 ${running ? '' : 'text-muted-foreground'}`}>
              <span className="flex items-baseline gap-3">
                <i className={`h-1.5 w-1.5 -translate-y-px rounded-full ${running ? 'bg-primary' : 'bg-white/25'}`} />
                {g.name ?? `${g.type}-${g.vmid}`}
              </span>
              <span className="text-right text-xs tabular-nums text-muted-foreground">{running ? `${t('nCores', g.maxcpu ?? 0)} · ${fmtBytes(g.maxmem)}` : t('guestStopped')}</span>
            </li>
          )
        })}
      </ul>
    </>
  )
}

function TrueNAS({ summary: s }: { summary: TrueNASSummary }) {
  const { t } = useI18n()
  const healthy = s.pools_healthy === s.pools_total
  return (
    <>
      <Figures
        items={[
          { label: t('poolsHealthy'), value: `${s.pools_healthy ?? 0} / ${s.pools_total ?? 0}`, tone: healthy ? undefined : 'text-destructive' },
          { label: t('systemAlerts'), value: fmtNum(s.alerts?.length ?? 0), tone: s.alerts?.length ? 'text-warn' : undefined },
          { label: t('upFor'), value: fmtDuration(s.uptime_seconds) },
          { label: t('sysCores'), value: fmtNum(s.cores) },
        ]}
      />
      <div className="mt-10 grid gap-x-12 gap-y-6 sm:grid-cols-2">
        {s.pools?.map((p) => (
          <div key={p.name}>
            <Meter percent={p.size ? ((p.allocated ?? 0) / p.size) * 100 : 0} label={p.name} value={p.size ? `${fmtBytes(p.allocated)} / ${fmtBytes(p.size)}` : DASH} />
            <p className={`mt-2 text-xs ${p.status === 'ONLINE' ? 'text-muted-foreground' : 'text-destructive'}`}>{p.status}</p>
          </div>
        ))}
      </div>
    </>
  )
}

function AdGuard({ summary: s }: { summary: AdGuardSummary }) {
  const { t } = useI18n()
  const blocked = s.num_dns_queries ? ((s.num_blocked_filtering ?? 0) / s.num_dns_queries) * 100 : 0
  // AdGuard measures in seconds; older backends pass that on as it is.
  const ms = s.avg_processing_time_ms ?? (s.avg_processing_time == null ? null : s.avg_processing_time * 1000)
  return (
    <>
      <Figures
        items={[
          { label: t('queriesToday'), value: fmtNum(s.num_dns_queries) },
          { label: t('blocked'), value: fmtNum(s.num_blocked_filtering) },
          { label: t('blockRate'), value: fmtPct(blocked) },
          { label: t('avgTime'), value: fmtMs(ms) },
          { label: t('clients'), value: fmtNum(s.clients?.length ?? 0) },
        ]}
      />
      <Blocked percent={blocked} />
    </>
  )
}

function Pihole({ summary: s }: { summary: PiholeSummary }) {
  const { t } = useI18n()
  return (
    <>
      <Figures
        items={[
          { label: t('queriesToday'), value: fmtNum(s.num_dns_queries) },
          { label: t('blocked'), value: fmtNum(s.num_blocked_filtering) },
          { label: t('blockRate'), value: fmtPct(s.percent_blocked) },
          { label: t('domainsListed'), value: fmtNum(s.domains_being_blocked) },
          { label: t('clientsActive'), value: s.total_clients == null ? fmtNum(s.unique_clients) : `${fmtNum(s.unique_clients)} / ${fmtNum(s.total_clients)}` },
        ]}
      />
      <Blocked percent={s.percent_blocked ?? 0} />
    </>
  )
}

/** The queries of the day as one line: the part that was blocked, and the rest. */
function Blocked({ percent }: { percent: number }) {
  return (
    <div className="mt-10 flex h-1.5 gap-0.5" aria-hidden>
      <span className="bg-primary" style={{ width: `${percent}%` }} />
      <span className="flex-1 bg-white/10" />
    </div>
  )
}

function Links({ version }: { version: number }) {
  const { t } = useI18n()
  const { data, error, refresh } = usePoll(api.customBookmarks, POLL_MS, version)
  if (!data?.length && !error) return null
  return (
    <Section title={t('linksTitle')} hint={t('linksHint')}>
      <PanelError error={error} onRetry={refresh} />
      <ul className="grid gap-x-12 sm:grid-cols-2 2xl:grid-cols-3">
        {data?.map((b) => (
          <li key={b.id} className="border-t border-white/[0.06]">
            <Bookmark link={b} />
          </li>
        ))}
      </ul>
    </Section>
  )
}

function Bookmark({ link: b }: { link: CustomBookmark }) {
  const { t } = useI18n()
  const up = b.status === 'up'
  return (
    <a href={b.url} target="_blank" rel="noreferrer" title={[b.url, b.error].filter(Boolean).join('\n')} className="group flex items-center gap-4 py-4">
      {b.logo_url ? (
        <img src={b.logo_url} alt="" className="h-9 w-9 shrink-0 rounded-md object-contain" />
      ) : (
        <span className="grid h-9 w-9 shrink-0 place-items-center text-lg font-light text-muted-foreground">{b.name.slice(0, 2)}</span>
      )}
      <span className="min-w-0 grow">
        <span className="block font-medium group-hover:text-primary">{b.name}</span>
        <span className="block break-all text-xs text-muted-foreground">{b.url.replace(/^https?:\/\//, '')}</span>
      </span>
      <span className={`text-right text-xs tabular-nums ${up ? 'text-muted-foreground' : 'text-destructive'}`}>
        {up ? fmtMs(b.ms) : t('bookmarkDown')}
        {b.http_status != null && <span className="block">HTTP {b.http_status}</span>}
      </span>
    </a>
  )
}

/** What is set up, from here or in netscan.yaml, and where to change it. */
function Configured({ version, onEdit, onChanged }: { version: number; onEdit: (item: IntegrationSetting) => void; onChanged: () => void }) {
  const { t } = useI18n()
  const { data, error, refresh } = usePoll(api.listIntegrationSettings, POLL_MS, version)

  const remove = async (item: IntegrationSetting) => {
    if (item.id === undefined || !window.confirm(t('confirmDelete', item.name))) return
    try {
      await api.deleteIntegration(item.id)
      onChanged()
    } catch (e) {
      toast.error(t('deleteFailed'), { description: (e as Error).message })
    }
  }

  /** The kind of service, unless its name already says it. */
  const kindOf = ({ kind, name }: IntegrationSetting) => {
    const label = kind === 'custom' ? t('kindCustom') : SERVICE_NAME[kind]
    return label === name ? '' : label
  }

  return (
    <Section title={t('configuredTitle')} hint={t('configuredHint')}>
      <PanelError error={error} onRetry={refresh} />
      {data?.length === 0 && <p className="text-sm text-muted-foreground">{t('noIntegrations')}</p>}
      <ul className="grid gap-x-12 text-[0.8125rem] lg:grid-cols-2">
        {data?.map((item, i) => (
          <li key={item.id ?? `config-${i}`} className={`flex min-h-12 items-center gap-4 border-t border-white/[0.06] ${item.enabled ? '' : 'text-muted-foreground'}`}>
            <i className={`h-1.5 w-1.5 shrink-0 rounded-full ${item.enabled ? 'bg-primary' : 'bg-white/25'}`} />
            <span className="font-medium">{item.name}</span>
            <span className="grow text-xs text-muted-foreground">{kindOf(item)}</span>
            {item.editable ? (
              <span className="flex">
                <button onClick={() => onEdit(item)} title={t('edit')} aria-label={`${t('edit')}: ${item.name}`} className="icon-button">
                  <Pencil />
                </button>
                <button onClick={() => remove(item)} title={t('remove')} aria-label={`${t('remove')}: ${item.name}`} className="icon-button hover:!text-destructive">
                  <Trash2 />
                </button>
              </span>
            ) : (
              <span className="text-xs text-muted-foreground">{t('definedInConfig')}</span>
            )}
          </li>
        ))}
      </ul>
    </Section>
  )
}
