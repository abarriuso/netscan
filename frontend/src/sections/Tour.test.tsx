import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import Tour from './Tour'
import { startTour, TOUR_KEY, tourSeen } from '@/lib/tour'

function next() {
  fireEvent.click(screen.getByRole('button', { name: /next|finish/i }))
}

describe('first-run tour', () => {
  it('is pending until finished or skipped', () => {
    expect(tourSeen()).toBe(false)
    startTour()
    localStorage.setItem(TOUR_KEY, 'done')
    expect(tourSeen()).toBe(true)
  })

  it('walks the steps, switching to each tab it explains', () => {
    const onNavigate = vi.fn()
    render(<Tour onNavigate={onNavigate} />)
    expect(screen.getByRole('heading', { name: 'Welcome to NetScan' })).toBeInTheDocument()
    expect(screen.getByText(/step 1 of 15/i)).toBeInTheDocument()

    next() // scan
    next() // mode
    next() // tabs
    expect(onNavigate).not.toHaveBeenCalled()
    next() // live
    expect(onNavigate).toHaveBeenLastCalledWith('live')
    expect(screen.getByText(/step 5 of 15/i)).toBeInTheDocument()
    next() // overview
    expect(onNavigate).toHaveBeenLastCalledWith('resumen')

    fireEvent.click(screen.getByRole('button', { name: /back/i }))
    expect(screen.getByRole('heading', { name: /^Live/ })).toBeInTheDocument()
  })

  it('arrow keys move, Escape skips and remembers it', () => {
    render(<Tour onNavigate={() => {}} />)
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(screen.getByRole('heading', { name: 'Run a scan' })).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'ArrowLeft' })
    expect(screen.getByRole('heading', { name: 'Welcome to NetScan' })).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(localStorage.getItem(TOUR_KEY)).toBe('skipped')
  })

  it('brings a target out of view into it, and the page back afterwards', async () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    const target = (tour: string, top: number) => {
      const el = document.body.appendChild(document.createElement('div'))
      el.dataset.tour = tour
      el.getBoundingClientRect = () => new DOMRect(0, top, 100, 20)
      el.getClientRects = () => [el.getBoundingClientRect()] as unknown as DOMRectList
      el.scrollIntoView = vi.fn()
      return el
    }
    const scan = target('scan', 10)
    const mode = target('mode', 5000)
    render(<Tour onNavigate={() => {}} />)
    next() // scan
    await vi.waitFor(() => expect(document.querySelector('.ring-primary')).toBeInTheDocument())
    next() // mode
    await vi.waitFor(() => expect(mode.scrollIntoView).toHaveBeenCalled())
    expect(scan.scrollIntoView).not.toHaveBeenCalled()

    scrollTo.mockClear()
    next() // tabs
    expect(scrollTo).toHaveBeenCalledWith(0, 0)
    scan.remove()
    mode.remove()
    scrollTo.mockRestore()
  })

  it('ends with the scan call to action and marks the tour done', () => {
    const onStartScan = vi.fn()
    render(<Tour onNavigate={() => {}} onStartScan={onStartScan} />)
    for (let i = 0; i < 14; i++) next()
    expect(screen.getByRole('heading', { name: 'Tutorial complete' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /quick scan now/i }))
    expect(onStartScan).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem(TOUR_KEY)).toBe('done')
  })
})
