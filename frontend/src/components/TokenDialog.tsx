import { useEffect, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from '@/components/ui/dialog'
import { Field, Input } from '@/components/ui/input'
import { useI18n } from '@/i18n/context'
import { cancelAuth, hasToken, onAuthRequired, onTokenDialogRequested, submitToken } from '@/lib/api'

/** Asks for the API token: on its own when the server rejects a request with a
 *  401, or from the key button in the header to change the saved one. */
export default function TokenDialog() {
  const { t } = useI18n()
  const [reason, setReason] = useState<'required' | 'change' | null>(null)
  const [value, setValue] = useState('')
  const required = reason === 'required'

  useEffect(() => {
    const ask = (why: 'required' | 'change') => () => {
      setValue('')
      setReason(why)
    }
    const offs = [onAuthRequired(ask('required')), onTokenDialogRequested(ask('change'))]
    return () => offs.forEach((off) => off())
  }, [])

  const save = (e: FormEvent) => {
    e.preventDefault()
    submitToken(value.trim())
    setReason(null)
  }
  const dismiss = () => {
    if (required) cancelAuth()
    setReason(null)
  }

  return (
    <Dialog open={reason !== null} onOpenChange={(open) => !open && dismiss()}>
      <DialogContent>
        <form onSubmit={save}>
          <DialogTitle>{t('apiToken')}</DialogTitle>
          <DialogDescription>
            {t(!required ? 'tokenChange' : hasToken() ? 'tokenRejected' : 'tokenRequired')} {t('tokenWhereBefore')} <code className="text-foreground">/etc/netscan/netscan.env</code>{' '}
            {t('tokenWhereInside')} <code className="text-foreground">NETSCAN_API_TOKEN</code>).
          </DialogDescription>
          <Field label="Token" className="mt-6">
            <Input
              type="password"
              autoComplete="off"
              autoFocus
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder={hasToken() ? '••••••••••••••••' : t('tokenPlaceholder')}
              className="font-mono"
            />
          </Field>
          <DialogFooter>
            <Button look="quiet" onClick={dismiss}>
              {t(required ? 'notNow' : 'cancel')}
            </Button>
            <Button look="primary" type="submit" disabled={!value.trim()}>
              {t('save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
