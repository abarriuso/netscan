import { useState, type ReactNode } from 'react'
import { LoaderCircle } from 'lucide-react'
import Facts from '@/components/Facts'
import PageTitle from '@/components/PageTitle'
import { Bar } from '@/components/metrics'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/input'
import { useI18n, type TextKey } from '@/i18n/context'
import { api } from '@/lib/api'
import { DASH, fmtBytes, fmtMbps, fmtMs, fmtNum, fmtPct, fmtYearDay } from '@/lib/format'
import type { HttpCheckResult } from '@/types'

/** Diagnostics that run on the NetScan host; the terminal shows each step. */
export default function Tools() {
  const { t } = useI18n()
  return (
    <>
      <PageTitle title={t('tabTools')} hint={t('toolsIntro')} />
      <div className="border-b border-white/[0.06]">
        <Ping />
        <Traceroute />
        <HttpTiming />
        <TlsInspector />
        <DnsLookup />
        <ResolverBenchmark />
        <TcpCheck />
        <PortScan />
        <SubnetCalculator />
        <MacLookup />
      </div>
    </>
  )
}

/** Runs a diagnostic, keeping its result, its error and how long it took. */
function useRun<T>(ask: () => Promise<T>) {
  const [state, setState] = useState<{ result?: T; error?: string; ms?: number; busy: boolean }>({ busy: false })
  const run = async () => {
    setState((s) => ({ ...s, error: undefined, busy: true }))
    const start = performance.now()
    try {
      const result = await ask()
      setState({ result, ms: performance.now() - start, busy: false })
    } catch (e) {
      setState({ error: (e as Error).message, busy: false })
    }
  }
  return { ...state, run }
}

interface ToolProps {
  title: TextKey
  hint: TextKey
  /** Its fields. */
  form: ReactNode
  busy: boolean
  error?: string
  ms?: number
  run: () => void
  /** What it found. */
  children?: ReactNode
}

function Tool({ title, hint, form, busy, error, ms, run, children }: ToolProps) {
  const { t } = useI18n()
  return (
    <section className="grid gap-x-gutter gap-y-6 border-t border-white/[0.06] py-10 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
      <div>
        <h2 className="text-heading">{t(title)}</h2>
        <p className="mt-3 text-[0.8125rem] leading-relaxed text-muted-foreground">{t(hint)}</p>
      </div>
      <div className="min-w-0">
        <form
          className="flex flex-wrap items-end gap-x-6 gap-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            run()
          }}
        >
          {form}
          <Button type="submit" disabled={busy}>
            {busy && <LoaderCircle className="animate-spin" />}
            {t(busy ? 'toolRunning' : 'toolRun')}
          </Button>
          {ms !== undefined && !busy && <span className="pb-2 text-xs tabular-nums text-muted-foreground">{fmtMs(ms)}</span>}
        </form>
        <div aria-live="polite" className="text-[0.8125rem] empty:hidden [&>*]:mt-7">
          {error && <p className="text-destructive">{error}</p>}
          {children}
        </div>
      </div>
    </section>
  )
}

/** A field of a tool. Big ones take what is left of the line. */
function Text({ label, value, onChange, small, ...props }: { label: string; value: string; onChange: (v: string) => void; small?: boolean; placeholder?: string }) {
  return (
    <Field label={label} className={small ? 'w-36' : 'min-w-[12rem] grow'}>
      <Input value={value} onChange={(e) => onChange(e.target.value)} spellCheck={false} autoCapitalize="none" className={small ? undefined : 'text-lg font-light'} {...props} />
    </Field>
  )
}

function Count({ label, value, onChange, min = 1, max }: { label: string; value: number; onChange: (v: number) => void; min?: number; max: number }) {
  return (
    <Field label={label} className="w-24">
      <Input type="number" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} className="tabular-nums" />
    </Field>
  )
}

/** A big figure that opens a result. */
function Answer({ children, tone = '' }: { children: ReactNode; tone?: string }) {
  return <p className={`break-words text-figure ${tone}`}>{children}</p>
}

const ROW = 'grid items-center gap-x-5 border-t border-white/[0.06] py-2 tabular-nums'
const highest = (values: (number | null | undefined)[]) => Math.max(0.001, ...values.map((v) => v ?? 0))

