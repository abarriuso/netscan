import type { ReactNode } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { cn } from '@/lib/utils'

/** The name of a column that sorts by it; an arrow shows which way, when it is the one in use. */
export default function SortButton({ order, onClick, title, className, children }: { order: 'asc' | 'desc' | null; onClick: () => void; title?: string; className?: string; children: ReactNode }) {
  const Arrow = order === 'asc' ? ArrowUp : ArrowDown
  return (
    <button type="button" onClick={onClick} title={title} className={cn('group inline-flex min-h-6 items-center gap-1 transition-colors hover:text-foreground', order && 'text-foreground', className)}>
      {children}
      <Arrow className={cn('h-3 w-3', order ? 'text-primary' : 'opacity-0 group-hover:opacity-60')} aria-hidden />
    </button>
  )
}
