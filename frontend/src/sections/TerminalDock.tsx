import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as KeyPress, type PointerEvent as Press } from 'react'
import { ChevronUp, CircleX, Download, Pause, Play, Search, Trash2, TriangleAlert } from 'lucide-react'
import { Kbd } from '@/components/ui/kbd'
import Segmented from '@/components/Segmented'
import { useEventStreamConnection, useMergedFeed, useStreamState } from '@/hooks/useFeed'
import { useI18n, type TextKey } from '@/i18n/context'
import { clearBack } from '@/lib/eventStream'
import { fmtClockMs, fmtNum } from '@/lib/format'
import { clearFront, logFront } from '@/lib/telemetry'
import type { FeedLevel, FeedLine } from '@/types'

// Source → filter group. Backend sources are the `source` field of
// netscan.events; frontend lines are grouped under "front" whatever their source.
const GROUPS: { key: string; label: TextKey; sources: string[] }[] = [
  { key: 'scan', label: 'termGroupScan', sources: ['scan', 'discovery', 'mdns', 'scheduler'] },
  { key: 'ports', label: 'termGroupPorts', sources: ['ports', 'nmap', 'tool'] },
  { key: 'web', label: 'termGroupWeb', sources: ['http', 'tls', 'vuln'] },
  { key: 'net', label: 'termGroupNet', sources: ['dns', 'icmp', 'speed'] },
  { key: 'live', label: 'termGroupLive', sources: ['live'] },
  { key: 'api', label: 'termGroupApi', sources: ['api'] },
  { key: 'alerts', label: 'termGroupAlerts', sources: ['alert', 'security'] },
  { key: 'tools', label: 'termGroupTools', sources: ['toolbox'] },
  { key: 'logs', label: 'termGroupLogs', sources: ['log', 'system', 'integration', 'stream'] },
]

const LEVELS: readonly FeedLevel[] = ['debug', 'info', 'warning', 'error']
const LEVEL_TEXT: Record<FeedLevel, string> = {
  debug: 'text-muted-foreground',
  info: 'text-foreground',
  warning: 'text-warn',
  error: 'text-destructive',
}
const MAX_RENDER = 800
const HEIGHT_KEY = 'netscan_term_h'
const OPEN_KEY = 'netscan_term_open'

const clampHeight = (h: number) => Math.min(Math.max(160, h), Math.round(window.innerHeight * 0.85))

function remember(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* storage disabled: it just won't be remembered */
  }
}

