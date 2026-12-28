import { useState, type ReactNode } from 'react'
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Gauge, Power, ShieldCheck, ShieldQuestion } from 'lucide-react'
import { toast } from 'sonner'
import Facts from '@/components/Facts'
import { FactorList, FindingList, RiskScore } from '@/components/Risk'
import { RoleIcon } from '@/components/RoleIcon'
import TrendChart from '@/components/TrendChart'
import UptimeBar from '@/components/UptimeBar'
import WebService from '@/components/WebService'
import { Figure } from '@/components/metrics'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Field } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useDeviceActions } from '@/hooks/useDeviceActions'
import { usePoll } from '@/hooks/useNetscan'
import { useI18n } from '@/i18n/context'
import { api } from '@/lib/api'
import { closeDeviceDetail, useDeviceDetailTarget } from '@/lib/deviceDetail'
import { deviceName, isRiskyPort } from '@/lib/devices'
import { availabilityTone, DASH, fmtAvailability, fmtDateTime, fmtDuration, fmtMbps, fmtMs, fmtNum, fmtPct, fmtTime, TONE_TEXT } from '@/lib/format'
import { CHART, CYAN, GREY, SLATE } from '@/lib/palette'
import type { DeviceProfile, MetricSamplePoint, TimelineEvent, UptimeDevice } from '@/types'

const TABS = ['overview', 'uptime', 'metrics', 'services', 'risk', 'timeline'] as const

/** Mounted once in Home; opens for whatever device openDeviceDetail(mac) names. */
export default function DeviceDetailHost() {
  const mac = useDeviceDetailTarget()
  return mac && <DeviceDetail key={mac} mac={mac} />
}

