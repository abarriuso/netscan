import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** A socket the test drives by hand. */
class FakeSocket extends EventTarget {
  static last: FakeSocket
  onopen: (() => void) | null = null
  onmessage: ((e: { data: string }) => void) | null = null
  onclose: ((e: { code: number }) => void) | null = null
  readonly url: string
  constructor(url: string) {
    super()
    this.url = url
    FakeSocket.last = this
  }
  open() {
    this.dispatchEvent(new Event('open'))
    this.onopen?.()
  }
  say(data: unknown) {
    this.onmessage?.({ data: JSON.stringify(data) })
  }
  drop() {
    this.onclose?.({ code: 1006 })
  }
  close() {}
}

const event = (seq: number, msg: string) => ({ seq, ts: '2026-12-31T10:00:00.000', level: 'info', source: 'live', msg })

let stream: typeof import('./eventStream')
let release: () => void

beforeEach(async () => {
  vi.useFakeTimers()
  vi.resetModules()
  vi.stubGlobal('WebSocket', FakeSocket)
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('down')))
  stream = await import('./eventStream')
  release = stream.acquireEventStream()
})

afterEach(() => {
  release()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const shown = () => stream.backLines().map((l) => l.msg)

describe('event stream', () => {
  it('asks a reconnect for what came after the last event, and does not repeat any', async () => {
    FakeSocket.last.open()
    FakeSocket.last.say({ type: 'hello', last_seq: 1, dropped: 0 })
    FakeSocket.last.say(event(1, 'a'))
    FakeSocket.last.say(event(1, 'a'))
    FakeSocket.last.drop()
    await vi.advanceTimersByTimeAsync(1100)
    expect(FakeSocket.last.url).toContain('since=1')
    expect(shown()).toEqual(['a'])
  })

  it('keeps showing events after the server restarts and counts from 1 again', () => {
    FakeSocket.last.open()
    FakeSocket.last.say({ type: 'hello', last_seq: 5000, dropped: 0 })
    FakeSocket.last.say(event(5000, 'before'))
    FakeSocket.last.say({ type: 'hello', last_seq: 1, dropped: 0 })
    FakeSocket.last.say(event(1, 'after'))
    FakeSocket.last.say(event(2, 'later'))
    expect(shown()).toEqual(['before', 'after', 'later'])
    const ids = stream.backLines().map((l) => l.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('follows a restart through polling too', async () => {
    FakeSocket.last.open()
    FakeSocket.last.say(event(300, 'before'))
    const body = { events: [event(1, 'after')], last_seq: 1, dropped: 0 }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => body }))
    FakeSocket.last.drop()
    await vi.advanceTimersByTimeAsync(10)
    expect(shown()).toEqual(['before', 'after'])
    expect(stream.streamState()).toBe('polling')
  })

  it('says how many events the server dropped', () => {
    FakeSocket.last.open()
    FakeSocket.last.say({ type: 'hello', last_seq: 40, dropped: 7 })
    expect(shown()).toEqual([expect.stringMatching(/^7 backend events/)])
  })
})
