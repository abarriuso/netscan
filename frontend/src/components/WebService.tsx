import { useI18n } from '@/i18n/context'
import type { HttpInfo } from '@/types'

const bare = (url: string) => url.replace(/^https?:\/\//, '')

/** A web page that a device serves: what it is, what answers, and its certificate. */
export default function WebService({ service: s, device }: { service: HttpInfo; device?: string }) {
  const { t } = useI18n()
  const days = s.tls?.days_remaining
  return (
    <div className="min-w-0 space-y-1 break-words text-xs leading-relaxed text-muted-foreground">
      <p className="flex items-baseline justify-between gap-4 text-sm">
        <a href={s.url} target="_blank" rel="noreferrer" className="-my-1 break-all py-1 tabular-nums text-foreground hover:text-primary">
          {bare(s.url)}
        </a>
        <span className="shrink-0 text-xs tabular-nums">{s.status_code ? `HTTP ${s.status_code}` : t('noHttpAnswer')}</span>
      </p>
      <p>{[device, s.title, s.server].filter(Boolean).join(' · ')}</p>
      {s.tls ? (
        <p>
          {s.tls.version}
          {days != null && <span className={days < 0 ? 'text-destructive' : days < 30 ? 'text-warn' : ''}> · {t('certLeft', days)}</span>}
          {s.tls.self_signed && <span className="text-warn"> · {t('selfSigned')}</span>}
          {(s.tls.subject || s.tls.issuer) && ` · ${[s.tls.subject, s.tls.issuer].filter(Boolean).join(' · ')}`}
        </p>
      ) : (
        <p className="text-warn">{t('noTls')}</p>
      )}
      {s.final_url && <p className="break-all">→ {bare(s.final_url)}</p>}
      {!!s.tech?.length && <p>{s.tech.join(' · ')}</p>}
      {s.error && <p className="text-warn">{s.error}</p>}
    </div>
  )
}