/** Everything known about one device. */
function DeviceDetail({ mac }: { mac: string }) {
  const { t } = useI18n()
  const { data: profile, error, refresh } = usePoll(() => api.deviceProfile(mac), 15_000)
  const { data: metrics } = usePoll(() => api.deviceMetrics(mac, 100), 30_000)
  const { data: uptime } = usePoll(() => api.deviceUptime(mac, 24, 96), 30_000)
  const { data: timeline } = usePoll(() => api.deviceTimeline(mac), 30_000)
  const d = profile?.device

  const content: Record<(typeof TABS)[number], ReactNode> = {
    overview: profile ? <Summary profile={profile} /> : <Skeleton className="h-64" />,
    uptime: uptime?.device ? <Uptime device={uptime.device} slotS={uptime.slot_s} /> : <Nothing />,
    metrics: <Metrics samples={metrics?.samples ?? []} />,
    services: profile && <Services profile={profile} />,
    risk: profile && <FactorList factors={profile.risk.factors} />,
    timeline: timeline?.events.length ? <Timeline events={timeline.events} /> : <Nothing />,
  }

  return (
    <Dialog open onOpenChange={(open) => !open && closeDeviceDetail()}>
      <DialogContent className="h-[52rem] max-w-5xl content-start">
        <DialogTitle className="flex items-center gap-4 text-[clamp(1.75rem,4vw,3rem)] font-extralight leading-none tracking-[-0.05em]">
          {profile && <RoleIcon role={profile.classification.role} className="h-7 w-7 shrink-0" />}
          <span className="min-w-0 break-words">{d ? deviceName(d) : mac}</span>
        </DialogTitle>
        <DialogDescription className="mt-3 tabular-nums">
          {d ? (
            <>
              <span className={d.online ? 'text-foreground' : 'text-destructive'}>{t(d.online ? 'online' : 'offline')}</span>
              {[profile.live?.method, d.ip, d.mac, d.vendor].filter(Boolean).map((x) => ` · ${x}`)}
              {' · '}
              {t('risk')} <RiskScore risk={profile.risk} />
            </>
          ) : (
            mac
          )}
        </DialogDescription>
        {error && <p className="mt-4 text-[0.8125rem] text-destructive">{error}</p>}
        <Actions profile={profile} onChanged={refresh} />

        <Tabs defaultValue="overview" className="mt-7">
          <TabsList data-testid="device-tabs" aria-label={t('ddSections')} className="grid grid-cols-[repeat(3,auto)] border-b border-white/10 sm:grid-cols-6">
            {TABS.map((tab) => (
              <TabsTrigger key={tab} value={tab} className="word -mb-px h-auto py-2.5 text-[0.8125rem]">
                {t(`dd_${tab}`)}
              </TabsTrigger>
            ))}
          </TabsList>
          {TABS.map((tab) => (
            <TabsContent key={tab} value={tab} className="pt-7 outline-none">
              {content[tab]}
            </TabsContent>
          ))}
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}

function Nothing() {
  const { t } = useI18n()
  return <p className="text-[0.8125rem] text-muted-foreground">{t('noHistory')}</p>
}

function Actions({ profile, onChanged }: { profile: DeviceProfile | null; onChanged: () => void }) {
  const { t } = useI18n()
  const { wake, setTrusted, speedtest } = useDeviceActions()
  const [testing, setTesting] = useState(false)
  const d = profile?.device
  const act = (action: (mac: string, name: string) => Promise<boolean>) => async () => {
    if (d && (await action(d.mac, deviceName(d)))) onChanged()
  }
  const measure = async () => {
    setTesting(true)
    await act(speedtest)()
    setTesting(false)
  }
  return (
    <div className="mt-6 flex flex-wrap gap-2">
      <Button disabled={!d} look={d && !d.online ? 'primary' : 'outline'} onClick={act(wake)}>
        <Power /> {t('wake')}
      </Button>
      <Button disabled={!d || testing} onClick={measure}>
        <Gauge className={testing ? 'animate-spin' : undefined} /> {t('speedtest')}
      </Button>
      <Button disabled={!d} onClick={act((mac, name) => setTrusted(mac, name, !d?.trusted))}>
        {d?.trusted ? <ShieldCheck /> : <ShieldQuestion className="text-warn" />} {t(d?.trusted ? 'removeTrust' : 'markTrusted')}
      </Button>
    </div>
  )
}

function Summary({ profile: { device: d, classification, mac_info, mdns_services } }: { profile: DeviceProfile }) {
  const { t } = useI18n()
  return (
    <div className="space-y-8">
      <dl className="grid grid-cols-2 gap-x-8 gap-y-7 sm:grid-cols-5">
        <Figure label={t('latency')} value={fmtMs(d.last_latency_ms)} sub={`TCP ${fmtMs(d.tcp_connect_avg_ms)}`} />
        <Figure label={t('jitter')} value={fmtMs(d.jitter_ms)} />
        <Figure label={t('loss')} value={fmtPct(d.packet_loss_pct)} tone={d.packet_loss_pct ? 'text-warn' : undefined} />
        <Figure label={t('quality')} value={fmtNum(d.quality)} sub={t('ofHundred')} />
        <Figure label={t('throughput')} value={fmtMbps(d.throughput_mbps)} />
      </dl>
      <Facts
        rows={[
          [
            t('role'),
            <>
              {t('roleName', classification.role)} <span className="text-muted-foreground">{[fmtPct(classification.confidence, 0), ...classification.reasons.map((r) => t('backendText', r))].join(' · ')}</span>
            </>,
          ],
          [t('hostname'), d.hostname || DASH],
          ['mDNS', [d.mdns_name || DASH, ...mdns_services].join(' · ')],
          [t('vendor'), `${d.vendor || DASH} · OUI ${mac_info.oui}`],
          ['MAC', mac_info.virtual_platform ? t('ddVirtualMac', mac_info.virtual_platform) : t(mac_info.randomized ? 'ddRandomMac' : 'ddGlobalMac')],
          [t('ddOs'), d.os_guess || DASH],
          [t('ddFirstSeen'), fmtDateTime(d.first_seen)],
          [t('ddLastSeen'), fmtDateTime(d.last_seen)],
        ]}
      />
      <Notes key={d.notes} mac={d.mac} saved={d.notes ?? ''} />
    </div>
  )
}

/** Keyed by the stored text, so a new one from the server replaces the draft. */
function Notes({ mac, saved }: { mac: string; saved: string }) {
  const { t } = useI18n()
  const [notes, setNotes] = useState(saved)
  const save = async () => {
    try {
      await api.setNotes(mac, notes)
      toast.success(t('notesSaved'))
    } catch (e) {
      toast.error(t('notesFailed'), { description: (e as Error).message })
    }
  }
  return (
    <div className="flex items-end gap-4">
      <Field label={t('ddNotes')} className="grow">
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
          maxLength={2000}
          className="mt-1 block w-full resize-y border-b border-white/20 bg-transparent text-sm outline-none hover:border-white/40 focus-visible:border-primary"
        />
      </Field>
      <Button onClick={save} disabled={notes === saved}>
        {t('save')}
      </Button>
    </div>
  )
}

function Uptime({ device: d, slotS }: { device: UptimeDevice; slotS: number }) {
  const { t } = useI18n()
  const line = { type: 'monotone', dot: false, connectNulls: true, isAnimationActive: false } as const
  return (
    <div className="space-y-8">
      <dl className="grid grid-cols-2 gap-x-8 gap-y-7 sm:grid-cols-4">
        {(['1h', '24h', '7d', '30d'] as const).map((w) => {
          const { availability_pct: pct, coverage_pct } = d.windows[w]
          return <Figure key={w} label={t('span', w)} value={fmtAvailability(pct)} tone={TONE_TEXT[availabilityTone(pct)]} sub={t('uptimeCov', fmtPct(coverage_pct ?? 0))} />
        })}
      </dl>
      <UptimeBar slots={d.timeline} slotS={slotS} className="h-8" />
      <ResponsiveContainer width="100%" height={180}>
        <ComposedChart data={d.timeline} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
          <CartesianGrid stroke={CHART.grid} vertical={false} />
          <XAxis dataKey="start" tickFormatter={(v: string) => fmtTime(v)} tick={CHART.tick} tickLine={false} axisLine={false} minTickGap={48} />
          <YAxis width={56} tickFormatter={(v: number) => fmtMs(v)} tick={CHART.tick} tickLine={false} axisLine={false} />
          <Tooltip contentStyle={CHART.tooltip} labelStyle={CHART.tooltipLabel} labelFormatter={(v) => fmtTime(String(v))} formatter={(v: number, name: string) => [fmtMs(v), name]} />
          <Area {...line} dataKey="rtt_max_ms" name={t('rttMax')} stroke={GREY} strokeOpacity={0.5} fill={GREY} fillOpacity={0.06} />
          <Line {...line} dataKey="rtt_avg_ms" name={t('rttAvg')} stroke={CYAN} strokeWidth={2} />
          <Line {...line} dataKey="rtt_min_ms" name={t('rttMin')} stroke={SLATE} />
        </ComposedChart>
      </ResponsiveContainer>
      <Facts
        rows={[
          [t('uptimeOutages'), `${d.outages_24h} (24 h) · ${d.outages_30d} (30 d)`],
          [t('uptimeMttr'), fmtDuration(d.mttr_s)],
          [t('ddLongest'), fmtDuration(d.longest_outage_s)],
        ]}
      />
      {d.outages.length > 0 && (
        <ul className="text-[0.8125rem] tabular-nums">
          {[...d.outages].reverse().map((o) => (
            <li key={o.start} className="flex justify-between gap-4 border-t border-white/[0.06] py-2">
              <span>
                {fmtDateTime(o.start)} – {o.end ? fmtDateTime(o.end) : <span className="text-destructive">{t('ddOngoing')}</span>}
              </span>
              <span className="text-muted-foreground">{fmtDuration(o.duration_s)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Metrics({ samples }: { samples: MetricSamplePoint[] }) {
  const { t } = useI18n()
  return (
    <>
      <div className="grid gap-x-10 gap-y-10 sm:grid-cols-2">
        <TrendChart title={t('latency')} points={samples} value={(p) => p.latency_ms} format={fmtMs} />
        <TrendChart title={t('quality')} points={samples} value={(p) => p.quality} format={(v) => fmtNum(v)} />
        <TrendChart title={t('jitter')} points={samples} value={(p) => p.jitter_ms} format={fmtMs} />
        <TrendChart title={t('loss')} points={samples} value={(p) => p.packet_loss_pct} format={(v) => fmtPct(v)} />
      </div>
      <p className="mt-6 text-xs text-muted-foreground">{t('ddMetricsNote')}</p>
    </>
  )
}

function Services({ profile: { ports, http, findings } }: { profile: DeviceProfile }) {
  const { t } = useI18n()
  return (
    <div className="space-y-10">
      {ports.length === 0 && <p className="text-[0.8125rem] text-muted-foreground">{t('ddNoPorts')}</p>}
      {ports.length > 0 && (
        <table className="w-full text-left text-[0.8125rem]">
          <thead className="text-xs text-muted-foreground">
            <tr className="[&>th]:pb-2 [&>th]:pr-6 [&>th]:font-normal">
              <th>{t('port')}</th>
              <th>{t('ddService')}</th>
              <th className="w-1/2">{t('version')}</th>
            </tr>
          </thead>
          <tbody>
            {ports.map((p) => (
              <tr key={p.port} className="border-t border-white/[0.06] [&>td]:py-2 [&>td]:pr-6">
                <td className={`tabular-nums ${isRiskyPort(p.port) ? 'text-warn' : ''}`}>{p.port}</td>
                <td>{p.service}</td>
                <td className="text-muted-foreground">{p.version || DASH}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {http.length > 0 && (
        <ul className="grid gap-x-10 gap-y-7 sm:grid-cols-2">
          {http.map((h) => (
            <li key={h.url}>
              <WebService service={h} />
            </li>
          ))}
        </ul>
      )}
      {findings.length > 0 && <FindingList findings={findings} />}
    </div>
  )
}

const EVENT_TONE: Record<string, string> = {
  down: 'text-destructive',
  conflict: 'text-destructive',
  gateway_mac_changed: 'text-destructive',
  ip_changed: 'text-warn',
  ports_changed: 'text-warn',
  untrusted: 'text-warn',
}

function Timeline({ events }: { events: TimelineEvent[] }) {
  const { t } = useI18n()
  return (
    <ol className="text-[0.8125rem]">
      {events.map((e, i) => (
        <li key={i} className="grid gap-x-6 gap-y-0.5 border-t border-white/[0.06] py-2.5 first:border-t-0 sm:grid-cols-[7rem_10rem_minmax(0,1fr)]">
          <time dateTime={e.at} className="tabular-nums text-muted-foreground">
            {fmtDateTime(e.at)}
          </time>
          <span className={EVENT_TONE[e.kind]}>{t('eventKind', e.kind)}</span>
          <span className="break-words text-muted-foreground">{t('backendText', e.detail)}</span>
        </li>
      ))}
    </ol>
  )
}
