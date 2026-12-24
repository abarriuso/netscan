import type { ReactNode } from 'react'
import Facts, { type Fact } from '@/components/Facts'
import Section from '@/components/Section'
import { Figure, Meter, type FigureProps } from '@/components/metrics'
import { Skeleton } from '@/components/ui/skeleton'
import { usePoll } from '@/hooks/useNetscan'
import { useI18n } from '@/i18n/context'
import { api } from '@/lib/api'
import { DASH, fmtBitRate, fmtByteRate, fmtBytes, fmtDateTime, fmtDay, fmtDuration, fmtNum, fmtPct } from '@/lib/format'
import type { NetIface, SystemStatus as Status } from '@/types'
import PanelError from './PanelError'

const received = (n: NetIface) => n.rx_bytes_per_s ?? n.down_bps
const sent = (n: NetIface) => n.tx_bytes_per_s ?? n.up_bps

/** How the machine that runs NetScan is doing. */
export default function SystemStatus() {
  const { t } = useI18n()
  const { data, error } = usePoll(api.system, 3000)
  return (
    <Section
      title={t('sysTitle')}
      hint={t('sysHint')}
      aside={
        <p className="flex items-center gap-2.5 text-[0.8125rem]">
          <i className={`h-1.5 w-1.5 rounded-full ${error ? 'bg-destructive' : 'bg-primary'}`} />
          {data?.host.hostname}
          <span className={error ? 'text-destructive' : 'text-muted-foreground'}>{t(error ? 'disconnected' : 'connected')}</span>
        </p>
      }
    >
      <PanelError error={error} />
      {data ? <Machine status={data} /> : <Skeleton className="h-64" />}
    </Section>
  )
}

