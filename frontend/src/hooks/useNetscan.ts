import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { api, progressSocket, tokenRejected, waitForNewToken } from '@/lib/api'
import type { ScanProgress, ScanStage } from '@/types'
import { useI18n } from '@/i18n/context'

// The last answer of each getter, so a tab that opens again shows it at once
// (and its 3D scene can rearrange the previous one's blocks) while it refetches.
const lastAnswers = new WeakMap<() => Promise<unknown>, unknown>()

/** Poll an API getter on an interval; refreshKey forces an extra fetch. */
export function usePoll<T>(getter: () => Promise<T>, intervalMs = 10000, refreshKey = 0) {
  const [data, setData] = useState<T | null>(() => (lastAnswers.get(getter) as T | undefined) ?? null)
  const [error, setError] = useState<string | null>(null)
  // Keep the latest getter in a ref: inline lambdas change identity every
  // render and would otherwise reset the interval on each render.
  const getterRef = useRef(getter)
  useEffect(() => {
    getterRef.current = getter
  })

  const refresh = useCallback(() => {
    const ask = getterRef.current
    ask()
      .then((d) => {
        lastAnswers.set(ask, d)
        setData(d)
        setError(null)
      })
      .catch((e: Error) => setError(e.message))
  }, [])

  useEffect(() => {
    refresh()
    // Pause polling while the tab is hidden — background tabs shouldn't keep
    // hammering the API — and catch up immediately on becoming visible again.
    const id = setInterval(() => {
      if (!document.hidden) refresh()
    }, intervalMs)
    const onVisible = () => {
      if (!document.hidden) refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [refresh, intervalMs, refreshKey])

  return { data, error, refresh }
}

/** Live scan progress: WebSocket for low latency, plus an HTTP fallback poll
 *  while a scan runs so the UI keeps updating even if the socket never connects
 *  (a reverse proxy without WS upgrade, say) — a running scan must never look
 *  frozen. Also exposes elapsed seconds and fires start/failure toasts. */
export function useScanProgress() {
  const { t } = useI18n()
  const [progress, setProgress] = useState<ScanProgress>({ stage: 'idle', done: 0, total: 0 })
  const [scanning, setScanning] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  // Whether the progress WebSocket is currently open. When false during a scan
  // the UI is running on the HTTP fallback poll — surface that as a degraded
  // state instead of letting it look identical to a healthy live connection.
  const [wsConnected, setWsConnected] = useState(false)
  const wsRef = useRef<WebSocket | null>(null)
  const startRef = useRef<number>(0)

  const apply = useCallback((p: ScanProgress) => {
    setProgress(p)
    if (p.stage === 'done' || p.stage.startsWith('error')) setScanning(false)
    else if (p.stage !== 'idle') setScanning(true)
  }, [])

  useEffect(() => {
    let dead = false
    let retry: ReturnType<typeof setTimeout> | undefined
    const connect = () => {
      if (dead) return
      if (tokenRejected()) {
        // A handshake with a rejected token is one more failed login on the
        // server (every 3 s, it tripped the 429 limiter on its own).
        waitForNewToken().then(connect)
        return
      }
      const ws = progressSocket((p) => apply(p as ScanProgress))
      ws.onopen = () => {
        if (!dead) setWsConnected(true)
      }
      ws.onclose = () => {
        if (dead) return
        setWsConnected(false)
        retry = setTimeout(connect, 3000)
      }
      wsRef.current = ws
    }
    connect()
    return () => {
      dead = true
      if (retry) clearTimeout(retry)
      const ws = wsRef.current
      wsRef.current = null
      if (ws) {
        ws.onclose = null // no reconnect after unmount
        ws.close()
      }
    }
  }, [apply])

  // HTTP fallback while scanning.
  useEffect(() => {
    if (!scanning) return
    const id = setInterval(() => {
      api
        .scanProgress()
        .then((p) => apply(p as ScanProgress))
        .catch(() => {})
    }, 2000)
    return () => clearInterval(id)
  }, [scanning, apply])

  // Elapsed-time ticker (real progress feedback, not decoration).
  useEffect(() => {
    if (!scanning) return
    if (!startRef.current) startRef.current = Date.now()
    const id = setInterval(() => setElapsed(Math.floor((Date.now() - startRef.current) / 1000)), 1000)
    return () => clearInterval(id)
  }, [scanning])

  const startScan = useCallback(async (opts: { full?: boolean; only?: ScanStage } = {}) => {
    startRef.current = Date.now()
    setElapsed(0)
    setScanning(true)
    setProgress({ stage: opts.only ?? 'arp', done: 0, total: 0 })
    toast(
      opts.full ? t('toastFullStarted') : opts.only ? t('toastRunning', opts.only) : t('toastQuickStarted'),
      { description: t('toastProgressHint') },
    )
    try {
      await api.startScan(opts)
    } catch (e) {
      setScanning(false)
      toast.error(t('toastScanStartFailed'), { description: (e as Error).message })
    }
  }, [t])

  return { progress, scanning, elapsed, wsConnected, startScan }
}

/** Copy text to the clipboard and flash a short-lived "copied" flag per value.
 *  Tracks WHICH value was copied (`copied`) so a table of many copy targets can
 *  light up only the row that was clicked. The flag auto-clears after `resetMs`.
 *  Falls back to a hidden-textarea + execCommand when the async Clipboard API is
 *  unavailable (insecure origin / older browser). */
export function useCopyToClipboard(resetMs = 1200) {
  const [copied, setCopied] = useState<string | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => () => clearTimeout(timerRef.current), [])

  const copy = useCallback(
    async (text: string): Promise<boolean> => {
      let ok = false
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(text)
          ok = true
        } else {
          const ta = document.createElement('textarea')
          ta.value = text
          ta.style.position = 'fixed'
          ta.style.opacity = '0'
          document.body.appendChild(ta)
          ta.select()
          ok = document.execCommand('copy')
          document.body.removeChild(ta)
        }
      } catch {
        ok = false
      }
      if (ok) {
        setCopied(text)
        clearTimeout(timerRef.current)
        timerRef.current = setTimeout(() => setCopied(null), resetMs)
      }
      return ok
    },
    [resetMs],
  )

  return { copied, copy }
}
