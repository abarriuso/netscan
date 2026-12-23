import { useI18n } from '@/i18n/context'
import { NO_CONNECTION } from '@/lib/api'

/** Why there is nothing new to show, and a way to ask again without waiting for the next poll. */
export default function PanelError({ error, onRetry }: { error: string | null; onRetry?: () => void }) {
  const { t } = useI18n()
  if (!error) return null
  return (
    <p role="alert" className="mb-6 text-sm text-destructive">
      {error === NO_CONNECTION ? t('apiDown') : t('noApi', error)}
      {onRetry && (
        <button onClick={onRetry} className="ml-4 min-h-6 text-foreground underline underline-offset-4 hover:text-primary">
          {t('retry')}
        </button>
      )}
    </p>
  )
}
