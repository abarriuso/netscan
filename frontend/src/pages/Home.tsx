import { lazy, Suspense, useCallback, useEffect, useState, type ComponentType } from 'react'
import { flushSync } from 'react-dom'
import { toast } from 'sonner'
import PageBoundary from '@/components/PageBoundary'
import TokenDialog from '@/components/TokenDialog'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent } from '@/components/ui/tabs'
import { useI18n } from '@/i18n/context'
import { api } from '@/lib/api'
import { logFront } from '@/lib/telemetry'
import { startTour, tourSeen, useTourOpen } from '@/lib/tour'
import Colophon from '@/sections/Colophon'
import Header from '@/sections/Header'

export interface PageProps {
  /** Goes up when a scan ends: time to ask for everything again. */
  refreshKey: number
}

// Every page is its own chunk: the shell paints first, the open page follows,
// and the rest load once the browser is idle so that changing tab is instant.
const LOAD = {
  live: () => import('./Live'),
  resumen: () => import('./Overview'),
  dispositivos: () => import('./Devices'),
  mapa: () => import('./Map'),
  seguridad: () => import('./Security'),
  analitica: () => import('./Analytics'),
  herramientas: () => import('./Tools'),
  integraciones: () => import('./Integrations'),
  sistema: () => import('./System'),
} satisfies Record<string, () => Promise<{ default: ComponentType<PageProps> }>>

const TABS = [
  { value: 'live', labelKey: 'tabLive', Page: lazy(LOAD.live) },
  { value: 'resumen', labelKey: 'tabOverview', Page: lazy(LOAD.resumen) },
  { value: 'dispositivos', labelKey: 'tabDevices', Page: lazy(LOAD.dispositivos) },
  { value: 'mapa', labelKey: 'tabMap', Page: lazy(LOAD.mapa) },
  { value: 'seguridad', labelKey: 'tabSecurity', Page: lazy(LOAD.seguridad) },
  { value: 'analitica', labelKey: 'tabAnalytics', Page: lazy(LOAD.analitica) },
  { value: 'herramientas', labelKey: 'tabTools', Page: lazy(LOAD.herramientas) },
  { value: 'integraciones', labelKey: 'tabIntegrations', Page: lazy(LOAD.integraciones) },
  { value: 'sistema', labelKey: 'tabSystem', Page: lazy(LOAD.sistema) },
] as const

const TerminalDock = lazy(() => import('@/sections/TerminalDock'))
const DeviceDetailHost = lazy(() => import('@/sections/DeviceDetailDialog'))
const Tour = lazy(() => import('@/sections/Tour'))

const TAB_KEY = 'netscan_tab'

/** The page open last time; Live if there is none or it no longer exists. */
function savedTab(): string {
  try {
    const saved = localStorage.getItem(TAB_KEY)
    if (TABS.some((t) => t.value === saved)) return saved!
  } catch {
    /* storage disabled */
  }
  return 'live'
}

/** Run a state change as a view transition where the browser has them. */
function transition(change: () => void) {
  const apply = () => {
    flushSync(change)
    window.scrollTo(0, 0)
  }
  if (!document.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return apply()
  const { ready, finished } = document.startViewTransition(apply)
  // The next click may interrupt it, which rejects these: harmless.
  for (const p of [ready, finished]) p.catch(() => {})
}

export default function Home() {
  const { t } = useI18n()
  const [refreshKey, setRefreshKey] = useState(0)
  const refresh = useCallback(() => setRefreshKey((k) => k + 1), [])

  const [tab, setTab] = useState(savedTab)
  const goTo = useCallback((next: string) => {
    transition(() => setTab(next))
    logFront('ui', `tab → ${next}`, 'debug')
    try {
      localStorage.setItem(TAB_KEY, next)
    } catch {
      /* storage disabled: the tab just won't be remembered */
    }
  }, [])

  useEffect(() => {
    const preload = () => Object.values(LOAD).forEach((load) => void load())
    if (!window.requestIdleCallback) {
      const id = setTimeout(preload, 2000)
      return () => clearTimeout(id)
    }
    const id = window.requestIdleCallback(preload)
    return () => window.cancelIdleCallback(id)
  }, [])

  // First visit: open the guided tour once the shell has painted, unless a
  // dialog (the API token) is already asking for attention.
  const tourOpen = useTourOpen()
  useEffect(() => {
    if (tourSeen()) return
    const id = setTimeout(() => {
      if (!document.querySelector('[role="dialog"]')) startTour()
    }, 1200)
    return () => clearTimeout(id)
  }, [])
  const startFirstScan = useCallback(() => {
    api.startScan({}).catch((e: Error) => toast.error(t('toastScanStartFailed'), { description: e.message }))
  }, [t])

  return (
    <>
      <Tabs value={tab} onValueChange={goTo} className="min-h-screen gap-0 overflow-x-clip pb-dock">
        <Header tab={tab} tabs={TABS} onScanDone={refresh} onNavigate={goTo} />
        <main>
          {TABS.map(({ value, Page }) => (
            <TabsContent key={value} value={value} className="page outline-none">
              <PageBoundary>
                <Suspense fallback={<Skeleton className="mt-16 h-40 w-full max-w-xl" />}>
                  <Page refreshKey={refreshKey} />
                </Suspense>
              </PageBoundary>
            </TabsContent>
          ))}
        </main>
        <Colophon />
      </Tabs>

      <TokenDialog />
      <Suspense fallback={null}>
        <DeviceDetailHost />
        <TerminalDock />
        {tourOpen && <Tour onNavigate={goTo} onStartScan={startFirstScan} />}
      </Suspense>
    </>
  )
}
