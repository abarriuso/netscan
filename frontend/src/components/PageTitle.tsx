import type { ReactNode } from 'react'

/** How a page without a 3D scene opens: its name, enormous, and its controls. */
export default function PageTitle({ title, hint, children }: { title: string; hint?: ReactNode; children?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-gutter gap-y-6 pt-10 sm:pt-16">
      <div>
        <h1 className="-ml-[0.04em] text-title">{title}</h1>
        {hint && <p className="mt-6 max-w-[44rem] text-sm leading-relaxed text-muted-foreground">{hint}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-x-5 gap-y-3">{children}</div>}
    </header>
  )
}
