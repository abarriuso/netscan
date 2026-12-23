import { useDeferredValue, useMemo, useState, type ReactNode } from 'react'
import { Check, Download, Gauge, Power, ShieldCheck, ShieldQuestion } from 'lucide-react'
import { toast } from 'sonner'
import PageTitle from '@/components/PageTitle'
import { RoleIcon } from '@/components/RoleIcon'
import SortButton from '@/components/SortButton'
import { Quality } from '@/components/metrics'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useDeviceActions } from '@/hooks/useDeviceActions'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { useCopyToClipboard, usePoll } from '@/hooks/useNetscan'
import { useI18n } from '@/i18n/context'
import { api, downloadExport } from '@/lib/api'
import { openDeviceDetail } from '@/lib/deviceDetail'
import { deviceName, ipToNumber, isRiskyPort, openPorts } from '@/lib/devices'
import { DASH, fmtAgo, fmtMbps, fmtMs, fmtNum, fmtPct } from '@/lib/format'
import { LEVEL_TEXT } from '@/lib/risk'
import PanelError from '@/sections/PanelError'
import type { DeviceRecord, MapNode } from '@/types'
import type { PageProps } from './Home'

/** A device, with what the map worked out about it (role and risk). */
type Row = DeviceRecord & { node?: MapNode }

const COLUMNS = {
  name: { first: 'asc', value: (d) => deviceName(d).toLowerCase() },
  ip: { first: 'asc', value: (d) => ipToNumber(d.ip) },
  role: { first: 'asc', value: (d) => d.node?.role ?? null },
  latency: { first: 'desc', value: (d) => d.last_latency_ms },
  jitter: { first: 'desc', value: (d) => d.jitter_ms },
  loss: { first: 'desc', value: (d) => d.packet_loss_pct },
  quality: { first: 'asc', value: (d) => d.quality },
  risk: { first: 'desc', value: (d) => d.node?.risk_score ?? null },
} satisfies Record<string, { first: 'asc' | 'desc'; value: (d: Row) => string | number | null }>
type Column = keyof typeof COLUMNS

/** What was never measured goes last, whichever way the rest is sorted. */
function sorted(rows: Row[], column: Column, order: 'asc' | 'desc'): Row[] {
  const { value } = COLUMNS[column]
  const way = order === 'asc' ? 1 : -1
  return [...rows].sort((a, b) => {
    const [x, y] = [value(a), value(b)]
    if (x === null || y === null) return Number(x === null) - Number(y === null)
    return way * (typeof x === 'string' ? x.localeCompare(String(y)) : x - Number(y))
  })
}

/** The inventory: every device ever seen, how it answers and what it exposes. */
export default function Devices({ refreshKey }: PageProps) {
  const { t } = useI18n()
  const { data: devices, error, refresh } = usePoll(api.devices, 15_000, refreshKey)
  const { data: map } = usePoll(api.map, 30_000, refreshKey)
  const [filter, setFilter] = useState('')
  const query = useDeferredValue(filter.trim().toLowerCase())
  const [sort, setSort] = useState<{ column: Column; order: 'asc' | 'desc' }>({ column: 'name', order: 'asc' })
  const wide = useMediaQuery('(min-width: 1024px)')

  const rows = useMemo(() => {
    const nodes = new Map(map?.nodes.map((n) => [n.mac, n]))
    const matches = (d: Row) =>
      [d.ip, d.mac, d.hostname, d.vendor, d.mdns_name, d.os_guess, d.notes, d.node && t('roleName', d.node.role)].join(' ').toLowerCase().includes(query)
    return sorted((devices ?? []).map((d) => ({ ...d, node: nodes.get(d.mac) })).filter(matches), sort.column, sort.order)
  }, [devices, map, query, sort, t])

  const sortBy = (column: Column) =>
    setSort((s) => ({ column, order: s.column !== column ? COLUMNS[column].first : s.order === 'asc' ? 'desc' : 'asc' }))
  const exportAs = (format: 'csv' | 'json') => downloadExport(format).catch((e: Error) => toast.error(t('exportFailed'), { description: e.message }))

  return (
    <>
      <PageTitle title={t('tabDevices')} hint={t('devicesHint')}>
        <Input type="search" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={t('filterPlaceholder')} aria-label={t('filterAria')} className="w-56" />
        <span className="text-[0.8125rem] tabular-nums text-muted-foreground">{devices && t('discovered', rows.length)}</span>
        {(['csv', 'json'] as const).map((format) => (
          <Button key={format} onClick={() => exportAs(format)} title={t('exportTitle')}>
            <Download /> {format.toUpperCase()}
          </Button>
        ))}
      </PageTitle>
      <div className="-mt-6">
        <PanelError error={error} onRetry={refresh} />
        {!devices && !error && <Skeleton className="h-96" />}
        {devices && rows.length === 0 && <p className="py-10 text-sm text-muted-foreground">{t(devices.length ? 'emptyFiltered' : 'noDevices')}</p>}
        {rows.length > 0 && (wide ? <Inventory rows={rows} sort={sort} onSort={sortBy} onChanged={refresh} /> : <Cards rows={rows} onChanged={refresh} />)}
      </div>
    </>
  )
}

