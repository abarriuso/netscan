import { Component, type ReactNode } from 'react'
import { useI18n } from '@/i18n/context'
import { logFront } from '@/lib/telemetry'

/** Keeps the failure of one page inside it: the rest of NetScan carries on. */
export default class PageBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error) {
    logFront('ui', `page failed: ${error.message}`, 'error')
  }

  render() {
    const { error } = this.state
    return error ? <Failed error={error} onRetry={() => this.setState({ error: null })} /> : this.props.children
  }
}

function Failed({ error, onRetry }: { error: Error; onRetry: () => void }) {
  const { t } = useI18n()
  return (
    <div role="alert" className="py-24">
      <h1 className="text-heading">{t('pageFailed')}</h1>
      <p className="mt-3 text-sm text-muted-foreground">{error.message}</p>
      <button onClick={onRetry} className="mt-6 min-h-6 text-sm underline underline-offset-4 hover:text-primary">
        {t('retry')}
      </button>
    </div>
  )
}
