import { useEffect, useRef } from 'react'
import { CircleHelp, KeyRound } from 'lucide-react'
import Logo from '@/components/Logo'
import { TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useStreamState } from '@/hooks/useFeed'
import { usePoll, useScanProgress } from '@/hooks/useNetscan'
import { useI18n, type TextKey } from '@/i18n/context'
import { api, requestTokenDialog } from '@/lib/api'
import { startTour } from '@/lib/tour'
import ScanMenu from './ScanMenu'
import ScanProgress from './ScanProgress'

/** The bar at the top: the pages, whether NetScan is answering, and the scan button. */
export default function Header({
  tab,
  tabs,
  onScanDone,
  onNavigate,
}: {
  tab: string
  tabs: readonly { value: string; labelKey: TextKey }[]
  onScanDone: () => void
  onNavigate: (tab: string) => void
}) {
  const { t, lang, setLang } = useI18n()
  const scan = useScanProgress()
  const strip = useRef<HTMLDivElement>(null)

  // Where the tabs do not all fit, keep the open one in the middle.
  useEffect(() => {
    const centre = () => {
      const list = strip.current
      const open = list?.querySelector<HTMLElement>('[data-state=active]')
      if (list && open) list.scrollLeft = open.offsetLeft - (list.clientWidth - open.offsetWidth) / 2
    }
    centre()
    // The web font makes the words wider when it arrives.
    document.fonts?.ready.then(centre)
  }, [tab, lang])

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-background/80 backdrop-blur-xl">
      <div className="flex flex-wrap items-center gap-x-1 px-gutter sm:gap-x-5 xl:h-bar xl:flex-nowrap xl:gap-x-8">
        <div className="flex h-12 items-center gap-3 xl:h-auto">
          <Logo size={24} />
          <span className="text-[0.9375rem] font-semibold tracking-tight max-sm:sr-only">NetScan</span>
        </div>

        <TabsList
          ref={strip}
          data-tour="tabs"
          aria-label={t('pages')}
          className="relative order-last -mx-gutter flex w-screen gap-x-6 overflow-x-auto px-gutter [scrollbar-width:none] xl:order-none xl:mx-0 xl:h-full xl:w-auto xl:grow xl:gap-x-5 xl:px-0 2xl:gap-x-7"
        >
          {tabs.map(({ value, labelKey }) => (
            <TabsTrigger
              key={value}
              value={value}
              data-tour={`tab-${value}`}
              className="relative flex h-10 shrink-0 items-center text-[0.8125rem] text-muted-foreground transition-colors hover:text-foreground data-[state=active]:text-foreground xl:h-full"
            >
              {t(labelKey)}
              {tab === value && <i className="nav-line absolute inset-x-0 bottom-0 h-[1.5px] bg-primary" />}
            </TabsTrigger>
          ))}
        </TabsList>

        <div className="ml-auto flex items-center sm:gap-1">
          <Connection />
          <button onClick={() => setLang(lang === 'en' ? 'es' : 'en')} title={t('switchToLabel')} aria-label={t('switchToLabel')} className="icon-button text-xs font-medium">
            {t('switchTo')}
          </button>
          <button onClick={startTour} title={t('tourReplay')} aria-label={t('tourReplay')} className="icon-button">
            <CircleHelp />
          </button>
          <button onClick={requestTokenDialog} title={t('apiToken')} aria-label={t('apiToken')} className="icon-button sm:mr-2">
            <KeyRound />
          </button>
          <ScanMenu scanning={scan.scanning} onScan={scan.startScan} />
        </div>
      </div>
      <ScanProgress {...scan} onScanDone={onScanDone} onShowLog={() => onNavigate('live')} />
    </header>
  )
}

/** Whether the backend answers, and how the page is being updated. */
function Connection() {
  const { t } = useI18n()
  const { error } = usePoll(api.capabilities, 60_000)
  const stream = useStreamState()
  const state = error ? 'offline' : stream
  const look = { live: 'text-primary', polling: 'text-warn', connecting: 'text-muted-foreground', offline: 'text-destructive' }[state]
  return (
    <span title={error ? t('apiDown') : t(`stream_${stream}`)} className="mr-2 flex items-center gap-2.5 text-xs">
      <i className={`h-1.5 w-1.5 rounded-full bg-current ${look} ${state === 'live' ? 'pulse-dot' : ''}`} />
      <span className={`max-sm:sr-only ${state === 'live' ? '' : look}`}>{t(`link_${state}`)}</span>
    </span>
  )
}
