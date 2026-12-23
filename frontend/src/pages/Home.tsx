import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { Activity, BarChart3, LayoutDashboard, Network, Plug, Radio, Share2, ShieldAlert, Wrench } from 'lucide-react'
import TokenDialog from '@/components/TokenDialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import Header from '@/sections/Header'
import { Skeleton } from '@/components/ui/skeleton'
import { useI18n } from '@/i18n/context'
import { logFront } from '@/lib/telemetry'
import { api } from '@/lib/api'
import { startTour, tourSeen, useTourOpen } from '@/lib/tour'
import { toast } from 'sonner'

// Every tab is lazy-loaded: the initial bundle is the shell (header,
// terminal dock, token dialog) and each section arrives when its tab opens.
const StatCards = lazy(() => import('@/sections/StatCards'))
const NetworkSkyline = lazy(() => import('@/sections/NetworkSkyline'))
const DevicesTable = lazy(() => import('@/sections/DevicesTable'))
const AlertsFeed = lazy(() => import('@/sections/AlertsFeed'))
const CapabilitiesBar = lazy(() => import('@/sections/CapabilitiesBar'))
const SystemStatus = lazy(() => import('@/sections/SystemStatus'))
const LogConsole = lazy(() => import('@/sections/LogConsole'))
const TerminalDock = lazy(() => import('@/sections/TerminalDock'))
const LiveView = lazy(() => import('@/sections/LiveView'))
const AnalyticsPanel = lazy(() => import('@/sections/AnalyticsPanel'))
const PortMatrix = lazy(() => import('@/sections/PortMatrix'))
const TrendsPanel = lazy(() => import('@/sections/TrendsPanel'))
const ServicesPanel = lazy(() => import('@/sections/ServicesPanel'))
const Integrations = lazy(() => import('@/sections/Integrations'))
const NetworkMap = lazy(() => import('@/sections/NetworkMap'))
const SecurityPanel = lazy(() => import('@/sections/SecurityPanel'))
const Toolbox = lazy(() => import('@/sections/Toolbox'))
const DeviceDetailHost = lazy(() => import('@/sections/DeviceDetailDialog'))
const Tour = lazy(() => import('@/sections/Tour'))

const TABS = [
  { value: 'live', labelKey: 'tabLive', icon: Radio },
  { value: 'resumen', labelKey: 'tabOverview', icon: LayoutDashboard },
  { value: 'dispositivos', labelKey: 'tabDevices', icon: Network },
  { value: 'mapa', labelKey: 'tabMap', icon: Share2 },
  { value: 'seguridad', labelKey: 'tabSecurity', icon: ShieldAlert },
  { value: 'analitica', labelKey: 'tabAnalytics', icon: BarChart3 },
  { value: 'herramientas', labelKey: 'tabTools', icon: Wrench },
  { value: 'integraciones', labelKey: 'tabIntegrations', icon: Plug },
  { value: 'sistema', labelKey: 'tabSystem', icon: Activity },
] as const

const TAB_VALUES: readonly string[] = TABS.map((t) => t.value)

// Only the active tab's panel is mounted (Radix unmounts the rest), so only
// the visible section polls the API. The switch itself cross-fades through the
// View Transitions API (see ::view-transition-*(panel) in index.css).
const PANEL = 'space-y-10 outline-none [view-transition-name:panel]'

function PanelFallback() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-4 w-40 bg-white/[0.04]" />
      <Skeleton className="h-56 w-full bg-white/[0.03]" />
    </div>
  )
}

