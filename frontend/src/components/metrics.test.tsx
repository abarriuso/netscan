import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Bar, Figure, Meter, Quality, Quantity } from './metrics'

describe('Quantity', () => {
  it('keeps the whole text readable for screen readers while its digits roll', () => {
    const { container } = render(<Quantity rolling>29 / 31</Quantity>)
    expect(container.textContent).toContain('29 / 31')
  })
})

describe('Figure', () => {
  it('names its value', () => {
    render(
      <dl>
        <Figure label="Latency" value="3.7 ms" sub="p95 12 ms" />
      </dl>,
    )
    expect(screen.getByText('Latency').tagName).toBe('DT')
    expect(screen.getByText('p95 12 ms')).toBeInTheDocument()
  })
})

describe('Quality', () => {
  it('tells a missing score from a zero', () => {
    const { rerender } = render(<Quality score={null} />)
    expect(screen.getByText('—')).toBeInTheDocument()
    rerender(<Quality score={0} />)
    expect(screen.getByText('0')).toBeInTheDocument()
  })
})

describe('Meter', () => {
  it('shows its label and value', () => {
    render(<Meter percent={40} label="CPU" value="40%" />)
    expect(screen.getByText('CPU')).toBeInTheDocument()
    expect(screen.getByText('40%')).toBeInTheDocument()
  })

  it.each([
    [60, 'bg-primary'],
    [80, 'bg-warn'],
    [95, 'bg-destructive'],
  ])('at %i%% it is %s', (percent, colour) => {
    const { container } = render(<Meter percent={percent} />)
    expect(container.querySelector(`.${colour}`)).toHaveStyle({ width: `${percent}%` })
  })
})

describe('Bar', () => {
  it('fills the share it is given', () => {
    const { container } = render(<Bar percent={25} className="bg-warn" />)
    expect(container.querySelector('.bg-warn')).toHaveStyle({ width: '25%' })
  })
})
