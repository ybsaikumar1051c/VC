import {
  ArrowLeftRight,
  BarChart3,
  CalendarDays,
  FileSpreadsheet,
  Gavel,
  HandCoins,
  Handshake,
  LayoutDashboard,
  MessageCircle,
  ReceiptIndianRupee,
  ScrollText,
  Settings,
  Users,
  UsersRound,
  type LucideIcon,
} from 'lucide-react'
import type { Permission } from '@/types/user'

export interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  permission?: Permission
  end?: boolean
  section: 'main' | 'manage'
}

export const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true, section: 'main' },
  { to: '/collections', label: 'Chandha', icon: HandCoins, section: 'main' },
  { to: '/donors', label: 'Donors', icon: UsersRound, section: 'main' },
  { to: '/sponsors', label: 'Sponsors', icon: Handshake, section: 'main' },
  { to: '/auction', label: 'Laddu Auction', icon: Gavel, section: 'main' },
  { to: '/expenses', label: 'Expenses', icon: ReceiptIndianRupee, section: 'main' },
  { to: '/transactions', label: 'Ledger', icon: ArrowLeftRight, section: 'main' },

  { to: '/events', label: 'Events & reminders', icon: CalendarDays, section: 'manage' },
  { to: '/messages', label: 'WhatsApp messages', icon: MessageCircle, permission: 'collections.create', section: 'manage' },
  { to: '/reports', label: 'Reports', icon: BarChart3, section: 'manage' },
  { to: '/import', label: 'Import from Excel', icon: FileSpreadsheet, permission: 'settings.manage', section: 'manage' },
  { to: '/committee', label: 'Committee', icon: Users, section: 'manage' },
  { to: '/audit', label: 'Audit log', icon: ScrollText, permission: 'audit.view', section: 'manage' },
  { to: '/settings', label: 'Settings', icon: Settings, section: 'manage' },
]

/** Items shown in the mobile bottom bar (the rest live under "More"). */
export const MOBILE_PRIMARY = ['/', '/collections', '/auction', '/expenses']
