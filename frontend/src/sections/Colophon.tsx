import { usePoll } from '@/hooks/useNetscan'
import { useI18n } from '@/i18n/context'
import { api } from '@/lib/api'

/** The last line of every page: what NetScan does, and how it is finding devices here. */
export default function Colophon() {
  const { t } = useI18n()
  const { data } = usePoll(api.capabilities, 60_000)
  const runtime = data?.runtime
  return (
    <footer className="mt-24 flex flex-wrap items-baseline justify-between gap-x-12 gap-y-2 px-gutter pb-8 text-xs text-muted-foreground sm:mt-32">
      <p>{t('heroTagline')}</p>
      {runtime && (
        <p data-tour="mode" title={runtime.privileged ? t('modeArpTitle') : t('modeSweepTitle')} className={runtime.privileged ? undefined : 'text-warn'}>
          {runtime.privileged ? t('modeArp') : t('modeSweep')} · ICMP {t('icmpBackend', runtime.icmp_backend)}
        </p>
      )}
    </footer>
  )
}
