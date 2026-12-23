import { useEffect, useRef } from 'react'
import { toast } from 'sonner'
import { useLastBackLine } from '@/hooks/useFeed'
import type { useScanProgress } from '@/hooks/useNetscan'
import { useI18n, type TextKey } from '@/i18n/context'
import { fmtDuration, fmtPct } from '@/lib/format'

const STAGES: Record<string, TextKey> = {
  idle: 'stage_idle',
  starting: 'stage_starting',
  arp: 'stage_arp',
  sweep: 'stage_sweep',
  mdns: 'stage_mdns',
  nmap: 'stage_nmap',
  rustscan: 'stage_rustscan',
  nuclei: 'stage_nuclei',
  whatweb: 'stage_whatweb',
  testssl: 'stage_testssl',
  enrich: 'stage_enrich',
  done: 'stage_done',
}

/** Backend sources whose last line says what the scan is doing. */
const SOURCES = ['scan', 'discovery', 'mdns', 'ports', 'nmap', 'tool', 'http', 'tls', 'speed', 'vuln', 'dns']

type Props = Omit<ReturnType<typeof useScanProgress>, 'startScan'> & { onScanDone: () => void; onShowLog: () => void }

/** While a scan runs, or after one fails: a line under the bar with the stage,
 *  the time and the last thing done, and the progress as a line of light. */
export default function ScanProgress({ progress, scanning, elapsed, wsConnected, onScanDone, onShowLog }: Props) {
  const { t } = useI18n()
  const lastLine = useLastBackLine(SOURCES)
  const { stage, done, total } = progress
  const failed = stage.startsWith('error')
  const error = progress.error ?? stage.replace(/^error:\s*/, '')
  const pct = total > 0 ? Math.round((done / total) * 100) : 0
  // Only the per-host stage is long and regular enough to predict its end.
  const left = scanning && stage === 'enrich' && done > 0 && progress.elapsed_s ? (progress.elapsed_s / done) * (total - done) : 0

  // Say it once per stage, not again when only the language changes. On page
  // load the server reports the last scan as "done": only one seen running
  // here is news.
  const said = useRef<string | null>(null)
  useEffect(() => {
    const before = said.current
    if (stage === before) return
    said.current = stage
    if (failed) toast.error(t('scanError'), { description: error, duration: 12_000 })
    else if (stage === 'done' && before !== null && before !== 'idle') {
      onScanDone()
      toast.success(t('scanDone'), { description: t('scanDoneDesc', fmtDuration(elapsed)) })
    }
  }, [stage, failed, error, elapsed, onScanDone, t])

  if (!scanning && !failed) return null
  return (
    <div role="status">
      <div className="flex items-baseline gap-x-6 gap-y-1 px-gutter py-2 text-xs text-muted-foreground max-sm:flex-wrap">
        {failed ? (
          <span className="text-destructive">
            {t('scanFailedShort')}: {error}
          </span>
        ) : (
          <>
            <span className="shrink-0 text-foreground">
              {STAGES[stage] ? t(STAGES[stage]) : stage}
              {total > 0 && <span className="ml-2 tabular-nums text-muted-foreground">{`${done} / ${total}`}</span>}
            </span>
            {lastLine && (
              <button onClick={onShowLog} title={lastLine.msg} className="min-w-0 truncate text-left hover:text-foreground">
                {lastLine.msg}
              </button>
            )}
            <span className="ml-auto flex shrink-0 gap-4 tabular-nums">
              {!wsConnected && (
                <span title={t('fallbackTitle')} className="text-warn">
                  {t('link_polling')}
                </span>
              )}
              <span>{fmtDuration(elapsed)}</span>
              {left > 0 && <span>{t('scanLeft', fmtDuration(left))}</span>}
              {total > 0 && <span className="text-foreground">{fmtPct(pct, 0)}</span>}
            </span>
          </>
        )}
      </div>
      <div className={`h-[2px] transition-[width] duration-700 ease-out ${failed ? 'bg-destructive' : 'bg-primary'}`} style={{ width: `${failed ? 100 : Math.max(pct, 2)}%` }} />
    </div>
  )
}
