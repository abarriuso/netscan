import type { ReactNode } from 'react'
import { Figure, Quantity, type FigureProps } from '@/components/metrics'
import { Skeleton } from '@/components/ui/skeleton'
import { DASH } from '@/lib/format'
import { cn } from '@/lib/utils'
import PanelError from '@/sections/PanelError'

interface Props {
  /** Name of the page, for the document outline. */
  title: string
  /** The one thing this page is about, enormous. Missing while it loads. */
  lead?: FigureProps & { value: string }
  /** The rest of the figures, beside it. */
  figures?: readonly FigureProps[]
  /** Something else in the place of the figures. */
  beside?: ReactNode
  /** Why the figures could not be asked for, and how to ask again. */
  error: string | null
  onRetry: () => void
  /** Anything else that has to be said before them. */
  notice?: ReactNode
  /** The 3D scene: it fills what is left of the window. */
  children: ReactNode
  /** How to read the scene. */
  hint?: ReactNode
  /** Its legend and controls. */
  controls?: ReactNode
}

/** How a page opens: one giant figure, the others beside it, and the network in 3D under them. */
export default function Stage({ title, lead, figures = [], beside, error, onRetry, notice, children, hint, controls }: Props) {
  return (
    <section className="stage bleed">
      <header className="pt-6 sm:pt-8">
        <h1 className="sr-only">{title}</h1>
        <PanelError error={error} onRetry={onRetry} />
        {notice}
        <div className="flex flex-wrap items-end justify-between gap-x-gutter gap-y-8">
          {/* Nothing is loading after an error: no placeholder then. */}
          <dl title={lead?.title} className={error && !lead ? 'invisible' : undefined}>
            <dt className="mb-4 text-[0.8125rem] text-muted-foreground">{lead?.label ?? title}</dt>
            <dd className={cn('-ml-[0.05em] whitespace-nowrap text-giant tabular-nums', lead?.value === DASH ? 'text-white/20' : lead?.tone)}>
              {lead ? <Quantity rolling>{lead.value}</Quantity> : <Skeleton className="h-[0.75em] w-[2em]" />}
            </dd>
            {lead?.sub && <dd className="mt-8 text-[0.8125rem] text-muted-foreground">{lead.sub}</dd>}
          </dl>
          {beside ?? (
            <dl className="grid min-w-0 grow basis-full grid-cols-2 gap-x-8 gap-y-7 sm:grid-cols-3 xl:max-w-[58rem] xl:basis-[36rem] xl:grid-cols-[repeat(auto-fit,minmax(7rem,1fr))]">
              {figures.map((f) => (
                <Figure key={f.label} {...f} />
              ))}
            </dl>
          )}
        </div>
      </header>
      {children}
      <footer className="flex flex-wrap items-end justify-between gap-x-12 gap-y-3 pb-4 text-xs text-muted-foreground max-lg:pt-6">
        {hint && <p className="max-w-[34rem] leading-relaxed">{hint}</p>}
        {controls && <div className="flex flex-wrap items-center gap-x-6 gap-y-2 lg:ml-auto">{controls}</div>}
      </footer>
    </section>
  )
}
