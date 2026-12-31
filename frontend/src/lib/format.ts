// Unit formatting: one place, one convention for the whole dashboard.
//
//   time        → ms with precision by magnitude (LAN RTTs are sub-millisecond)
//   durations   → s / min / h / d, two most significant units
//   data sizes  → IEC binary prefixes (KiB, MiB, GiB: powers of 1024)
//   data rates  → SI decimal bits per second (kbit/s, Mbit/s: powers of 1000)
//   ratios      → percent with an explicit "%" and fixed decimals
//
// Numbers follow the page's language (4.2 / 4,2). A figure never parts from its
// unit at the end of a line, so the spaces in between are non-breaking. Missing
// data is "—", never a "0" that would be a lie.

export const DASH = '—'
const NB = '\u00a0'

let locale = 'en-GB'
const formatters = new Map<number, Intl.NumberFormat>()

/** Set by I18nProvider when the language changes. */
export function setFormatLocale(next: string) {
  locale = next
  formatters.clear()
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** A plain number with fixed decimals: 48,213 · 0.41 */
export function fmtNum(v: number | null | undefined, decimals = 0): string {
  if (!isNum(v)) return DASH
  let f = formatters.get(decimals)
  if (!f) {
    f = new Intl.NumberFormat(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
    formatters.set(decimals, f)
  }
  return f.format(v)
}

/** A value on an axis, with the decimals it has and no more: 90 · 4.05 */
export const fmtTick = (v: number) => fmtNum(v, (String(+v.toFixed(2)).split('.')[1] ?? '').length)

/** Milliseconds: 0.42 ms · 3.7 ms · 125 ms · 12.35 s */
export function fmtMs(ms: number | null | undefined): string {
  if (!isNum(ms)) return DASH
  if (ms >= 10_000) return `${fmtNum(ms / 1000, 2)}${NB}s`
  return `${fmtNum(ms, ms < 1 ? 2 : ms < 100 ? 1 : 0)}${NB}ms`
}

/** Seconds as a compact duration: 42 s · 3 min 12 s · 5 h 03 min · 2 d 4 h */
export function fmtDuration(seconds: number | null | undefined): string {
  if (!isNum(seconds)) return DASH
  const total = Math.max(0, Math.round(seconds))
  const [d, h, m, s] = [Math.floor(total / 86_400), Math.floor((total % 86_400) / 3600), Math.floor((total % 3600) / 60), total % 60]
  const parts =
    d > 0 ? [d, 'd', ...(h ? [h, 'h'] : [])] : h > 0 ? [h, 'h', ...(m ? [String(m).padStart(2, '0'), 'min'] : [])] : m > 0 ? [m, 'min', ...(s ? [s, 's'] : [])] : [s, 's']
  return parts.join(NB)
}

/** `slack`: how far below `base` a value already rounds up to it, so 1,023.99 KiB reads 1.00 MiB and not 1,024.0 KiB. */
function scaled(v: number, base: number, units: readonly string[], slack: number): { v: number; unit: string; step: number } {
  let step = 0
  while (Math.abs(v) >= base - slack && step < units.length - 1) {
    v /= base
    step++
  }
  return { v, unit: units[step], step }
}

/** Bytes with IEC prefixes: 512 B · 3.42 KiB · 12.0 MiB */
export function fmtBytes(bytes: number | null | undefined): string {
  if (!isNum(bytes)) return DASH
  const { v, unit, step } = scaled(bytes, 1024, ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB'], 0.05)
  return `${fmtNum(v, step === 0 ? 0 : v < 10 ? 2 : 1)}${NB}${unit}`
}

/** Bits per second (SI): 850 bit/s · 12.4 kbit/s · 940 Mbit/s · 2.50 Gbit/s */
export function fmtBitRate(bitsPerSec: number | null | undefined): string {
  if (!isNum(bitsPerSec)) return DASH
  const { v, unit, step } = scaled(bitsPerSec, 1000, ['bit/s', 'kbit/s', 'Mbit/s', 'Gbit/s', 'Tbit/s'], 0.5)
  return `${fmtNum(v, step === 0 || v >= 100 ? 0 : v < 10 ? 2 : 1)}${NB}${unit}`
}

/** A rate given in BYTES per second, shown in bits per second. */
export const fmtByteRate = (bytesPerSec: number | null | undefined) => fmtBitRate(isNum(bytesPerSec) ? bytesPerSec * 8 : null)

/** Mbit/s values coming from the API (already in 10^6 bit/s). */
export const fmtMbps = (mbps: number | null | undefined) => fmtBitRate(isNum(mbps) ? mbps * 1_000_000 : null)

/** Percent with fixed decimals: 14.7 % */
export const fmtPct = (pct: number | null | undefined, decimals = 1) => (isNum(pct) ? `${fmtNum(pct, Number.isInteger(pct) ? 0 : decimals)}${NB}%` : DASH)

/** Availability percent: more decimals near 100 %, where they matter (99.9 vs 99.99). */
export function fmtAvailability(pct: number | null | undefined): string {
  if (!isNum(pct)) return DASH
  return pct >= 99.995 ? fmtPct(100, 0) : fmtPct(pct, pct >= 99 ? 2 : 1)
}

/** Time since then, as a duration. */
export function fmtAgo(iso: string | null | undefined, now = Date.now()): string {
  const t = iso ? new Date(iso).getTime() : NaN
  return Number.isFinite(t) ? fmtDuration((now - t) / 1000) : DASH
}

const HM: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' }
const HMS: Intl.DateTimeFormatOptions = { ...HM, second: '2-digit' }
const DMHM: Intl.DateTimeFormatOptions = { day: '2-digit', month: '2-digit', ...HM }

function fmtDate(when: string | Date | null | undefined, options: Intl.DateTimeFormatOptions): string {
  const d = when ? new Date(when) : null
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleString(locale, options) : DASH
}

const isToday = (when: string | Date) => new Date(when).toDateString() === new Date().toDateString()

/** Wall-clock time: 16:05, or 16:05:18 with seconds. */
export const fmtTime = (when: string | Date | null | undefined, seconds = false) => fmtDate(when, seconds ? HMS : HM)

/** Day and time: 20/12, 16:05 */
export const fmtDay = (when: string | Date | null | undefined) => fmtDate(when, DMHM)

/** A day of any year: 20/12/2026 */
export const fmtYearDay = (when: string | null | undefined) => fmtDate(when, { day: '2-digit', month: '2-digit', year: 'numeric' })

/** The time with seconds if it was today, otherwise the day and time. */
export const fmtDateTime = (when: string | null | undefined) => fmtDate(when, when && isToday(when) ? HMS : DMHM)

/** A stretch of time: 16:00 – 16:30, with the day unless it was today. */
export function fmtSpan(startIso: string, seconds: number): string {
  const end = new Date(new Date(startIso).getTime() + seconds * 1000)
  return `${isToday(startIso) ? fmtTime(startIso) : fmtDay(startIso)} – ${fmtTime(end)}`
}

/** HH:MM:SS.mmm for log lines. */
export function fmtClockMs(epochMs: number): string {
  const d = new Date(epochMs)
  const p = (n: number, w = 2) => String(n).padStart(w, '0')
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`
}

export type Tone = 'ok' | 'warn' | 'bad' | 'none'

/** Text colour of a tone: only what needs attention is coloured. */
export const TONE_TEXT: Record<Tone, string> = { ok: '', warn: 'text-warn', bad: 'text-destructive', none: 'text-muted-foreground' }

/** How good an availability is (SLA-style thresholds). */
export function availabilityTone(pct: number | null | undefined): Tone {
  if (!isNum(pct)) return 'none'
  return pct >= 99 ? 'ok' : pct >= 95 ? 'warn' : 'bad'
}

/** How good a round-trip time is on a LAN. */
export function rttTone(ms: number | null | undefined): Tone {
  if (!isNum(ms)) return 'none'
  return ms < 5 ? 'ok' : ms < 30 ? 'warn' : 'bad'
}