export default function Home() {
  const { t } = useI18n()
  // Bumped when a scan finishes so the mounted panels re-poll.
  const [refreshKey, setRefreshKey] = useState(0)
  const bump = useCallback(() => setRefreshKey((k) => k + 1), [])

  // Remember the last section across reloads (per-viewer convenience). A
  // stored value from an older version that no longer exists falls back to Live.
  const [tab, setTab] = useState(() => {
    try {
      const saved = localStorage.getItem('netscan_tab') || 'live'
      return TAB_VALUES.includes(saved) ? saved : 'live'
    } catch {
      return 'live'
    }
  })
  const onTab = useCallback((v: string) => {
    const apply = () => setTab(v)
    // Cross-fade where the browser can; switch instantly where it can't.
    const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown }
    if (doc.startViewTransition && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const vt = doc.startViewTransition(() => flushSync(apply)) as {
        ready?: Promise<void>
        finished?: Promise<void>
        updateCallbackDone?: Promise<void>
      }
      // A transition interrupted by the next click rejects these: harmless.
      for (const p of [vt.ready, vt.finished, vt.updateCallbackDone]) p?.catch(() => {})
    } else {
      apply()
    }
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior })
    logFront('ui', `tab → ${v}`, 'debug')
    try {
      localStorage.setItem('netscan_tab', v)
    } catch {
      /* private mode / storage disabled — the tab just won't persist */
    }
  }, [])

  // First visit: open the guided tour once the shell has painted — unless a
  // dialog (the API-token prompt) is already asking for attention.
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
    <div className="relative min-h-screen overflow-x-clip bg-background text-foreground">
      <TokenDialog />
      <div className="app-bg" aria-hidden="true" />

      <Tabs value={tab} onValueChange={onTab} className="relative z-10 gap-0">
        {/* The bar: brand and controls, then the sections as underlined words.
            It stays put while the page scrolls under it. */}
        <div className="sticky top-0 z-40 border-b border-white/[0.06] bg-background/70 backdrop-blur-xl backdrop-saturate-150">
          <div className="relative mx-auto max-w-[1560px] px-4 sm:px-8">
            <Header onScanDone={bump} onNavigate={onTab} />
            <TabsList
              data-tour="tabs"
              className="-mx-2 flex h-auto w-auto justify-start gap-0 overflow-x-auto rounded-none bg-transparent p-0 [scrollbar-width:none]"
            >
              {TABS.map(({ value, labelKey, icon: Icon }) => (
                <TabsTrigger
                  key={value}
                  value={value}
                  data-tour={`tab-${value}`}
                  className="nav-tab relative h-11 flex-none gap-2 rounded-none border-0 px-3 text-[13px] font-normal text-muted-foreground shadow-none transition-colors hover:text-foreground data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none dark:data-[state=active]:bg-transparent dark:data-[state=active]:border-transparent"
                >
                  <Icon className="h-[15px] w-[15px] opacity-70" />
                  {t(labelKey)}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
        </div>

        <main className="mx-auto w-full max-w-[1560px] px-4 pb-24 pt-8 sm:px-8">
          <TabsContent value="live" className={PANEL}>
            <Suspense fallback={<PanelFallback />}>
              <LiveView />
            </Suspense>
          </TabsContent>

          <TabsContent value="resumen" className={PANEL}>
            <Suspense fallback={<PanelFallback />}>
              <StatCards refreshKey={refreshKey} />
              <NetworkSkyline refreshKey={refreshKey} />
              <div className="grid gap-10 xl:grid-cols-[1.35fr_1fr]">
                <SystemStatus />
                <AlertsFeed refreshKey={refreshKey} />
              </div>
            </Suspense>
          </TabsContent>

          <TabsContent value="dispositivos" className={PANEL}>
            <Suspense fallback={<PanelFallback />}>
              <DevicesTable refreshKey={refreshKey} />
            </Suspense>
          </TabsContent>

          <TabsContent value="mapa" className={PANEL}>
            <Suspense fallback={<PanelFallback />}>
              <NetworkMap />
            </Suspense>
          </TabsContent>

          <TabsContent value="seguridad" className={PANEL}>
            <Suspense fallback={<PanelFallback />}>
              <SecurityPanel />
            </Suspense>
          </TabsContent>

          <TabsContent value="analitica" className={PANEL}>
            <Suspense fallback={<PanelFallback />}>
              <PortMatrix refreshKey={refreshKey} />
              <TrendsPanel refreshKey={refreshKey} />
              <AnalyticsPanel refreshKey={refreshKey} />
              <ServicesPanel refreshKey={refreshKey} />
            </Suspense>
          </TabsContent>

          <TabsContent value="herramientas" className={PANEL}>
            <Suspense fallback={<PanelFallback />}>
              <Toolbox />
            </Suspense>
          </TabsContent>

          <TabsContent value="integraciones" className={PANEL}>
            <Suspense fallback={<PanelFallback />}>
              <Integrations />
            </Suspense>
          </TabsContent>

          <TabsContent value="sistema" className={PANEL}>
            <Suspense fallback={<PanelFallback />}>
              <div className="grid gap-10 lg:grid-cols-2">
                <CapabilitiesBar />
                <LogConsole />
              </div>
            </Suspense>
          </TabsContent>
        </main>
      </Tabs>

      <Suspense fallback={null}>
        <DeviceDetailHost />
        <TerminalDock />
        {tourOpen && <Tour onNavigate={onTab} onStartScan={startFirstScan} />}
      </Suspense>
    </div>
  )
}
