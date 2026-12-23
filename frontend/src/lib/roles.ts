// Role → icon. Roles are told apart by icon and name, never by colour: colour is
// kept for state (cyan = alive, amber = look at it, red = failure).
import {
  Box,
  Camera,
  HardDrive,
  HelpCircle,
  Laptop,
  Lightbulb,
  Network,
  Printer,
  Radar,
  Router,
  Server,
  Smartphone,
  Tv,
  type LucideIcon,
} from 'lucide-react'
import type { DeviceRole } from '@/types'

export const ROLE_ICON: Record<DeviceRole, LucideIcon> = {
  gateway: Router,
  netscan: Radar,
  hypervisor: Server,
  nas: HardDrive,
  server: Server,
  workstation: Laptop,
  mobile: Smartphone,
  printer: Printer,
  media: Tv,
  camera: Camera,
  iot: Lightbulb,
  network: Network,
  vm: Box,
  unknown: HelpCircle,
}
