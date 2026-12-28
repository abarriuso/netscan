import { useCallback, useEffect } from 'react'
import { ChevronDown } from 'lucide-react'
import { toast } from 'sonner'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Kbd } from '@/components/ui/kbd'
import { usePoll } from '@/hooks/useNetscan'
import { useI18n, type TextKey } from '@/i18n/context'
import { api } from '@/lib/api'
import { logFront } from '@/lib/telemetry'
import type { ScanStage } from '@/types'

const SCANS = [
  { full: false, nameKey: 'scanQuickName', descKey: 'scanQuickDesc', key: 'R' },
  { full: true, nameKey: 'scanFullName', descKey: 'scanFullDesc', key: 'F' },
] as const

const TOOLS: readonly { stage: ScanStage; name?: string; nameKey?: TextKey; descKey: TextKey }[] = [
  { stage: 'arp', nameKey: 'toolArpName', descKey: 'toolArpDesc' },
  { stage: 'mdns', name: 'mDNS / Bonjour', descKey: 'toolMdnsDesc' },
  { stage: 'nmap', name: 'nmap', descKey: 'toolNmapDesc' },
  { stage: 'rustscan', name: 'RustScan', descKey: 'toolRustscanDesc' },
  { stage: 'nuclei', name: 'nuclei', descKey: 'toolNucleiDesc' },
  { stage: 'whatweb', name: 'WhatWeb', descKey: 'toolWhatwebDesc' },
  { stage: 'testssl', name: 'testssl.sh', descKey: 'toolTestsslDesc' },
]

const isTyping = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))

/** The scan button: the two scans (also on the R and F keys) and each tool on its own. */
export default function ScanMenu({ scanning, onScan }: { scanning: boolean; onScan: (o: { full?: boolean; only?: ScanStage }) => void }) {
  const { t } = useI18n()
  const { data: caps } = usePoll(api.capabilities, 60_000)

  const installed = (stage: ScanStage) =>
    stage === 'arp' || (stage === 'mdns' ? caps?.capabilities.mdns : caps?.tools[stage]?.available) !== false

  const run = useCallback(
    (options: { full?: boolean; only?: ScanStage }) => {
      logFront('ui', `scan requested: ${options.only ? `only ${options.only}` : options.full ? 'full' : 'quick'}`)
      onScan(options)
    },
    [onScan],
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const scan = SCANS.find((s) => s.key === e.key.toUpperCase())
      if (!scan || e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target) || document.querySelector('[role="dialog"]')) return
      e.preventDefault()
      if (scanning) toast(t('scanAlreadyRunning'))
      else run({ full: scan.full })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [scanning, run, t])

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          data-tour="scan"
          disabled={scanning}
          className="press flex h-8 items-center gap-2 rounded-full bg-primary pl-4 pr-3 text-[0.8125rem] font-medium text-primary-foreground hover:brightness-110 disabled:opacity-60"
        >
          {scanning ? t('scanning') : t('runScan')}
          <ChevronDown className={`h-3.5 w-3.5 ${scanning ? 'max-sm:hidden' : ''}`} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[min(26rem,calc(100vw-2rem))] p-2">
        <DropdownMenuLabel>{t('menuScans')}</DropdownMenuLabel>
        {SCANS.map((s) => (
          <DropdownMenuItem key={s.key} onSelect={() => run({ full: s.full })}>
            <span className="min-w-0 grow">
              <span className="block text-sm">{t(s.nameKey)}</span>
              <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{t(s.descKey)}</span>
            </span>
            <Kbd>{s.key}</Kbd>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuLabel>{t('menuTools')}</DropdownMenuLabel>
        {TOOLS.map((tool) => {
          const ready = installed(tool.stage)
          return (
            <DropdownMenuItem key={tool.stage} disabled={!ready} onSelect={() => run({ only: tool.stage })}>
              <span className="min-w-0 grow">
                <span className="flex justify-between gap-4 text-sm">
                  {tool.nameKey ? t(tool.nameKey) : tool.name}
                  {!ready && <span className="text-xs text-muted-foreground">{t('notInstalled')}</span>}
                </span>
                <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{t(tool.descKey)}</span>
              </span>
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
