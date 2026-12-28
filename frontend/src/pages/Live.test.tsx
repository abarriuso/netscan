import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import Live from './Live'
import { api } from '@/lib/api'
import type { LiveSnapshot } from '@/types'

// jsdom has no WebGL2, so the page shows its flat chart, as phones do under the 3D one.
beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  })
  vi.spyOn(api, 'uptime').mockReturnValue(new Promise(() => {}))
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('Live', () => {
  it('names the lines of the flat chart', async () => {
    const point = { t: '2026-01-01T00:00:00Z', latency_ms: 4, gateway_ms: 1, wan_ms: 9, wan_loss_pct: 0, online: 1, total: 1 }
    vi.spyOn(api, 'live').mockResolvedValue({ enabled: true, interval_s: 5, online: 1, total: 1, series: [point, point] } as unknown as LiveSnapshot)
    render(<Live />)
    for (const name of ['Local network', 'Gateway', 'Internet']) {
      expect(await screen.findByText(name, { selector: 'li' })).toBeInTheDocument()
    }
  })

  it('does not say it is starting when the API does not answer', async () => {
    vi.spyOn(api, 'live').mockRejectedValue(new Error('down'))
    render(<Live />)
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.queryByText(/starting the monitor/i)).not.toBeInTheDocument()
  })
})
