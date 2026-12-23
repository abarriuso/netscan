import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

interface Props {
  title: string
  /** A sentence or two about what this shows. */
  hint?: ReactNode
  /** Filters and buttons that act on the content. */
  actions?: ReactNode
  /** More for the side column: figures, a legend. */
  aside?: ReactNode
  className?: string
  children: ReactNode
}

/**
 * A chapter of a page. On wide screens the title and whatever goes with it stay
 * in view in a narrow column while the content scrolls beside them; on small
 * ones they go on top.
 */
export default function Section({ title, hint, actions, aside, className, children }: Props) {
  return (
    <section className={cn('reveal gap-x-gutter xl:grid xl:grid-cols-[17rem_minmax(0,1fr)]', className)}>
      <div className="mb-8 xl:mb-0">
        <div className="flex flex-col gap-6 xl:sticky xl:top-[calc(var(--bar)+2.5rem)]">
          <div>
            <h2 className="text-heading">{title}</h2>
            {hint && <p className="mt-3 max-w-prose text-[0.8125rem] leading-relaxed text-muted-foreground">{hint}</p>}
          </div>
          {actions}
          {aside}
        </div>
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  )
}