function Inventory({ rows, sort, onSort, onChanged }: { rows: Row[]; sort: { column: Column; order: 'asc' | 'desc' }; onSort: (c: Column) => void; onChanged: () => void }) {
  const { t } = useI18n()
  const head = (column: Column, label: string, className = 'text-left') => {
    const order = sort.column === column ? sort.order : null
    return (
      <th aria-sort={order ? `${order}ending` : 'none'} className={className}>
        <SortButton order={order} onClick={() => onSort(column)}>
          {label}
        </SortButton>
      </th>
    )
  }
  return (
    <table className="w-full text-[0.8125rem]">
      <thead className="sticky top-[var(--bar)] z-10 bg-background text-xs text-muted-foreground">
        <tr className="[&>th]:whitespace-nowrap [&>th]:py-3 [&>th]:pr-5 [&>th]:font-normal">
          {head('name', t('device'))}
          {head('ip', 'IP / MAC')}
          {head('role', t('role'))}
          {head('latency', t('latency'), 'text-right')}
          {head('jitter', t('jitter'), 'text-right')}
          {head('loss', t('loss'), 'text-right')}
          {head('quality', t('quality'))}
          {head('risk', t('risk'), 'text-right')}
          <th className="text-left">{t('openPorts')}</th>
          <th>
            <span className="sr-only">{t('actions')}</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((d) => (
          <tr key={d.mac} className={`border-t border-white/[0.06] align-top hover:bg-white/[0.02] [&>td]:py-3 [&>td]:pr-5 ${d.online ? '' : 'text-muted-foreground'}`}>
            <td className="min-w-[11rem]">
              <Name device={d} />
            </td>
            <td className="whitespace-nowrap tabular-nums">
              <Copyable value={d.ip} label="IP" />
              <br />
              <Copyable value={d.mac} label="MAC" className="text-xs text-muted-foreground" />
            </td>
            <td title={d.node?.role_reasons.join(' · ')}>
              {d.node ? (
                <span className="flex items-center gap-2 whitespace-nowrap">
                  <RoleIcon role={d.node.role} />
                  {t('roleName', d.node.role)}
                </span>
              ) : (
                d.os_guess || DASH
              )}
            </td>
            <td className="whitespace-nowrap text-right tabular-nums" title={latencyDetail(d, t)}>
              {fmtMs(d.last_latency_ms)}
            </td>
            <td className="whitespace-nowrap text-right tabular-nums text-muted-foreground">{fmtMs(d.jitter_ms)}</td>
            <td className={`whitespace-nowrap text-right tabular-nums ${lossTone(d.packet_loss_pct)}`}>{fmtPct(d.packet_loss_pct)}</td>
            <td>
              <Quality score={d.quality} />
            </td>
            <td className="text-right tabular-nums">
              <Risk node={d.node} />
            </td>
            <td className="w-[22%]">
              <Ports device={d} />
            </td>
            <td className="!py-1.5 !pr-0">
              <Actions device={d} onChanged={onChanged} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** The same rows for narrow screens: everything the table says, stacked. */
function Cards({ rows, onChanged }: { rows: Row[]; onChanged: () => void }) {
  const { t } = useI18n()
  return (
    <ul className="grid gap-x-12 md:grid-cols-2">
      {rows.map((d) => {
        const metrics: [string, ReactNode][] = [
          [t('latency'), fmtMs(d.last_latency_ms)],
          [t('jitter'), fmtMs(d.jitter_ms)],
          [t('loss'), <span className={lossTone(d.packet_loss_pct)}>{fmtPct(d.packet_loss_pct)}</span>],
          [t('quality'), fmtNum(d.quality)],
          [t('risk'), <Risk node={d.node} />],
        ]
        return (
          <li key={d.mac} className={`border-t border-white/[0.06] py-5 text-[0.8125rem] ${d.online ? '' : 'text-muted-foreground'}`}>
            <div className="flex items-start justify-between gap-3">
              <Name device={d} />
              <Actions device={d} onChanged={onChanged} />
            </div>
            <p className="mt-2 flex flex-wrap gap-x-4 text-xs tabular-nums">
              <Copyable value={d.ip} label="IP" />
              <Copyable value={d.mac} label="MAC" className="text-muted-foreground" />
              <span className="flex items-center gap-1.5">
                {d.node && <RoleIcon role={d.node.role} />}
                {d.node ? t('roleName', d.node.role) : d.os_guess}
              </span>
            </p>
            <dl className="mb-3 mt-4 flex justify-between gap-3 tabular-nums">
              {metrics.map(([label, value]) => (
                <div key={label}>
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="mt-0.5">{value}</dd>
                </div>
              ))}
            </dl>
            <Ports device={d} />
          </li>
        )
      })}
    </ul>
  )
}

const lossTone = (pct: number | null) => (!pct ? 'text-muted-foreground' : pct > 20 ? 'text-destructive' : 'text-warn')

const latencyDetail = (d: DeviceRecord, t: ReturnType<typeof useI18n>['t']) =>
  [`${t('tcpHandshake')}: ${fmtMs(d.tcp_connect_avg_ms)}`, d.throughput_mbps != null && `${t('throughput')}: ${fmtMbps(d.throughput_mbps)}`].filter(Boolean).join('\n')

function Name({ device: d }: { device: Row }) {
  const { t } = useI18n()
  return (
    <button onClick={() => openDeviceDetail(d.mac)} title={t('viewProfile')} className="group flex items-baseline gap-3 text-left">
      <i className={`h-1.5 w-1.5 shrink-0 -translate-y-px rounded-full ${d.online ? 'bg-primary' : 'bg-white/30'}`} />
      <span>
        <span className="block font-medium group-hover:text-primary">{deviceName(d)}</span>
        <span className="block text-xs text-muted-foreground">
          {[d.vendor || (d.node?.randomized_mac ? t('randomMac') : DASH), !d.online && t('lastSeenAgo', fmtAgo(d.last_seen))].filter(Boolean).join(' · ')}
        </span>
      </span>
    </button>
  )
}

function Risk({ node }: { node?: MapNode }) {
  const { t } = useI18n()
  if (!node) return DASH
  return (
    <span title={t('riskLevel', node.risk_level)} className={node.risk_score ? LEVEL_TEXT[node.risk_level] : 'text-muted-foreground'}>
      {node.risk_score}
    </span>
  )
}

function Ports({ device }: { device: DeviceRecord }) {
  const ports = openPorts(device)
  if (!ports.length) return <span className="text-muted-foreground">{DASH}</span>
  return (
    <span className="flex flex-wrap gap-x-3 gap-y-0.5 tabular-nums">
      {ports.map((p) => (
        <span key={p.port} title={[p.service, p.version].filter(Boolean).join(' · ')} className={isRiskyPort(p.port) ? 'text-warn' : undefined}>
          {p.port}
        </span>
      ))}
    </span>
  )
}

/** A value that copies itself when clicked. */
function Copyable({ value, label, className = '' }: { value: string; label: string; className?: string }) {
  const { t } = useI18n()
  const { copied, copy } = useCopyToClipboard()
  const onClick = async () => {
    if (await copy(value)) toast.success(t('copied', label), { description: value })
    else toast.error(t('copyFailed'))
  }
  return (
    <button onClick={onClick} title={t('copyTitle', label)} aria-label={t('copyAria', label, value)} className={`-my-1 py-1 text-left ${className}`}>
      <span className="copyable">{value}</span>
      {copied !== null && <Check className="ml-1 inline h-3 w-3 text-primary" />}
    </button>
  )
}

function Actions({ device: d, onChanged }: { device: DeviceRecord; onChanged: () => void }) {
  const { t } = useI18n()
  const { wake, setTrusted, speedtest } = useDeviceActions()
  const [testing, setTesting] = useState(false)
  const name = deviceName(d)

  const trust = async () => {
    if (await setTrusted(d.mac, name, !d.trusted)) onChanged()
  }
  const measure = async () => {
    setTesting(true)
    if (await speedtest(d.mac, name)) onChanged()
    setTesting(false)
  }
  return (
    <span className="flex shrink-0 justify-end">
      {!d.online && (
        <button onClick={() => wake(d.mac, name)} title="Wake-on-LAN" aria-label={t('wakeAria', name)} className="icon-button text-primary">
          <Power />
        </button>
      )}
      <button onClick={measure} disabled={testing} title={t('speedtestTitle')} aria-label={t('speedtestAria', name)} className="icon-button">
        <Gauge className={testing ? 'animate-spin' : undefined} />
      </button>
      <button onClick={trust} title={t(d.trusted ? 'verified' : 'markTrusted')} aria-label={t(d.trusted ? 'untrustAria' : 'trustAria', name)} className={`icon-button ${d.trusted ? '' : '!text-warn'}`}>
        {d.trusted ? <ShieldCheck /> : <ShieldQuestion />}
      </button>
    </span>
  )
}
