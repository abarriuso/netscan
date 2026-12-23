import { useEffect, useRef } from 'react'
import { Activity, ChevronDown, CircleHelp, KeyRound, Play } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Kbd } from '@/components/ui/kbd'
import Logo from '@/components/Logo'
import { toast } from 'sonner'
import { usePoll, useScanProgress } from '@/hooks/useNetscan'
import { useLastBackLine, useStreamState } from '@/hooks/useFeed'
import { api, requestTokenDialog } from '@/lib/api'
import { fmtDuration } from '@/lib/format'
import { logFront } from '@/lib/telemetry'
import { startTour } from '@/lib/tour'
import type { ScanStage } from '@/types'
import { useI18n, type TextKey } from '@/i18n/context'

const STAGE_KEYS: Record<string, TextKey> = {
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

// Backend sources whose latest line is shown under the progress bar.
const SCAN_SOURCES = ['scan', 'discovery', 'mdns', 'ports', 'nmap', 'tool', 'http', 'tls', 'speed', 'vuln', 'dns']

interface ToolAction {
  stage?: ScanStage
  full?: boolean
  /** Tool names (nmap, nuclei…) are not translated; the rest use nameKey. */
  name?: string
  nameKey?: TextKey
  descKey: TextKey
  /** Key into capabilities.tools (or "mdns") that gates availability. */
  requires?: string
  shortcut?: string
}

const SCANS: ToolAction[] = [
  { full: false, nameKey: 'scanQuickName', descKey: 'scanQuickDesc', shortcut: 'R' },
  { full: true, nameKey: 'scanFullName', descKey: 'scanFullDesc', shortcut: 'F' },
]

const TOOLS: ToolAction[] = [
  { stage: 'arp', nameKey: 'toolArpName', descKey: 'toolArpDesc' },
  { stage: 'mdns', name: 'mDNS / Bonjour', descKey: 'toolMdnsDesc', requires: 'mdns' },
  { stage: 'nmap', name: 'nmap', descKey: 'toolNmapDesc', requires: 'nmap' },
  { stage: 'rustscan', name: 'rustscan', descKey: 'toolRustscanDesc', requires: 'rustscan' },
  { stage: 'nuclei', name: 'nuclei', descKey: 'toolNucleiDesc', requires: 'nuclei' },
  { stage: 'whatweb', name: 'whatweb', descKey: 'toolWhatwebDesc', requires: 'whatweb' },
  { stage: 'testssl', name: 'testssl.sh', descKey: 'toolTestsslDesc', requires: 'testssl' },
]

const fmtElapsed = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

export default function Header({ onScanDone, onNavigate }: { onScanDone: () => void; onNavigate?: (tab: string) => void }) {
  const { t, lang, setLang } = useI18n()
  const { progress, scanning, elapsed, wsConnected, startScan } = useScanProgress()
  const { data: caps, error: capsError } = usePoll(api.capabilities, 60000)
  const stream = useStreamState()
  const lastScanLine = useLastBackLine(SCAN_SOURCES)
  const apiUp = !capsError
  const isError = progress.stage.startsWith('error')
  const errorText = progress.error ?? progress.stage.replace(/^error:\s*/, '')
  const pct = progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0
  // A scan is running but the live socket is down: we're on the HTTP fallback
  // poll (slower updates). Tell the user instead of looking frozen/healthy.
  const degraded = scanning && !wsConnected && !isError
  // Linear ETA for the per-host stage (the long one), only once it has data.
  const eta =
    scanning && progress.stage === 'enrich' && progress.done > 0 && progress.total > progress.done && progress.elapsed_s
      ? (progress.elapsed_s / progress.done) * (progress.total - progress.done)
      : null

  // Toast once per stage change — not again when only the language changes.
  const toastedStage = useRef<string | null>(null)
  useEffect(() => {
    if (progress.stage === toastedStage.current) return
    const before = toastedStage.current
    toastedStage.current = progress.stage
    if (progress.stage === 'done') {
      // On page load the server reports the last scan as 'done': only a scan
      // seen running here is news.
      if (before === null || before === 'idle') return
      onScanDone()
      toast.success(t('scanDone'), { description: t('scanDoneDesc', fmtElapsed(elapsed)) })
    } else if (progress.stage.startsWith('error')) {
      toast.error(t('scanError'), { description: errorText, duration: 12000 })
    }
  }, [progress.stage, onScanDone, t, elapsed, errorText])

  const label = isError ? errorText : STAGE_KEYS[progress.stage] ? t(STAGE_KEYS[progress.stage]) : progress.stage

  const isAvailable = (requires?: string) => {
    if (!requires) return true
    if (requires === 'mdns') return caps?.capabilities.mdns ?? true
    return caps?.tools[requires]?.available ?? true
  }

  const run = (action: ToolAction) => {
    logFront('ui', `scan requested: ${action.stage ? `only ${action.stage}` : action.full ? 'full' : 'quick'}`)
    startScan({ full: action.full, only: action.stage })
  }
  const nameOf = (action: ToolAction) => (action.nameKey ? t(action.nameKey) : (action.name ?? ''))

  // R = quick scan, F = full scan (the menu advertised them; now they work).
  const runRef = useRef(run)
  useEffect(() => {
    runRef.current = run
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return
      if (document.querySelector('[role="dialog"]')) return
      const key = e.key.toLowerCase()
      if (key !== 'r' && key !== 'f') return
      if (scanning) {
        toast(t('scanAlreadyRunning'))
        return
      }
      e.preventDefault()
      runRef.current(SCANS[key === 'r' ? 0 : 1])
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [scanning, t])

  const runtime = caps?.runtime
  const connected = apiUp && stream !== 'offline'

  const iconBtn =
    'press flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground'

  return (
    <header className="flex min-h-[60px] flex-wrap items-center justify-between gap-x-6 gap-y-2 py-2.5">
      <div className="flex min-w-0 items-center gap-3">
        <Logo size={26} animated />
        <div className="flex items-baseline gap-2.5">
          <span className="text-[15px] font-semibold tracking-tight">NetScan</span>
          <span className="hidden text-xs text-muted-foreground lg:inline">{t('heroTagline')}</span>
        </div>
        {runtime && (
          <span
            data-tour="mode"
            title={runtime.privileged ? t('modeArpTitle') : t('modeSweepTitle')}
            className="ml-2 hidden items-center gap-1.5 text-xs text-muted-foreground md:flex"
          >
            <i className={`h-1.5 w-1.5 rounded-full ${runtime.privileged ? 'bg-primary' : 'bg-warn'}`} />
            {runtime.privileged ? t('modeArp') : t('modeSweep')}
            <span className="tabular-nums text-[11px] text-muted-foreground/80">ICMP {runtime.icmp_backend}</span>
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {(scanning || isError) && (
          <div className="flex w-[24rem] max-w-full flex-col gap-1">
            <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
              <span className="flex min-w-0 items-center gap-2">
                {isError ? (
                  <span className="truncate text-destructive" title={errorText}>
                    {t('scanFailedShort')}: {errorText}
                  </span>
                ) : (
                  <>
                    <Activity className="h-3.5 w-3.5 shrink-0 text-primary" />
                    <span className="truncate text-foreground">{label}</span>
                    {progress.total > 0 && (
                      <span className="shrink-0 tabular-nums">
                        {progress.done}/{progress.total}
                      </span>
                    )}
                  </>
                )}
              </span>
              {!isError && (
                <span className="flex shrink-0 items-center gap-2 tabular-nums">
                  {degraded && (
                    <span title={t('fallbackTitle')} className="text-warn">
                      fallback
                    </span>
                  )}
                  <span>{fmtElapsed(elapsed)}</span>
                  {eta != null && <span title="ETA">~{fmtDuration(eta)}</span>}
                  <span className="text-foreground">{pct}%</span>
                </span>
              )}
            </div>
            {scanning && lastScanLine && (
              <button
                onClick={() => onNavigate?.('live')}
                title={lastScanLine.msg}
                className="truncate text-left tabular-nums text-[11px] text-muted-foreground transition-colors hover:text-foreground"
              >
                <span className="text-primary/80">{lastScanLine.source}</span> {lastScanLine.msg}
              </button>
            )}
          </div>
        )}

        <span
          title={apiUp ? t(`stream_${stream}` as const) : t('apiDown')}
          className={`flex items-center gap-2 text-xs font-medium ${connected ? (stream === 'live' ? 'text-foreground' : 'text-warn') : 'text-destructive'}`}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${connected && stream === 'live' ? 'bg-primary text-primary' : 'bg-current'} ${connected ? 'pulse-dot' : ''}`} />
          {connected ? (stream === 'live' ? 'Live' : 'Polling') : 'Offline'}
        </span>

        <div className="flex items-center gap-0.5">
          <button
            onClick={() => setLang(lang === 'en' ? 'es' : 'en')}
            title={t('switchToLabel')}
            aria-label={t('switchToLabel')}
            lang={lang === 'en' ? 'es' : 'en'}
            className={`${iconBtn} w-auto px-2 text-xs font-medium`}
          >
            {t('switchTo')}
          </button>
          <button onClick={startTour} title={t('tourReplay')} aria-label={t('tourReplay')} className={iconBtn}>
            <CircleHelp className="h-4 w-4" />
          </button>
          <button onClick={requestTokenDialog} title={t('apiToken')} aria-label={t('apiToken')} className={iconBtn}>
            <KeyRound className="h-4 w-4" />
          </button>
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              data-tour="scan"
              disabled={scanning}
              className="press flex h-9 items-center gap-2 rounded-md bg-primary pl-3.5 pr-2.5 text-[13px] font-semibold text-primary-foreground transition-[filter] hover:brightness-110 disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              {scanning ? t('scanning') : t('runScan')}
              <ChevronDown className="h-3.5 w-3.5 opacity-70" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-96 rounded-lg border-white/10 bg-popover/95 p-1.5 text-foreground shadow-hard-lg backdrop-blur-xl">
            <DropdownMenuLabel className="px-2 text-xs font-normal text-muted-foreground">{t('menuScans')}</DropdownMenuLabel>
            {SCANS.map((action) => (
              <DropdownMenuItem key={action.nameKey ?? action.name} onSelect={() => run(action)} className="items-start gap-3 rounded-md py-2.5">
                <Play className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium">{nameOf(action)}</div>
                  <p className="mt-0.5 text-xs text-muted-foreground">{t(action.descKey)}</p>
                </div>
                {action.shortcut && (
                  <DropdownMenuShortcut>
                    <Kbd>{action.shortcut}</Kbd>
                  </DropdownMenuShortcut>
                )}
              </DropdownMenuItem>
            ))}

            <DropdownMenuSeparator className="bg-white/10" />
            <DropdownMenuLabel className="px-2 text-xs font-normal text-muted-foreground">{t('menuTools')}</DropdownMenuLabel>
            {TOOLS.map((action) => {
              const available = isAvailable(action.requires)
              return (
                <DropdownMenuItem
                  key={action.stage}
                  disabled={!available}
                  onSelect={() => run(action)}
                  className="items-start gap-3 rounded-md py-2.5"
                >
                  <Play className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <div className="min-w-0 flex-1">
                    <div className="tabular-nums text-[13px]">{nameOf(action)}</div>
                    <p className="mt-0.5 text-xs text-muted-foreground">{t(action.descKey)}</p>
                  </div>
                  {!available && (
                    <span className="shrink-0 rounded border border-white/10 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                      {t('notInstalled')}
                    </span>
                  )}
                </DropdownMenuItem>
              )
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* The scan's progress as a hairline of light along the bottom of the bar. */}
      {(scanning || isError) && (
        <div className="pointer-events-none absolute inset-x-0 bottom-[-1px] h-[2px] overflow-hidden" aria-hidden="true">
          <div
            className={`h-full transition-[width] duration-700 ease-out ${isError ? 'bg-destructive' : 'bg-primary'}`}
            style={{ width: `${isError ? 100 : Math.max(pct, 2)}%` }}
          />
        </div>
      )}
    </header>
  )
}
