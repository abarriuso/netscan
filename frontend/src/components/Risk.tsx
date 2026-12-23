import { useI18n } from '@/i18n/context'
import { LEVEL_TEXT, severityOf } from '@/lib/risk'
import type { Finding, RiskAssessment, RiskFactor } from '@/types'

/** A risk score and what it means. */
export function RiskScore({ risk: { score, level } }: { risk: Pick<RiskAssessment, 'score' | 'level'> }) {
  const { t } = useI18n()
  return <span className={`whitespace-nowrap text-[0.8125rem] tabular-nums ${LEVEL_TEXT[level]}`}>{`${score} · ${t('riskLevel', level)}`}</span>
}

/** Every point of a risk score: what it is for, the proof, and what to do about it. */
export function FactorList({ factors }: { factors: readonly RiskFactor[] }) {
  const { t } = useI18n()
  if (!factors.length) return <p className="text-[0.8125rem] text-muted-foreground">{t('riskNone')}</p>
  return (
    <ul className="space-y-4">
      {factors.map((f) => (
        <li key={f.id} className="grid grid-cols-[2.5rem_minmax(0,1fr)] text-[0.8125rem] leading-relaxed">
          <span className={`tabular-nums ${LEVEL_TEXT[f.severity]}`}>+{f.points}</span>
          <div>
            <p className="font-medium">{t('riskTitle', f.id, f.title)}</p>
            {f.evidence && <p className="break-words text-xs tabular-nums text-muted-foreground">{t('backendText', f.evidence)}</p>}
            {f.remediation && <p className="mt-1">{t('riskFix', f.id, f.remediation)}</p>}
          </div>
        </li>
      ))}
    </ul>
  )
}

/** What the scanners (nuclei, testssl.sh…) found. */
export function FindingList({ findings }: { findings: readonly Finding[] }) {
  const { t } = useI18n()
  return (
    <ul className="text-[0.8125rem]">
      {findings.map((f, i) => (
        <li key={i} className="grid gap-x-6 gap-y-1 border-t border-white/[0.06] py-3 md:grid-cols-[6rem_minmax(0,1fr)_minmax(0,1fr)]">
          <span className={LEVEL_TEXT[severityOf(f.severity)]}>{t('severity', f.severity.toLowerCase())}</span>
          <span>
            {f.name || f.template}
            {f.tool && <span className="ml-3 text-xs text-muted-foreground">{f.tool}</span>}
          </span>
          <span className="break-all text-xs tabular-nums text-muted-foreground md:text-right">{f.matched_at}</span>
        </li>
      ))}
    </ul>
  )
}