function Ping() {
  const { t } = useI18n()
  const [target, setTarget] = useState('1.1.1.1')
  const [count, setCount] = useState(10)
  const { result: r, ...tool } = useRun(() => api.tools.ping(target, count))
  const top = highest(r?.rtts_ms ?? [])
  return (
    <Tool
      title="toolPing"
      hint="toolPingDesc"
      {...tool}
      form={
        <>
          <Text label={t('fieldTarget')} value={target} onChange={setTarget} />
          <Count label={t('fieldEchoes')} value={count} onChange={setCount} max={50} />
        </>
      }
    >
      {r && (
        <>
          <Answer tone={r.avg_ms === null ? 'text-destructive' : ''}>{r.avg_ms === null ? t('noAnswer') : fmtMs(r.avg_ms)}</Answer>
          <div className="flex h-16 items-end gap-1">
            {r.rtts_ms.map((v, i) => (
              <span
                key={i}
                title={`${i + 1}: ${v === null ? t('noAnswer') : fmtMs(v)}`}
                className={`flex-1 ${v === null ? 'h-full bg-destructive/40' : 'bg-primary/80'}`}
                style={v === null ? undefined : { height: `${Math.max(4, (v / top) * 100)}%` }}
              />
            ))}
          </div>
          <Facts
            rows={[
              ['IP', r.dns_ms ? `${r.ip} · DNS ${fmtMs(r.dns_ms)}` : r.ip],
              [t('resMinMax'), `${fmtMs(r.min_ms)} – ${fmtMs(r.max_ms)}`],
              [t('resDeviation'), fmtMs(r.stddev_ms)],
              [t('jitter'), fmtMs(r.jitter_ms)],
              [t('loss'), fmtPct(r.loss_pct), r.loss_pct ? 'text-warn' : undefined],
            ]}
          />
        </>
      )}
    </Tool>
  )
}

function Traceroute() {
  const { t } = useI18n()
  const [target, setTarget] = useState('1.1.1.1')
  const { result: r, ...tool } = useRun(() => api.tools.traceroute(target))
  const top = highest(r?.hops.map((h) => h.rtt_ms) ?? [])
  return (
    <Tool title="toolTrace" hint="toolTraceDesc" {...tool} form={<Text label={t('fieldTarget')} value={target} onChange={setTarget} />}>
      {r && (
        <>
          <Answer tone={r.reached ? '' : 'text-warn'}>{t(r.reached ? 'traceReached' : 'traceLost', r.hops.length)}</Answer>
          <ol>
            {r.hops.map((h) => (
              <li key={h.ttl} className={`${ROW} grid-cols-[1.5rem_minmax(0,1fr)_5rem] sm:grid-cols-[1.5rem_minmax(0,1fr)_5rem_minmax(4rem,14rem)]`}>
                <span className="text-muted-foreground">{h.ttl}</span>
                <span className="break-words">
                  {h.ip ?? <span className="text-muted-foreground">{t('noAnswer')}</span>} <span className="text-muted-foreground">{h.host}</span>
                </span>
                <span className="text-right">{fmtMs(h.rtt_ms)}</span>
                <span className="max-sm:hidden">
                  <Bar percent={((h.rtt_ms ?? 0) / top) * 100} />
                </span>
              </li>
            ))}
          </ol>
        </>
      )}
    </Tool>
  )
}

/** The parts of an HTTP request, in order. The wait for the server is the bright one. */
const PHASES: readonly { key: keyof HttpCheckResult['timing']; label?: string; className: string }[] = [
  { key: 'dns_ms', label: 'DNS', className: 'bg-white/20' },
  { key: 'connect_ms', label: 'TCP', className: 'bg-white/35' },
  { key: 'tls_ms', label: 'TLS', className: 'bg-white/60' },
  { key: 'ttfb_ms', label: 'TTFB', className: 'bg-primary' },
  { key: 'transfer_ms', className: 'bg-foreground' },
]

function HttpTiming() {
  const { t } = useI18n()
  const [url, setUrl] = useState('https://one.one.one.one/')
  const { result: r, ...tool } = useRun(() => api.tools.http(url))
  return (
    <Tool title="toolHttp" hint="toolHttpDesc" {...tool} form={<Text label="URL" value={url} onChange={setUrl} />}>
      {r && (
        <>
          <Answer tone={r.status !== null && r.status < 400 ? '' : 'text-destructive'}>{[r.status, r.reason].filter(Boolean).join(' ')}</Answer>
          <div>
            <div className="flex h-3 gap-0.5">
              {PHASES.map((p) => (
                <span key={p.key} className={p.className} style={{ flex: `${r.timing[p.key] ?? 0} 0 0` }} />
              ))}
            </div>
            <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-xs tabular-nums">
              {PHASES.map((p) => (
                <li key={p.key} className="flex items-center gap-2">
                  <i className={`h-[3px] w-3 ${p.className}`} />
                  <span className="text-muted-foreground">{p.label ?? t('resTransfer')}</span>
                  {fmtMs(r.timing[p.key])}
                </li>
              ))}
              <li>
                <span className="text-muted-foreground">{t('sysTotal')}</span> {fmtMs(r.timing.total_ms)}
              </li>
            </ul>
          </div>
          <Facts
            rows={[
              ['IP', r.ip],
              [t('resProtocol'), [r.http_version && `HTTP/${r.http_version}`, r.tls_version].filter(Boolean).join(' · ') || DASH],
              [t('resBody'), [fmtBytes(r.body_bytes), r.truncated && t('resTruncated'), r.throughput_mbps !== null && fmtMbps(r.throughput_mbps)].filter(Boolean).join(' · ')],
              ...Object.entries(r.headers),
              ...(r.security_headers_missing.length ? [[t('resMissing'), r.security_headers_missing.join(', '), 'text-warn'] as [string, string, string]] : []),
            ]}
          />
        </>
      )}
    </Tool>
  )
}

