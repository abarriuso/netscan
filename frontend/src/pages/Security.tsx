import { useState } from 'react'
import { ChevronRight, ShieldAlert, ShieldCheck } from 'lucide-react'
import Empty from '@/components/Empty'
import Facts from '@/components/Facts'
import Legend from '@/components/Legend'
import { FactorList, FindingList, RiskScore } from '@/components/Risk'
import { RoleIcon } from '@/components/RoleIcon'
import Section from '@/components/Section'
import Stage from '@/components/Stage'
import { Bar } from '@/components/metrics'
import { usePoll } from '@/hooks/useNetscan'
import { useI18n } from '@/i18n/context'
import { api } from '@/lib/api'
import { openDeviceDetail } from '@/lib/deviceDetail'
import { MAX_TOWERS } from '@/lib/charts/towers'
import { DASH, fmtDateTime, fmtNum } from '@/lib/format'
import { AMBER, RED, WHITE } from '@/lib/palette'
import { LEVEL_BAR, LEVEL_TEXT } from '@/lib/risk'
import RiskTowers from '@/sections/RiskTowers'
import type { CertificateInfo, SecurityDevice, SecurityReport } from '@/types'
import type { PageProps } from './Home'

const LEVELS = ['critical', 'high', 'medium', 'low'] as const

/** How exposed the network is, device by device, and why. */
export default function Security({ refreshKey }: PageProps) {
  const { t } = useI18n()
  const { data, error, refresh } = usePoll(api.security, 30_000, refreshKey)
  const s = data?.summary
  const level = s?.network_level

  return (
    <>
      <Stage
        title={t('tabSecurity')}
        error={error}
        onRetry={refresh}
        lead={s ? { label: t('secNetwork'), value: level ? t('riskWord', level) : DASH, sub: s.avg_score == null ? undefined : t('secAvgScore', fmtNum(s.avg_score)), tone: level ? LEVEL_TEXT[level] : undefined } : undefined}
        figures={
          s
            ? [
                ...LEVELS.map((l) => ({ label: t('riskWord', l), value: fmtNum(s.by_level[l]), sub: t('secDevices'), tone: s.by_level[l] ? LEVEL_TEXT[l] : 'text-muted-foreground' })),
                { label: t('unverified'), value: fmtNum(s.untrusted), sub: t('secDevices'), tone: s.untrusted ? 'text-warn' : undefined },
                { label: t('secRandomMacs'), value: fmtNum(s.randomized_macs), sub: t('secDevices') },
                { label: t('secCertsExpiring'), value: fmtNum(s.certs_expiring_30d), sub: t('secCertsTotal', s.certificates), tone: s.certs_expiring_30d ? 'text-warn' : undefined },
                { label: t('secFindings'), value: fmtNum(s.findings), sub: t('secFindingsSub'), tone: s.findings ? 'text-warn' : undefined },
              ]
            : []
        }
        hint={`${t('towersHint')} ${data && data.devices.length > MAX_TOWERS ? t('towersHidden', data.devices.length - MAX_TOWERS) : ''}`}
        controls={
          <Legend
            items={[
              { color: WHITE, label: t('towersLow') },
              { color: AMBER, label: t('towersMedium') },
              { color: RED, label: t('towersHigh') },
              { color: AMBER, label: t('unverified'), dot: true },
            ]}
          />
        }
      >
        {data?.devices.length ? <RiskTowers devices={data.devices} /> : <Empty>{data && t('noDevices')}</Empty>}
      </Stage>
      {data && (
        <>
          <Section title={t('secRanking')} hint={t('secScale')}>
            <ul>
              {data.devices.map((d) => (
                <Ranked key={d.mac} device={d} />
              ))}
            </ul>
          </Section>
          <Gateway report={data} />
          <Exposure exposure={data.exposure} />
          <Section title={t('secCerts')} hint={t('secCertsHint')}>
            {data.certificates.length ? <Certificates list={data.certificates} /> : <p className="text-sm text-muted-foreground">{t('noWebUI')}</p>}
          </Section>
          <Section title={t('secFindings')} hint={t('secFindingsHint')}>
            {data.findings.length ? <FindingList findings={data.findings} /> : <p className="text-sm text-muted-foreground">{t('secNoFindings')}</p>}
          </Section>
        </>
      )}
    </>
  )
}

