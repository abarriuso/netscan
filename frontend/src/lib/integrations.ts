import type { IntegrationKind } from '@/types'

/** Product names of the services NetScan can talk to; a link is of kind "custom". */
export const SERVICE_NAME: Record<Exclude<IntegrationKind, 'custom'>, string> = {
  proxmox: 'Proxmox VE',
  truenas: 'TrueNAS',
  adguard: 'AdGuard Home',
  pihole: 'Pi-hole',
}