function TlsInspector() {
  const { t } = useI18n()
  const [target, setTarget] = useState('one.one.one.one')
  const [port, setPort] = useState(443)
  const { result: r, ...tool } = useRun(() => api.tools.tls(target, port))
  const c = r?.certificate
  return (
    <Tool
      title="toolTls"
      hint="toolTlsDesc"
      {...tool}
      form={
        <>
          <Text label={t('fieldTarget')} value={target} onChange={setTarget} />
          <Count label={t('fieldPort')} value={port} onChange={setPort} max={65535} />
        </>
      }
    >
      {r && c && (
        <>
          <Answer tone={r.trusted ? '' : 'text-warn'}>{t(r.trusted ? 'resTrusted' : 'resNotTrusted')}</Answer>
          <Facts
            rows={[
              ...(r.trusted ? [] : [[t('resReason'), r.trust_error, 'text-warn'] as [string, string, string]]),
              [t('resProtocol'), [r.version, r.cipher && `${r.cipher} (${r.cipher_bits} bit)`, r.alpn && `ALPN ${r.alpn}`].filter(Boolean).join(' · ')],
              [t('resTimes'), `TCP ${fmtMs(r.connect_ms)} · TLS ${fmtMs(r.handshake_ms)}`],
              [t('secSubject'), c.subject],
              [t('secIssuer'), c.issuer],
              ['SAN', c.san.join(', ') || DASH],
              [t('resValid'), [`${fmtYearDay(c.not_before)} – ${fmtYearDay(c.not_after)}`, c.days_remaining !== undefined && t('certLeft', c.days_remaining)].filter(Boolean).join(' · ')],
              [t('resKey'), [c.key, c.signature_algorithm].filter(Boolean).join(' · ') || DASH],
            ]}
          />
        </>
      )}
    </Tool>
  )
}

const RECORDS = ['A', 'AAAA', 'CNAME', 'MX', 'TXT', 'NS', 'SOA', 'PTR', 'SRV', 'CAA']

