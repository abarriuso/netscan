import { HelpCircle } from 'lucide-react'
import { ROLE_ICON } from '@/lib/roles'
import type { DeviceRole } from '@/types'

export function RoleIcon({ role, className = 'h-3.5 w-3.5' }: { role: DeviceRole; className?: string }) {
  const Icon = ROLE_ICON[role] ?? HelpCircle
  return <Icon className={`text-muted-foreground ${className}`} strokeWidth={1.8} aria-hidden />
}