function Machine({ status: { cpu, memory, disks, network, process, frontend, host, server } }: { status: Status }) {
  const { t } = useI18n()
  // The adapter that carries the LAN is the one with NetScan's own address, not
  // the busiest one, which on Windows is often a Hyper-V or WSL virtual switch.
  const lan = network.interfaces.find((i) => server.local_ip && i.ipv4 === server.local_ip) ?? network.interfaces[0]
  const others = network.interfaces.filter((i) => i !== lan).slice(0, 5)

  return (
    <>
      <div className="grid gap-x-12 gap-y-14 sm:grid-cols-2 2xl:grid-cols-4">
        <Part
          label="CPU"
          value={fmtPct(cpu.percent, 0)}
          facts={[
            [t('sysCores'), [cpu.logical ?? DASH, cpu.freq_mhz && `${fmtNum(cpu.freq_mhz)}\u00a0MHz`].filter(Boolean).join(' · ')],
            ...(cpu.load_avg?.length ? [[t('sysLoad'), cpu.load_avg.map((n) => fmtNum(n, 2)).join(' · ')] as Fact] : []),
            ['NetScan', `${fmtPct(process.cpu_percent)} · ${fmtBytes(process.rss)} · ${t('sysThreads', process.threads ?? 0)}`],
          ]}
        >
          <div className="flex h-10 items-end gap-1">
            {(cpu.per_core ?? []).slice(0, 16).map((c, i) => (
              <span key={i} title={`${t('sysCore', i)}: ${fmtPct(c, 0)}`} className="relative h-full flex-1 bg-white/[0.06]">
                <span className="absolute inset-x-0 bottom-0 bg-primary/80 transition-[height] duration-700" style={{ height: `${c}%` }} />
              </span>
            ))}
          </div>
        </Part>

        <Part
          label={t('memory')}
          value={fmtBytes(memory.used)}
          facts={[
            [t('sysTotal'), fmtBytes(memory.total)],
            [t('sysAvailable'), fmtBytes(memory.available_bytes)],
          ]}
        >
          <div className="space-y-4">
            <Meter percent={memory.percent ?? 0} label={t('memory')} value={fmtPct(memory.percent, 0)} />
            {disks.slice(0, 2).map((d) => (
              <Meter key={d.mount} percent={d.percent} label={t('sysDisk', d.mount)} value={`${fmtPct(d.percent, 0)} · ${t('sysFree', fmtBytes(d.free))}`} />
            ))}
          </div>
        </Part>

        <Part
          label={lan ? t('sysDownOn', lan.name) : t('noIface')}
          value={fmtByteRate(lan && received(lan))}
          facts={[
            [t('sysUp'), fmtByteRate(lan && sent(lan))],
            ['IP', lan?.ipv4 || DASH],
            [t('sysLink'), lan?.speed_mbps ? `${fmtBitRate(lan.speed_mbps * 1e6)} · MTU ${lan.mtu}` : lan ? `MTU ${lan.mtu}` : DASH],
            [t('sysGateway'), server.gateway_ip ?? DASH],
            [t('network'), server.network ?? DASH],
            [t('sysDiscovery'), server.privileged ? 'ARP' : t('modeSweep'), server.privileged ? undefined : 'text-warn'],
          ]}
        />

        <Part
          label={t('sysRunning')}
          value={fmtDuration(server.uptime_seconds)}
          facts={[
            [t('version'), `NetScan ${server.version}`],
            [t('requests'), fmtNum(server.requests_served)],
            [
              t('sysScans'),
              <>
                {fmtNum(server.scans_completed)}
                {!!server.scans_failed && <span className="text-destructive"> · {t('sysScansFailed', server.scans_failed)}</span>}
              </>,
            ],
            [t('sysNextScan'), server.next_scan ? `${fmtDateTime(server.next_scan)} · ${t('sysEvery', fmtDuration(server.scheduler_interval_min * 60))}` : t('sysSchedulerOff')],
            [t('sysActivity'), `${t('sysEvents', server.events?.events_last_60s ?? 0)} · ${t('sysClients', server.ws_clients)}`],
            [t('sysAccess'), server.auth_enabled ? t('sysToken') : t('noAuth'), server.auth_enabled ? undefined : 'text-warn'],
            [t('sysWeb'), [frontend.built ? t('built') : t('notBuilt'), frontend.built_at && fmtDay(frontend.built_at)].filter(Boolean).join(' · ')],
            [t('sysHost'), `${host.os} ${host.os_release} · Python ${process.python}`],
          ]}
        />
      </div>

      {others.length > 0 && (
        <table className="mt-14 block w-full overflow-x-auto text-[0.8125rem] sm:table">
          <thead className="text-xs text-muted-foreground">
            <tr className="[&>th]:pb-2 [&>th]:pr-6 [&>th]:text-left [&>th]:font-normal [&>th:nth-child(n+3)]:text-right">
              <th className="w-full">{t('sysOtherIfaces')}</th>
              <th>IP</th>
              <th>{t('sysDown')}</th>
              <th>{t('sysUp')}</th>
              <th>{t('sysTotal')}</th>
            </tr>
          </thead>
          <tbody>
            {others.map((n) => (
              <tr key={n.name} className={`border-t border-white/[0.06] [&>td]:whitespace-nowrap [&>td]:py-2.5 [&>td]:pr-6 [&>td:nth-child(n+3)]:text-right [&>td]:tabular-nums ${n.is_up ? '' : 'text-muted-foreground'}`}>
                <td>
                  {n.name}
                  {!n.is_up && ` · ${t('sysIfaceDown')}`}
                </td>
                <td>{n.ipv4 || DASH}</td>
                <td>{fmtByteRate(received(n))}</td>
                <td>{fmtByteRate(sent(n))}</td>
                <td>{fmtBytes(n.bytes_recv + n.bytes_sent)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  )
}

/** One part of the machine: its figure, how it is doing, and the details. */
function Part({ children, facts, ...figure }: FigureProps & { facts: readonly Fact[]; children?: ReactNode }) {
  return (
    <div className="space-y-6">
      <dl>
        <Figure {...figure} />
      </dl>
      {children}
      <Facts rows={facts} />
    </div>
  )
}
