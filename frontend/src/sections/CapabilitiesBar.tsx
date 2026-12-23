import { GlassPanel } from '@/components/metrics'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { usePoll } from '@/hooks/useNetscan'
import { api } from '@/lib/api'
import PanelError from './PanelError'
import { useI18n } from '@/i18n/context'

export default function CapabilitiesBar() {
  const { t } = useI18n()
  const { data, error } = usePoll(api.capabilities, 60000)
  const tools = data?.tools ?? {}
  const available = Object.values(tools).filter((t) => t.available).length
  const total = Object.keys(tools).length

  return (
    <GlassPanel title={t('capsTitle')} meta={total ? t('capsMeta', available, total) : undefined}>
      <PanelError error={error} />
      <div className="flex flex-wrap gap-x-8 gap-y-3">
        {Object.entries(tools).map(([key, tool]) => (
          <TooltipProvider key={key}>
            <Tooltip>
              <TooltipTrigger>
                <span
                  className={`flex items-center gap-2 text-[13px] ${
                    tool.available
                      ? 'text-foreground'
                      : 'text-muted-foreground'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${tool.available ? 'bg-primary' : 'bg-white/20'}`}
                  />
                  {key}
                </span>
              </TooltipTrigger>
              <TooltipContent className="max-w-64 text-xs">
                <p>{t('toolPurpose', key, tool.purpose)}</p>
                <p className="mt-1 text-muted-foreground">{t('licence', tool.license)}</p>
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        ))}
        {total === 0 && <p className="text-sm text-muted-foreground">{t('backendUnreachable')}</p>}
      </div>
    </GlassPanel>
  )
}
