import { toast } from 'sonner'
import { api } from './api'
import type { Translate } from '@/i18n/context'

/** Send a Wake-on-LAN magic packet and say how it went. */
export async function wakeDevice(mac: string, name: string, t: Translate): Promise<void> {
  try {
    const r = await api.wake(mac)
    toast(t('wolSent'), { description: `${name} · UDP ${r.broadcast ?? ''}:9` })
  } catch (e) {
    toast.error(t('wolFailed'), { description: (e as Error).message })
  }
}
