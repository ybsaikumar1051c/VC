import type { Permission, RoleCode } from '@/types/user'

export const ALL_PERMISSIONS: Permission[] = [
  'collections.create',
  'collections.verify',
  'donors.manage',
  'auctions.manage',
  'auctions.bid',
  'expenses.create',
  'expenses.approve',
  'expenses.pay',
  'transactions.reverse',
  'reports.export',
  'members.manage',
  'settings.manage',
  'audit.view',
]

export const PERMISSION_INFO: Record<Permission, { label: string; group: string; description: string }> = {
  'collections.create': { label: 'Record Chandha', group: 'Chandha', description: 'Add new collections (pending until verified)' },
  'collections.verify': { label: 'Verify money received', group: 'Chandha', description: 'Confirm receipts — posts a ledger credit' },
  'donors.manage': { label: 'Manage donors', group: 'Chandha', description: 'Add and edit donor details' },
  'auctions.manage': { label: 'Run auctions', group: 'Auction', description: 'Create, close and cancel auctions' },
  'auctions.bid': { label: 'Record bids', group: 'Auction', description: 'Enter bids during the auction' },
  'expenses.create': { label: 'Submit expenses', group: 'Expenses', description: 'Submit bills for approval' },
  'expenses.approve': { label: 'Approve expenses', group: 'Expenses', description: 'Approve or reject submitted bills' },
  'expenses.pay': { label: 'Pay expenses', group: 'Expenses', description: 'Record payment — posts a ledger debit' },
  'transactions.reverse': { label: 'Reverse entries', group: 'Ledger', description: 'Correct mistakes with reversal entries' },
  'reports.export': { label: 'Export reports', group: 'Ledger', description: 'Download PDF and CSV reports' },
  'members.manage': { label: 'Manage committee', group: 'Admin', description: 'Invite members and change roles' },
  'settings.manage': { label: 'Festival settings', group: 'Admin', description: 'Edit festival details and role permissions' },
  'audit.view': { label: 'View audit log', group: 'Admin', description: 'See who changed what, and when' },
}

export const ROLE_STYLES: Record<RoleCode, string> = {
  admin: 'bg-maroon/10 text-maroon dark:text-rose-300',
  treasurer: 'bg-primary/10 text-primary',
  member: 'bg-muted text-muted-foreground',
}

export function hasPermission(granted: readonly string[] | undefined, permission: Permission): boolean {
  if (!granted) return false
  return granted.includes('*') || granted.includes(permission)
}
