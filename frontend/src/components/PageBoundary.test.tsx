import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import PageBoundary from './PageBoundary'

describe('PageBoundary', () => {
  afterEach(() => vi.restoreAllMocks())

  it('says what failed and lets the page try again', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    let broken = true
    const Page = () => {
      if (broken) throw new Error('bad answer')
      return <p>fine</p>
    }
    render(
      <PageBoundary>
        <Page />
      </PageBoundary>,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('bad answer')
    broken = false
    fireEvent.click(screen.getByRole('button'))
    expect(screen.getByText('fine')).toBeInTheDocument()
  })
})
