import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from '@/components/ui/dialog'
import { Field, Input } from '@/components/ui/input'
import { useI18n, type TextKey } from '@/i18n/context'
import { api } from '@/lib/api'
import { SERVICE_NAME } from '@/lib/integrations'
import type { IntegrationKind, IntegrationSetting } from '@/types'

interface FieldSpec {
  key: string
  /** Product terms (Host, Token ID, API key, URL) stay as they are; the rest are translated. */
  label?: string
  labelKey?: TextKey
  type?: 'text' | 'password' | 'number' | 'checkbox'
  placeholder?: string
  default?: string | number | boolean
}

const KINDS: IntegrationKind[] = ['proxmox', 'truenas', 'adguard', 'pihole', 'custom']

const KIND_FIELDS: Record<IntegrationKind, FieldSpec[]> = {
  proxmox: [
    { key: 'host', label: 'Host', placeholder: '192.168.1.10' },
    { key: 'port', labelKey: 'fieldPort', type: 'number', default: 8006 },
    { key: 'token_id', label: 'Token ID', placeholder: 'root@pam!netscan' },
    { key: 'token_secret', labelKey: 'fieldTokenSecret', type: 'password' },
    { key: 'verify_ssl', labelKey: 'fieldVerifySsl', type: 'checkbox', default: false },
  ],
  truenas: [
    { key: 'host', label: 'Host', placeholder: '192.168.1.11' },
    { key: 'port', labelKey: 'fieldPort', type: 'number', default: 443 },
    { key: 'api_key', label: 'API key', type: 'password' },
    { key: 'use_ssl', labelKey: 'fieldUseHttps', type: 'checkbox', default: true },
    { key: 'verify_ssl', labelKey: 'fieldVerifySsl', type: 'checkbox', default: false },
  ],
  adguard: [
    { key: 'host', label: 'Host', placeholder: '192.168.1.15' },
    { key: 'port', labelKey: 'fieldPort', type: 'number', default: 80 },
    { key: 'username', labelKey: 'fieldUser' },
    { key: 'password', labelKey: 'fieldPassword', type: 'password' },
    { key: 'use_ssl', labelKey: 'fieldUseHttps', type: 'checkbox', default: false },
  ],
  pihole: [
    { key: 'host', label: 'Host', placeholder: '192.168.1.15' },
    { key: 'port', labelKey: 'fieldPort', type: 'number', default: 80 },
    { key: 'password', labelKey: 'fieldAdminPassword', type: 'password' },
    { key: 'use_ssl', labelKey: 'fieldUseHttps', type: 'checkbox', default: false },
  ],
  custom: [{ key: 'url', label: 'URL', placeholder: 'https://portainer.lan' }],
}

type FormValues = Record<string, string | number | boolean>

function defaultsFor(kind: IntegrationKind): FormValues {
  const values: FormValues = {}
  for (const f of KIND_FIELDS[kind]) values[f.key] = f.default ?? (f.type === 'checkbox' ? false : '')
  return values
}

interface Props {
  open: boolean
  /** The integration to change, or none to add one. Give each its own `key`. */
  editing?: IntegrationSetting | null
  onClose: () => void
  onSaved: () => void
}

/** Add an integration, or change one. */
export default function IntegrationFormDialog({ open, onClose, ...form }: Props) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <Form onClose={onClose} {...form} />
      </DialogContent>
    </Dialog>
  )
}

/** Mounted with the dialog, so it starts clean each time it opens. */
function Form({ editing, onClose, onSaved }: Omit<Props, 'open'>) {
  const { t } = useI18n()
  const [kind, setKind] = useState<IntegrationKind>(editing?.kind ?? 'custom')
  const [name, setName] = useState(editing?.name ?? '')
  const [values, setValues] = useState<FormValues>({ ...defaultsFor(kind), ...editing?.config })
  const [logo, setLogo] = useState<File | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const kindName = (k: IntegrationKind) => (k === 'custom' ? t('kindCustom') : SERVICE_NAME[k])
  const change = (key: string, value: string | number | boolean) => setValues((v) => ({ ...v, [key]: value }))

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return setError(t('nameRequired'))
    setSaving(true)
    setError(null)
    try {
      const id = editing?.id ?? (await api.createIntegration(kind, name, values)).id
      if (editing?.id !== undefined) await api.updateIntegration(editing.id, { name, config: values })
      if (kind === 'custom' && logo && id !== undefined) await api.uploadIntegrationLogo(id, logo)
      onSaved()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : t('saveFailed'))
      setSaving(false)
    }
  }

  return (
    <form onSubmit={save}>
      <DialogTitle>{t(editing ? 'editIntegration' : 'addIntegration')}</DialogTitle>
      <DialogDescription>{editing ? t('editDesc', kindName(editing.kind)) : t('addDesc')}</DialogDescription>

      <div className="mt-6 space-y-5">
        {!editing && (
          <div role="radiogroup" aria-label={t('type')} className="flex flex-wrap gap-x-5">
            {KINDS.map((k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={kind === k}
                onClick={() => {
                  setKind(k)
                  setValues(defaultsFor(k))
                }}
                className="word py-1.5 text-[0.8125rem]"
              >
                {kindName(k)}
              </button>
            ))}
          </div>
        )}
        <Field label={t('name')}>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('namePlaceholder')} />
        </Field>
        {KIND_FIELDS[kind].map((f) => {
          const label = f.labelKey ? t(f.labelKey) : f.label
          return f.type === 'checkbox' ? (
            <label key={f.key} className="flex min-h-6 items-center gap-3 text-[0.8125rem]">
              <input type="checkbox" checked={Boolean(values[f.key])} onChange={(e) => change(f.key, e.target.checked)} className="h-4 w-4 accent-primary" />
              {label}
            </label>
          ) : (
            <Field key={f.key} label={label}>
              <Input
                type={f.type ?? 'text'}
                autoComplete="off"
                placeholder={f.placeholder}
                value={String(values[f.key] ?? '')}
                onChange={(e) => change(f.key, f.type === 'number' ? Number(e.target.value) : e.target.value)}
              />
            </Field>
          )
        })}
        {kind === 'custom' && (
          <Field label={t('logoLabel')}>
            <input
              type="file"
              accept="image/png,image/svg+xml,image/jpeg,image/webp"
              onChange={(e) => setLogo(e.target.files?.[0] ?? null)}
              className="mt-2 block w-full text-xs text-muted-foreground file:mr-3 file:h-8 file:rounded-full file:border-0 file:bg-white/10 file:px-4 file:text-xs file:text-foreground"
            />
          </Field>
        )}
        {error && (
          <p role="alert" className="text-[0.8125rem] text-destructive">
            {error}
          </p>
        )}
      </div>

      <DialogFooter>
        <Button look="quiet" onClick={onClose}>
          {t('cancel')}
        </Button>
        <Button look="primary" type="submit" disabled={saving}>
          {t(saving ? 'saving' : 'save')}
        </Button>
      </DialogFooter>
    </form>
  )
}
