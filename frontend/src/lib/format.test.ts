import { afterEach, describe, expect, it } from 'vitest'
import {
  availabilityTone,
  fmtAvailability,
  fmtBitRate,
  fmtByteRate,
  fmtBytes,
  fmtClockMs,
  fmtDuration,
  fmtMbps,
  fmtMs,
  fmtPct,
  fmtTick,
  fmtYearDay,
  rttTone,
  setFormatLocale,
} from './format'

/** Numbers and units are held together with non-breaking spaces. */
const text = (s: string) => s.replaceAll(' ', '\u00a0')

describe('unit formatting', () => {
  it('never renders missing data as zero', () => {
    for (const f of [fmtMs, fmtDuration, fmtBytes, fmtByteRate, fmtBitRate, fmtMbps, fmtPct, fmtAvailability]) {
      expect(f(null)).toBe('—')
      expect(f(undefined)).toBe('—')
      expect(f(Number.NaN)).toBe('—')
    }
  })

  it('milliseconds keep sub-ms precision on a LAN and switch to seconds late', () => {
    expect(fmtMs(0)).toBe(text('0.00 ms'))
    expect(fmtMs(0.412)).toBe(text('0.41 ms'))
    expect(fmtMs(3.66)).toBe(text('3.7 ms'))
    expect(fmtMs(125.4)).toBe(text('125 ms'))
    expect(fmtMs(2350)).toBe(text('2,350 ms'))
    expect(fmtMs(12_345)).toBe(text('12.35 s'))
  })

  it('durations show the two most significant units', () => {
    expect(fmtDuration(42)).toBe(text('42 s'))
    expect(fmtDuration(192)).toBe(text('3 min 12 s'))
    expect(fmtDuration(900)).toBe(text('15 min'))
    expect(fmtDuration(5 * 3600 + 3 * 60)).toBe(text('5 h 03 min'))
    expect(fmtDuration(2 * 86400 + 4 * 3600 + 59)).toBe(text('2 d 4 h'))
  })

  it('sizes use IEC (1024) prefixes', () => {
    expect(fmtBytes(512)).toBe(text('512 B'))
    expect(fmtBytes(1024)).toBe(text('1.00 KiB'))
    expect(fmtBytes(3.5 * 1024 * 1024)).toBe(text('3.50 MiB'))
    expect(fmtBytes(250 * 1024 ** 3)).toBe(text('250.0 GiB'))
  })

  it('never shows a full 1024 or 1000 of a smaller unit', () => {
    expect(fmtBytes(1024 ** 2 - 1)).toBe(text('1.00 MiB'))
    expect(fmtBytes(1023)).toBe(text('1,023 B'))
    expect(fmtBytes(1023.9 * 1024)).toBe(text('1,023.9 KiB'))
    expect(fmtBitRate(999_999)).toBe(text('1.00 Mbit/s'))
    expect(fmtBitRate(999_400)).toBe(text('999 kbit/s'))
  })

  it('rates are bits per second with SI (1000) prefixes', () => {
    expect(fmtBitRate(850)).toBe(text('850 bit/s'))
    expect(fmtBitRate(12_400)).toBe(text('12.4 kbit/s'))
    expect(fmtBitRate(940_000_000)).toBe(text('940 Mbit/s'))
    expect(fmtBitRate(2_500_000_000)).toBe(text('2.50 Gbit/s'))
    // 1 MB/s of payload = 8 Mbit/s on the wire counter
    expect(fmtByteRate(1_000_000)).toBe(text('8.00 Mbit/s'))
    expect(fmtMbps(941.2)).toBe(text('941 Mbit/s'))
  })

  it('availability gains decimals where they matter', () => {
    expect(fmtAvailability(100)).toBe(text('100 %'))
    expect(fmtAvailability(99.996)).toBe(text('100 %'))
    expect(fmtAvailability(99.95)).toBe(text('99.95 %'))
    expect(fmtAvailability(97.25)).toBe(text('97.3 %'))
    expect(fmtPct(33.333, 1)).toBe(text('33.3 %'))
  })

  it('tones follow the documented thresholds', () => {
    expect(availabilityTone(99.5)).toBe('ok')
    expect(availabilityTone(96)).toBe('warn')
    expect(availabilityTone(80)).toBe('bad')
    expect(availabilityTone(null)).toBe('none')
    expect(rttTone(0.4)).toBe('ok')
    expect(rttTone(12)).toBe('warn')
    expect(rttTone(60)).toBe('bad')
  })

  it('log clock keeps milliseconds', () => {
    const t = new Date(2026, 9, 24, 7, 5, 9, 42).getTime()
    expect(fmtClockMs(t)).toBe('07:05:09.042')
  })
})

describe('locale', () => {
  afterEach(() => setFormatLocale('en-GB'))

  it('writes numbers and dates as the language does', () => {
    setFormatLocale('es-ES')
    expect(fmtMs(3.66)).toBe(text('3,7 ms'))
    expect(fmtTick(4.05)).toBe('4,05')
    expect(fmtYearDay('2026-06-01T12:00:00Z')).toBe('01/06/2026')
    setFormatLocale('en-GB')
    expect(fmtMs(3.66)).toBe(text('3.7 ms'))
  })

  it('gives an axis only the decimals it needs', () => {
    expect([90, 4.5, 0.456].map(fmtTick)).toEqual(['90', '4.5', '0.46'])
  })
})
