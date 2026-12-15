export type RoleCode = 'admin' | 'treasurer' | 'member'

export type Permission =
  | 'collections.create'
  | 'collections.verify'
  | 'donors.manage'
  | 'auctions.manage'
  | 'auctions.bid'
  | 'expenses.create'
  | 'expenses.approve'
  | 'expenses.pay'
  | 'transactions.reverse'
  | 'reports.export'
  | 'members.manage'
  | 'settings.manage'
  | 'audit.view'

export interface UserProfile {
  id: string
  email: string | null
  full_name: string
  phone?: string | null
  avatar_url?: string | null
  created_at?: string
}

export interface Festival {
  id: string
  name: string
  year: number
  location: string | null
  festival_date: string | null
  start_date: string
  end_date: string
  currency: 'INR'
  is_active: boolean
  series_id?: string | null
  previous_festival_id?: string | null
  /** WhatsApp texts shared by the committee (019); missing keys use the defaults. */
  message_templates?: Record<string, string>
  /** Approved Meta template per message kind, for automatic sending (020). */
  whatsapp_api_templates?: Record<string, { name: string; language: string; params: string[] }>
  created_at?: string
}

export interface Membership {
  festival: Festival
  role_code: RoleCode
  role_name: string
  permissions: Permission[]
}

export interface MeResponse {
  user: UserProfile
  memberships: Membership[]
  active_festival_id: string | null
}

export interface Role {
  code: RoleCode
  name: string
  description: string | null
  permissions: string[]
  is_system: boolean
}

export interface FestivalMember {
  id: string
  festival_id: string
  user_id: string
  role_code: RoleCode
  is_active: boolean
  created_at: string
  user: UserProfile | null
  role?: { code: RoleCode; name: string }
}

export interface AuditLog {
  id: number
  festival_id: string | null
  table_name: string
  record_id: string | null
  action: 'INSERT' | 'UPDATE' | 'DELETE'
  old_data: Record<string, unknown> | null
  new_data: Record<string, unknown> | null
  changed_fields: string[] | null
  actor_id: string | null
  actor?: { id: string; full_name: string; email: string | null } | null
  created_at: string
}

export interface Page<T> {
  items: T[]
  total: number
  page: number
  page_size: number
}

export type PaymentMode = 'cash' | 'upi' | 'bank_transfer' | 'cheque'