function recall(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function groupOf(line: FeedLine): string {
  if (line.origin === 'front') return 'front'
  return GROUPS.find((g) => g.sources.includes(line.source))?.key ?? 'logs'
}

function matcher(query: string): ((s: string) => boolean) | null {
  const q = query.trim()
  if (!q) return null
  const re = /^\/(.+)\/([a-z]*)$/.exec(q)
  if (re) {
    try {
      const rx = new RegExp(re[1], re[2].includes('i') ? re[2] : `${re[2]}i`)
      return (s) => rx.test(s)
    } catch {
      return null
    }
  }
  const lower = q.toLowerCase()
  return (s) => s.toLowerCase().includes(lower)
}

/** What is on screen, one event per line, ready to save. */
function save(lines: readonly FeedLine[]) {
  const text = lines
    .map((l) => [new Date(l.t).toISOString(), l.origin === 'back' ? 'BE' : 'FE', l.source, l.level, l.msg, ...(l.data ? [JSON.stringify(l.data)] : [])].join('\t'))
    .join('\n')
  const url = URL.createObjectURL(new Blob([`${text}\n`], { type: 'text/plain;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `netscan-terminal-${new Date().toISOString().replace(/[:.]/g, '-')}.log`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  logFront('ui', `terminal exported: ${lines.length} lines`)
}

/** Docked at the bottom: the live stream of everything NetScan does. Backend
 *  events (scan stages, every probe, external commands, monitor ticks, API calls
 *  as the server sees them) merged with the browser's own activity (requests,
 *  WebSocket state, errors). The backquote key opens and closes it. */
export default function TerminalDock() {
  const { t } = useI18n()
  useEventStreamConnection()
  const feed = useMergedFeed()
  const stream = useStreamState()
  const [open, setOpen] = useState(() => recall(OPEN_KEY) === '1')
  const [height, setHeight] = useState(() => clampHeight(Number(recall(HEIGHT_KEY)) || 320))

  const toggle = useCallback(() => setOpen((o) => !o), [])
  useEffect(() => remember(OPEN_KEY, open ? '1' : '0'), [open])
  useEffect(() => remember(HEIGHT_KEY, String(height)), [height])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (el?.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el?.tagName ?? '')) return
      if (e.key !== '`' && e.key !== 'º') return
      e.preventDefault()
      toggle()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggle])

  const count = useMemo(() => {
    const n = { back: 0, front: 0, warning: 0, error: 0 }
    for (const l of feed) {
      n[l.origin]++
      if (l.level === 'warning' || l.level === 'error') n[l.level]++
    }
    return n
  }, [feed])
  const last = useMemo(() => feed.filter((l) => l.level !== 'debug').at(-1) ?? feed.at(-1), [feed])
  const dot = { live: 'bg-primary', polling: 'bg-warn', offline: 'bg-destructive', connecting: 'bg-muted-foreground' }[stream]

  return (
    <>
      {open && <div aria-hidden style={{ height }} />}
      <section data-tour="terminal" aria-label={t('termTitle')} className="fixed inset-x-0 bottom-0 z-40 border-t border-white/[0.08] bg-background/95 text-xs backdrop-blur-xl">
        {open && <Resizer height={height} onResize={setHeight} />}
        <div className="flex h-dock items-center gap-4 px-gutter">
          <button onClick={toggle} aria-expanded={open} className="flex h-full shrink-0 items-center gap-2 text-[0.8125rem] hover:text-primary">
            <ChevronUp className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
            {t('termTitle')}
          </button>
          <span title={t(`stream_${stream}`)} className="flex shrink-0 items-center gap-2 text-muted-foreground">
            <i className={`h-1.5 w-1.5 rounded-full ${dot}`} />
            <span className="max-sm:sr-only">{t(`link_${stream}`)}</span>
          </span>
          <Rate feed={feed} back={count.back} front={count.front} />
          <button onClick={toggle} title={last?.msg} className={`h-full min-w-0 flex-1 truncate text-left ${last ? LEVEL_TEXT[last.level] : 'text-muted-foreground'}`}>
            {last ? (
              <>
                <span className="mr-2 text-muted-foreground">{last.source}</span>
                {last.msg}
              </>
            ) : (
              t('termEmpty')
            )}
          </button>
          {count.warning > 0 && (
            <span className="flex shrink-0 items-center gap-1.5 tabular-nums text-warn" title={t('level', 'warning')}>
              <TriangleAlert className="h-3.5 w-3.5" aria-hidden /> {count.warning}
            </span>
          )}
          {count.error > 0 && (
            <span className="flex shrink-0 items-center gap-1.5 tabular-nums text-destructive" title={t('level', 'error')}>
              <CircleX className="h-3.5 w-3.5" aria-hidden /> {count.error}
            </span>
          )}
          <Kbd title={t('termHotkey')}>
            `
          </Kbd>
        </div>
        {open && <Log feed={feed} height={height} />}
      </section>
    </>
  )
}

/** The top edge: drag it, or use the arrow keys on it. */
function Resizer({ height, onResize }: { height: number; onResize: (h: number) => void }) {
  const { t } = useI18n()
  const onMove = (e: Press) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) onResize(clampHeight(window.innerHeight - e.clientY))
  }
  const onKey = (e: KeyPress) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
    e.preventDefault()
    onResize(clampHeight(height + (e.key === 'ArrowUp' ? 32 : -32)))
  }
  return (
    <div
      role="separator"
      aria-orientation="horizontal"
      aria-label={t('termResize')}
      aria-valuenow={height}
      tabIndex={0}
      onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={onMove}
      onKeyDown={onKey}
      className="absolute inset-x-0 -top-1.5 h-3 cursor-ns-resize touch-none focus-visible:outline-offset-0"
    />
  )
}

/** How many lines there are of each side, and how fast they come. */
function Rate({ feed, back, front }: { feed: FeedLine[]; back: number; front: number }) {
  const { t } = useI18n()
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 5000)
    return () => clearInterval(id)
  }, [])
  const perMinute = useMemo(() => feed.filter((l) => now - l.t < 60_000).length, [feed, now])
  return (
    <span className="hidden shrink-0 tabular-nums text-muted-foreground xl:inline">
      {[t('termCounts', fmtNum(back), fmtNum(front)), t('termRate', perMinute)].join(' · ')}
    </span>
  )
}

/** The lines, and what chooses which ones to see. */
function Log({ feed, height }: { feed: FeedLine[]; height: number }) {
  const { t } = useI18n()
  const [groups, setGroups] = useState<ReadonlySet<string>>(new Set())
  const [level, setLevel] = useState<FeedLevel>('debug')
  const [query, setQuery] = useState('')
  /** What the feed held when it was paused. */
  const [paused, setPaused] = useState<FeedLine[] | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const follow = useRef(true)

  const lines = useMemo(() => {
    const matches = matcher(query)
    const min = LEVELS.indexOf(level)
    return (paused ?? feed)
      .filter((l) => LEVELS.indexOf(l.level) >= min && (!groups.size || groups.has(groupOf(l))) && (!matches || matches(`${l.source} ${l.msg}`)))
      .slice(-MAX_RENDER)
  }, [feed, paused, level, groups, query])

  useEffect(() => {
    if (box.current && follow.current) box.current.scrollTop = box.current.scrollHeight
  }, [lines, height])

  const toggleGroup = (key: string) =>
    setGroups((g) => {
      const next = new Set(g)
      if (!next.delete(key)) next.add(key)
      return next
    })
  const clear = () => {
    clearBack()
    clearFront()
    setPaused(null)
  }
  const missed = paused ? feed.length - paused.length : 0

  return (
    <div style={{ height }} className="flex flex-col border-t border-white/[0.08]">
      <div className="flex flex-wrap items-center gap-x-8 gap-y-1 px-gutter py-1.5">
        <div role="group" aria-label={t('termSources')} className="flex flex-wrap gap-x-4">
          <button aria-pressed={groups.size === 0} onClick={() => setGroups(new Set())} className="word py-1.5">
            {t('termGroupAll')}
          </button>
          {[...GROUPS, { key: 'front', label: 'termGroupFront' } as const].map((g) => (
            <button key={g.key} aria-pressed={groups.has(g.key)} onClick={() => toggleGroup(g.key)} className="word py-1.5">
              {t(g.label)}
            </button>
          ))}
        </div>
        <Segmented label={t('termLevel')} value={level} onChange={setLevel} options={LEVELS.map((l) => ({ value: l, label: <span className="text-xs">{t('levelFrom', l)}</span> }))} className="gap-x-4" />
        <div className="ml-auto flex min-w-0 items-center">
          <label className="mr-3 flex min-w-0 items-center gap-2 border-b border-white/20 focus-within:border-primary">
            <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('termSearch')} aria-label={t('termSearch')} className="h-7 w-48 min-w-0 bg-transparent outline-none placeholder:text-muted-foreground" />
          </label>
          {missed > 0 && <span className="mr-1 tabular-nums text-primary">{t('termNew', missed)}</span>}
          <button onClick={() => setPaused(paused ? null : feed)} title={t(paused ? 'termResume' : 'termPause')} aria-label={t(paused ? 'termResume' : 'termPause')} className="icon-button">
            {paused ? <Play /> : <Pause />}
          </button>
          <button onClick={clear} title={t('termClear')} aria-label={t('termClear')} className="icon-button">
            <Trash2 />
          </button>
          <button onClick={() => save(lines)} title={t('termDownload')} aria-label={t('termDownload')} className="icon-button">
            <Download />
          </button>
        </div>
      </div>
      <div
        ref={box}
        role="log"
        aria-live="off"
        aria-label={t('termTitle')}
        tabIndex={0}
        onScroll={({ currentTarget: el }) => {
          follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 32
        }}
        className="min-h-0 flex-1 overflow-y-auto pb-2 font-mono leading-[1.7]"
      >
        {lines.length === 0 && <p className="px-gutter py-3 text-muted-foreground">{t('termEmpty')}</p>}
        {lines.map((l) => (
          <Line key={l.id} line={l} />
        ))}
      </div>
    </div>
  )
}

function Line({ line }: { line: FeedLine }) {
  const { t } = useI18n()
  const text = (
    <>
      <span className="shrink-0 tabular-nums text-muted-foreground">{fmtClockMs(line.t)}</span>
      <span className="w-5 shrink-0 text-muted-foreground" title={t(line.origin === 'back' ? 'termBack' : 'termFront')}>
        {line.origin === 'back' ? 'BE' : 'FE'}
      </span>
      <span className="w-20 shrink-0 truncate text-muted-foreground max-sm:hidden">{line.source}</span>
      <span className={`min-w-0 flex-1 whitespace-pre-wrap break-words ${LEVEL_TEXT[line.level]}`}>{line.msg}</span>
    </>
  )
  if (!line.data || Object.keys(line.data).length === 0) return <p className="flex gap-3 px-gutter hover:bg-white/[0.03]">{text}</p>
  return (
    <details className="px-gutter hover:bg-white/[0.03]">
      <summary className="flex cursor-pointer list-none gap-3 [&::-webkit-details-marker]:hidden">
        {text}
        <span className="shrink-0 text-muted-foreground">{'{…}'}</span>
      </summary>
      <pre className="mb-2 mt-1 overflow-x-auto pl-36 text-muted-foreground">{JSON.stringify(line.data, null, 2)}</pre>
    </details>
  )
}