function Ranked({ device: d }: { device: SecurityDevice }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  return (
    <li className="border-t border-white/[0.06] first:border-t-0">
      <button
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="grid w-full grid-cols-[1rem_minmax(0,1fr)_auto] items-center gap-x-4 py-3 text-left hover:bg-white/[0.02] sm:grid-cols-[1rem_minmax(0,1fr)_minmax(6rem,16rem)_6rem]"
      >
        <ChevronRight className={`h-3.5 w-3.5 text-muted-foreground transition-transform ${open ? 'rotate-90' : ''}`} />
        <span>
          <span className="flex items-center gap-2 text-sm">
            <RoleIcon role={d.role} />
            {d.name}
            {!d.trusted && <i className="h-1.5 w-1.5 rounded-full bg-warn" title={t('unverified')} />}
          </span>
          <span className="mt-0.5 block text-xs tabular-nums text-muted-foreground">{[d.ip, d.vendor, t('roleName', d.role), !d.online && t('offline')].filter(Boolean).join(' · ')}</span>
        </span>
        <span className="max-sm:hidden">
          <Bar percent={d.score} className={LEVEL_BAR[d.level]} />
        </span>
        <span className="text-right">
          <RiskScore risk={d} />
        </span>
      </button>
      {open && (
        <div className="space-y-5 pb-6 pl-8 pt-2">
          <FactorList factors={d.factors} />
          <button onClick={() => openDeviceDetail(d.mac)} className="min-h-6 text-[0.8125rem] text-primary hover:underline">
            {t('secOpenDevice')}
          </button>
        </div>
      )}
    </li>
  )
}

function Gateway({ report: { gateway, conflicts } }: { report: SecurityReport }) {
  const { t } = useI18n()
  const changed = gateway.history.length > 0
  const Icon = changed ? ShieldAlert : ShieldCheck
  return (
    <Section title={t('secGateway')} hint={t('secGatewayHint')}>
      {gateway.ip ? (
        <>
          <p className={`flex items-center gap-4 text-heading ${changed ? 'text-destructive' : ''}`}>
            <Icon className="h-7 w-7 shrink-0" strokeWidth={1.25} />
            {t(changed ? 'secGatewayChanged' : 'secGatewayStable')}
          </p>
          <Facts
            className="mt-6"
            rows={[
              ['IP', gateway.ip],
              ['MAC', gateway.mac || DASH],
              ...gateway.history.map((h) => [fmtDateTime(h.at), t('backendText', h.detail), 'text-destructive'] as [string, string, string]),
            ]}
          />
        </>
      ) : (
        <p className="text-sm text-muted-foreground">{t('liveNoGateway')}</p>
      )}
      {conflicts.map((c) => (
        <p key={c.ip} className="mt-4 text-sm tabular-nums text-destructive">
          {t('secConflict', c.ip, c.macs.join(', '))}
        </p>
      ))}
    </Section>
  )
}

function Exposure({ exposure }: { exposure: SecurityReport['exposure'] }) {
  const { t } = useI18n()
  return (
    <Section title={t('secExposure')} hint={t('secExposureHint')}>
      {exposure.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('secNoExposure')}</p>
      ) : (
        <ul className="grid grid-cols-2 gap-x-8 gap-y-10 sm:grid-cols-3 lg:grid-cols-5">
          {exposure.map((e) => (
            <li key={e.port}>
              <span className="text-figure tabular-nums text-warn">{e.port}</span>
              <span className="mt-2 block text-xs text-muted-foreground">{t('nDevices', e.devices)}</span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}

function Certificates({ list }: { list: readonly CertificateInfo[] }) {
  const { t } = useI18n()
  return (
    <table className="block w-full text-[0.8125rem] md:table">
      <thead className="hidden text-left text-xs text-muted-foreground md:table-header-group">
        <tr className="[&>th]:pb-3 [&>th]:pr-6 [&>th]:font-normal">
          <th>URL</th>
          <th>{t('secSubject')}</th>
          <th>{t('secIssuer')}</th>
          <th>TLS</th>
          <th className="!pr-0 text-right">{t('secExpires')}</th>
        </tr>
      </thead>
      <tbody className="block md:table-row-group">
        {list.map((c) => {
          const days = c.days_remaining
          return (
            <tr key={c.url} className="block border-t border-white/[0.06] py-3 md:table-row md:[&>td]:py-3 md:[&>td]:pr-6 max-md:[&>td]:block">
              <td className="break-all">
                <a href={c.url} target="_blank" rel="noreferrer" className="-my-1 inline-block py-1 tabular-nums hover:text-primary">
                  {c.url.replace(/^https:\/\//, '')}
                </a>
              </td>
              <td>{c.subject || DASH}</td>
              <td className="text-muted-foreground">
                {c.issuer || DASH}
                {c.self_signed && <span className="text-warn"> · {t('selfSigned')}</span>}
              </td>
              <td className={/^TLSv1(\.1)?$/.test(c.version) ? 'text-destructive' : 'text-muted-foreground'}>{c.version}</td>
              <td className={`tabular-nums md:!pr-0 md:text-right ${days == null ? '' : days < 0 ? 'text-destructive' : days < 30 ? 'text-warn' : ''}`}>{days == null ? DASH : t('certLeft', days)}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
