import { GlassPanel } from '@/components/metrics'
import { usePoll } from '@/hooks/useNetscan'
import { fetchLatestScan } from '@/lib/api'
import PanelError from './PanelError'
import { LEVEL_STYLE } from '@/lib/risk'
import type { RiskLevel } from '@/types'
import { useI18n } from '@/i18n/context'

function CertBadge({ days, selfSigned, tls }: { days: number | null; selfSigned: boolean; tls: boolean }) {
  const { t } = useI18n()
  if (!tls) return <span className="text-xs text-warn">{t('noTls')}</span>
  if (days == null) return null
  const cls = days < 0 ? 'text-destructive' : days < 30 ? 'text-warn' : 'text-foreground'
  return (
    <span className={`text-xs ${cls}`}>
      {days < 0 ? t('certExpired', -days) : t('certValid', days)}
      {selfSigned ? t('selfSigned') : ''}
    </span>
  )
}

export default function ServicesPanel({ refreshKey }: { refreshKey: number }) {
  const { t } = useI18n()
  const { data: scan, error } = usePoll(fetchLatestScan, 20000, refreshKey)

  const webServices = (scan?.devices ?? []).flatMap((d) =>
    d.http.map((h) => ({ ip: d.ip, name: d.hostname || d.mdns_name || d.ip, ...h })),
  )
  const vulns = scan?.vulnerabilities ?? []

  return (
    <GlassPanel
      title={t('servicesTitle')}
      meta={scan ? t('servicesMeta', webServices.length, new Date(scan.started_at).toLocaleTimeString()) : undefined}
    >
      <PanelError error={error} />
      {!scan && !error && <p className="text-sm text-muted-foreground">{t('noScans')}</p>}
      {scan && webServices.length === 0 && (
        <p className="text-sm text-muted-foreground">{t('noWebUI')}</p>
      )}
      <div className="grid gap-x-8 gap-y-1 md:grid-cols-2 xl:grid-cols-3">
        {webServices.map((svc) => (
          <div key={`${svc.ip}-${svc.url}`} className="flex min-w-0 flex-col gap-1.5 border-t border-white/[0.07] py-4">
            <a
              href={svc.url}
              target="_blank"
              rel="noreferrer"
              className="truncate tabular-nums text-[13px] text-foreground transition-colors hover:text-primary"
            >
              {svc.url.replace(/^https?:\/\//, '')}
            </a>
            <div className="flex items-center justify-between">
              <CertBadge days={svc.tls?.days_remaining ?? null} selfSigned={!!svc.tls?.self_signed} tls={!!svc.tls} />
              <span className="text-xs tabular-nums text-muted-foreground">{svc.status_code ? `HTTP ${svc.status_code}` : '—'}</span>
            </div>
            <p className="truncate text-xs text-muted-foreground">
              {svc.title || svc.server || svc.name}
              {svc.title && svc.server ? ` · ${svc.server}` : ''}
            </p>
            {svc.final_url && (
              <p className="truncate tabular-nums text-[11px] text-muted-foreground" title={svc.final_url}>
                → {svc.final_url.replace(/^https?:\/\//, '')}
              </p>
            )}
            {svc.error && <p className="tabular-nums text-[10.5px] text-warn">{svc.error}</p>}
            {(svc.tech ?? []).length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {(svc.tech ?? []).slice(0, 6).map((t) => (
                  <span
                    key={t}
                    className="rounded-md bg-white/[0.06] px-2 py-0.5 text-[11px] text-muted-foreground"
                  >
                    {t}
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
      {vulns.length > 0 && (
        <div className="mt-6 border-t border-white/10 pt-4">
          <p className="pb-2 text-xs text-destructive first-letter:uppercase">
            {t('findings', vulns.length)}
          </p>
          {vulns.map((v, i) => (
            <div key={i} className="flex items-center gap-3 border-b border-white/[0.06] py-2.5 text-[13px]">
              <span className={`inline-block shrink-0 text-xs first-letter:uppercase ${LEVEL_STYLE[(['low', 'medium', 'high', 'critical'].includes(v.severity) ? v.severity : 'info') as RiskLevel].text}`}>{v.severity}</span>
              {v.tool && <span className="tabular-nums text-[10.5px] text-muted-foreground">{v.tool}</span>}
              <span className="truncate">{v.name || v.template}</span>
              <span className="ml-auto tabular-nums text-[11px] text-muted-foreground">
                {v.matched_at.replace(/^https?:\/\//, '')}
              </span>
            </div>
          ))}
        </div>
      )}
    </GlassPanel>
  )
}
