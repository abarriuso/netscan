import { useMemo } from 'react'
import { toast } from 'sonner'
import { useI18n } from '@/i18n/context'
import { api } from '@/lib/api'
import { DASH, fmtMs, fmtPct } from '@/lib/format'

/** What can be done to a device from anywhere in the dashboard. Each one says how
 *  it went and resolves to whether it worked. */
export function useDeviceActions() {
  const { t } = useI18n()
  return useMemo(() => {
    const attempt = async (failure: string, action: () => Promise<() => void>): Promise<boolean> => {
      try {
        const announce = await action()
        announce()
        return true
      } catch (e) {
        toast.error(failure, { description: (e as Error).message })
        return false
      }
    }
    return {
      /** Send a Wake-on-LAN magic packet. */
      wake: (mac: string, name: string) =>
        attempt(t('wolFailed'), async () => {
          const { broadcast } = await api.wake(mac)
          return () => toast(t('wolSent'), { description: broadcast ? `${name} · UDP ${broadcast}:9` : name })
        }),
      setTrusted: (mac: string, name: string, trusted: boolean) =>
        attempt(t('trustFailed'), async () => {
          await api.setTrusted(mac, trusted)
          return () => toast.success(trusted ? t('markedTrusted') : t('trustRemoved'), { description: name })
        }),
      /** Latency, jitter, loss and TCP time, measured now. */
      speedtest: (mac: string, name: string) =>
        attempt(t('speedtestFailed'), async () => {
          const { metrics: m } = await api.speedtest(mac)
          const latency = m.rtt_source ? `${fmtMs(m.latency_avg_ms)} (${m.rtt_source})` : fmtMs(m.latency_avg_ms)
          return () =>
            toast.success(t('speedtestDone'), {
              description: [name, latency, `${t('jitter')} ${fmtMs(m.jitter_ms)}`, `${t('loss')} ${fmtPct(m.packet_loss_pct)}`, `${t('quality')} ${m.quality ?? DASH}/100`].join(' · '),
            })
        }),
    }
  }, [t])
}
