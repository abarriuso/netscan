import type { ReactNode } from 'react'

/** What a chart says when it has nothing to draw. */
export default function Empty({ children }: { children: ReactNode }) {
  return <p className="grid min-h-[20rem] place-items-center text-center text-sm text-muted-foreground">{children}</p>
}