function DnsLookup() {
  const { t } = useI18n()
  const [name, setName] = useState('example.com')
  const [type, setType] = useState('A')
  const [server, setServer] = useState('1.1.1.1')
  const { result: r, ...tool } = useRun(() => api.tools.dns(name, type, server))
  return (
    <Tool
      title="toolDns"
      hint="toolDnsDesc"
      {...tool}
      form={
        <>
          <Text label={t('fieldName')} value={name} onChange={setName} />
          <Field label={t('type')} className="w-24">
            <select value={type} onChange={(e) => setType(e.target.value)} className="h-9 w-full border-b border-white/20 bg-background text-sm outline-none hover:border-white/40 focus-visible:border-primary">
              {RECORDS.map((q) => (
                <option key={q}>{q}</option>
              ))}
            </select>
          </Field>
          <Text small label={t('fieldServer')} value={server} onChange={setServer} />
        </>
      }
    >
      {r && (
        <>
          <Answer tone={r.rcode === 'NOERROR' ? '' : 'text-warn'}>{r.rcode === 'NOERROR' ? fmtMs(r.ms) : r.rcode}</Answer>
          <p className="text-xs text-muted-foreground">{[r.server, r.rcode, r.authoritative && t('resAuthoritative'), r.truncated && t('resTruncated')].filter(Boolean).join(' · ')}</p>
          <ul>
            {r.answers.map((a, i) => (
              <li key={i} className={`${ROW} grid-cols-[4rem_minmax(0,1fr)_auto]`}>
                <span className="text-muted-foreground">{a.type}</span>
                <span className="break-all" title={a.name}>
                  {a.data}
                </span>
                <span className="text-xs text-muted-foreground">TTL {a.ttl_s} s</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Tool>
  )
}

function ResolverBenchmark() {
  const { t } = useI18n()
  const [name, setName] = useState('example.com')
  const { result: r, ...tool } = useRun(() => api.tools.dnsBench(name))
  const top = highest(r?.results.map((x) => x.median_ms) ?? [])
  const best = r?.results.find((x) => x.median_ms !== null)
  return (
    <Tool title="toolDnsBench" hint="toolDnsBenchDesc" {...tool} form={<Text label={t('fieldName')} value={name} onChange={setName} />}>
      {r && (
        <>
          <Answer>{best ? t('benchFastest', best.server) : t('noAnswer')}</Answer>
          <ol>
            {r.results.map((x) => (
              <li key={x.server} className={`${ROW} grid-cols-[minmax(0,1fr)_5rem_3rem] sm:grid-cols-[minmax(0,12rem)_5rem_3rem_minmax(4rem,1fr)]`}>
                {x.server}
                <span className="text-right">{fmtMs(x.median_ms)}</span>
                <span className={`text-right text-xs ${x.answered < x.rounds ? 'text-warn' : 'text-muted-foreground'}`}>{`${x.answered}/${x.rounds}`}</span>
                <span className="max-sm:hidden">
                  <Bar percent={((x.median_ms ?? 0) / top) * 100} className={x === best ? undefined : 'bg-white/30'} />
                </span>
              </li>
            ))}
          </ol>
        </>
      )}
    </Tool>
  )
}

function TcpCheck() {
  const { t } = useI18n()
  const [target, setTarget] = useState('192.168.1.1')
  const [port, setPort] = useState(443)
  const { result: r, ...tool } = useRun(() => api.tools.tcp(target, port))
  return (
    <Tool
      title="toolTcp"
      hint="toolTcpDesc"
      {...tool}
      form={
        <>
          <Text label={t('fieldTarget')} value={target} onChange={setTarget} />
          <Count label={t('fieldPort')} value={port} onChange={setPort} max={65535} />
        </>
      }
    >
      {r && (
        <>
          <Answer tone={r.open ? '' : 'text-destructive'}>{r.open ? t('tcpOpen', fmtMs(r.avg_ms)) : t('tcpClosed')}</Answer>
          <Facts
            rows={[
              ['IP', r.ip],
              [t('resTimes'), r.connect_ms.map(fmtMs).join(' · ')],
              ['Banner', r.banner || DASH],
            ]}
          />
        </>
      )}
    </Tool>
  )
}

function PortScan() {
  const { t } = useI18n()
  const [target, setTarget] = useState('192.168.1.1')
  const [ports, setPorts] = useState('')
  const { result: r, ...tool } = useRun(() => api.tools.portscan(target, ports))
  return (
    <Tool
      title="toolPortscan"
      hint="toolPortscanDesc"
      {...tool}
      form={
        <>
          <Text label={t('fieldTarget')} value={target} onChange={setTarget} />
          <Text label={t('fieldPorts')} value={ports} onChange={setPorts} placeholder={t('toolPortsPlaceholder')} />
        </>
      }
    >
      {r && (
        <>
          <Answer>{t('toolPortsSummary', r.open.length, r.scanned)}</Answer>
          <ul className="grid gap-x-10 sm:grid-cols-2">
            {r.open.map((p) => (
              <li key={p.port} className={`${ROW} grid-cols-[4rem_minmax(0,1fr)]`}>
                {p.port}
                <span className="text-muted-foreground">{[p.service, p.version].filter(Boolean).join(' · ')}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Tool>
  )
}

function SubnetCalculator() {
  const { t } = useI18n()
  const [cidr, setCidr] = useState('192.168.1.0/24')
  const { result: r, ...tool } = useRun(() => api.tools.subnet(cidr))
  return (
    <Tool title="toolSubnet" hint="toolSubnetDesc" {...tool} form={<Text label="CIDR" value={cidr} onChange={setCidr} />}>
      {r && (
        <>
          <Answer>{t('resHosts', fmtNum(r.usable_hosts))}</Answer>
          <Facts
            rows={[
              [t('network'), r.cidr],
              [t('resRange'), `${r.first_host} – ${r.last_host}`],
              [t('resMask'), r.netmask],
              ['Wildcard', r.wildcard],
              ['Broadcast', r.broadcast ?? DASH],
              [t('resAddresses'), fmtNum(r.addresses)],
              [t('resPrivate'), r.private ? `${t('yes')} (RFC 1918)` : t('no')],
            ]}
          />
        </>
      )}
    </Tool>
  )
}

function MacLookup() {
  const { t } = useI18n()
  const [mac, setMac] = useState('')
  const { result: r, ...tool } = useRun(() => api.tools.mac(mac))
  return (
    <Tool title="toolMac" hint="toolMacDesc" {...tool} form={<Text label="MAC" value={mac} onChange={setMac} placeholder="aa:bb:cc:dd:ee:ff" />}>
      {r && (
        <>
          <Answer>{r.vendor || t('macUnknown')}</Answer>
          <Facts
            rows={[
              ['MAC', r.mac],
              ['OUI', r.oui],
              [t('macLocal'), t(r.locally_administered ? 'yes' : 'no')],
              [t('randomMac'), r.randomized ? t('macRandomYes') : t('no')],
              [t('macVirtual'), r.virtual_platform || t('no')],
            ]}
          />
        </>
      )}
    </Tool>
  )
}
