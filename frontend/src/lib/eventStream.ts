// Backend event feed: one shared WebSocket to /ws/events for the whole app
// (terminal dock, header progress detail...). On connect it asks for
// everything after the last sequence number it has, so a reconnect never
// leaves a hole; while the socket is down it falls back to HTTP polling of
// /api/events and says so (state "polling").
import type { BusEvent, FeedLine } from '@/types'
import { logFront } from './telemetry'
import { markTokenRejected, tokenRejected, waitForNewToken } from './api'

export type StreamState = 'connecting' | 'live' | 'polling' | 'offline'

const CAPACITY = 5000
const BASE = import.meta.env.VITE_API_URL ?? ''

let lines: FeedLine[] = []
let lastSeq = 0
// How many times the server was seen to start again: its numbering restarts at
// 1, and the lines already on screen keep their ids.
let epoch = 0
let state: StreamState = 'connecting'
let ws: WebSocket | null = null
let refs = 0
let retryTimer: ReturnType<typeof setTimeout> | undefined
let pollTimer: ReturnType<typeof setInterval> | undefined
let backoff = 1000
// True while waiting for the user to provide a token: no WebSocket retries
// and no polling, otherwise every attempt is a failed auth on the server.
let authBlocked = false
const listeners = new Set<() => void>()
let scheduled = false

function notify() {
  if (scheduled) return
  scheduled = true
  queueMicrotask(() => {
    scheduled = false
    listeners.forEach((l) => l())
  })
}

function setState(next: StreamState) {
  if (state === next) return
  state = next
  notify()
}

export function toLine(e: BusEvent): FeedLine {
  const t = Date.parse(e.ts) // naive ISO = local time, which is what the server wrote
  return {
    id: epoch ? `be-${epoch}-${e.seq}` : `be-${e.seq}`,
    origin: 'back',
    seq: e.seq,
    t: Number.isFinite(t) ? t : Date.now(),
    ts: e.ts,
    level: e.level,
    source: e.source,
    msg: e.msg,
    data: e.data,
  }
}

function push(events: BusEvent[]) {
  const fresh = events.filter((e) => e.seq > lastSeq)
  if (!fresh.length) return
  lastSeq = fresh[fresh.length - 1].seq
  const next = lines.concat(fresh.map(toLine))
  lines = next.length > CAPACITY ? next.slice(next.length - CAPACITY) : next
  notify()
}

/** The server's newest number is behind ours only if it was restarted: start
 *  over with it, or every new event would be taken for an old one. */
function followServer(serverLast: unknown) {
  if (typeof serverLast !== 'number' || serverLast >= lastSeq) return
  lastSeq = 0
  epoch += 1
}

function gap(count: number) {
  if (count <= 0) return
  const now = Date.now()
  lines = lines.concat({
    id: `gap-${now}`,
    origin: 'front',
    t: now,
    ts: new Date(now).toISOString(),
    level: 'warning',
    source: 'stream',
    msg: `${count} backend events were dropped from the server buffer before they could be delivered`,
  })
  notify()
}

function authToken(): string {
  try {
    return localStorage.getItem('netscan_token') ?? ''
  } catch {
    return ''
  }
}

async function pollOnce() {
  if (tokenRejected()) {
    blockUntilAuth()
    return
  }
  try {
    const token = authToken()
    const resp = await fetch(`${BASE}/api/events?since=${lastSeq}&limit=1000`, {
      headers: token ? { 'X-API-Key': token } : {},
    })
    if (resp.status === 401) {
      markTokenRejected(token)
      // Not rejected after all if a new token was saved meanwhile: the next
      // poll or reconnect already carries it.
      if (tokenRejected()) blockUntilAuth()
      return
    }
    if (!resp.ok) {
      setState('offline')
      return
    }
    const body = (await resp.json()) as { events: BusEvent[]; last_seq?: number; dropped: number }
    followServer(body.last_seq)
    gap(body.dropped)
    push(body.events)
    if (state !== 'live') setState('polling')
  } catch {
    setState('offline')
  }
}

function blockUntilAuth() {
  if (authBlocked) return
  authBlocked = true
  stopPolling()
  clearTimeout(retryTimer)
  setState('offline')
  logFront('ws', 'event stream needs the API token — waiting for it before reconnecting', 'warning')
  // Only a saved token unblocks it: resuming when the dialog is dismissed
  // made the next failed poll reopen it straight away.
  waitForNewToken().then(() => {
    authBlocked = false
    backoff = 1000
    if (refs > 0) connect()
  })
}

function startPolling() {
  if (pollTimer || authBlocked) return
  pollOnce()
  pollTimer = setInterval(pollOnce, 2000)
}

function stopPolling() {
  if (pollTimer) clearInterval(pollTimer)
  pollTimer = undefined
}

function connect() {
  if (refs === 0 || authBlocked) return
  if (tokenRejected()) {
    blockUntilAuth()
    return
  }
  const proto = location.protocol === 'https:' ? 'wss' : 'ws'
  const host = BASE ? new URL(BASE).host : location.host
  const token = authToken()
  const qs = new URLSearchParams({ since: String(lastSeq) })
  if (token) qs.set('token', token)
  let socket: WebSocket
  try {
    socket = new WebSocket(`${proto}://${host}/ws/events?${qs}`)
  } catch {
    startPolling()
    scheduleReconnect()
    return
  }
  ws = socket
  socket.onopen = () => {
    backoff = 1000
    stopPolling()
    setState('live')
    logFront('ws', `event stream connected (${proto}://${host}/ws/events, resuming after seq ${lastSeq})`)
  }
  socket.onmessage = (ev) => {
    try {
      const data = JSON.parse(ev.data)
      if (data && data.type === 'hello') {
        followServer(data.last_seq)
        gap(data.dropped ?? 0)
        return
      }
      push([data as BusEvent])
    } catch {
      /* malformed frame — ignore */
    }
  }
  let opened = false
  socket.addEventListener('open', () => (opened = true))
  socket.onclose = (ev) => {
    if (ws !== socket) return
    ws = null
    if (refs === 0) return
    if (!opened) {
      // Handshake rejected (a bad/missing token shows up as 1006 here):
      // one HTTP poll tells a 401 apart from a server that is down.
      pollOnce().then(() => {
        if (!authBlocked) {
          setState('polling')
          startPolling()
          scheduleReconnect()
        }
      })
      return
    }
    logFront(
      'ws',
      `event stream closed (code ${ev.code}${ev.code === 4401 ? ' — bad token' : ''}); polling /api/events, retrying in ${Math.round(backoff / 1000)} s`,
      'warning',
    )
    setState('polling')
    startPolling()
    scheduleReconnect()
  }
}

function scheduleReconnect() {
  clearTimeout(retryTimer)
  retryTimer = setTimeout(connect, backoff)
  backoff = Math.min(backoff * 2, 15000)
}

/** Reference-counted: the socket lives while at least one consumer holds it. */
export function acquireEventStream(): () => void {
  refs += 1
  if (refs === 1) {
    setState('connecting')
    connect()
  }
  return () => {
    refs = Math.max(0, refs - 1)
    if (refs === 0) {
      clearTimeout(retryTimer)
      stopPolling()
      const s = ws
      ws = null
      s?.close()
    }
  }
}

export function subscribeBack(l: () => void): () => void {
  listeners.add(l)
  return () => listeners.delete(l)
}

export const backLines = () => lines
export const streamState = () => state

export function clearBack() {
  lines = []
  notify()
}
