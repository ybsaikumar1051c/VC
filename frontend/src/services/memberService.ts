import type { AuditLog, Festival, FestivalMember, Page, Role, RoleCode } from '@/types/user'
import { http } from './api'

export interface FestivalInput {
  name: string
  year: number
  location?: string | null
  committee_name?: string | null
  festival_date?: string | null
  start_date: string
  end_date: string
  opening_balance_paise?: number
  make_active?: boolean
}

export interface NextFestivalInput {
  name: string
  year: number
  location?: string | null
  committee_name?: string | null
  festival_date?: string | null
  start_date: string
  end_date: string
  carry_balance: boolean
  copy_donors: boolean
  copy_members: boolean
  copy_categories: boolean
  copy_events: boolean
  copy_sponsors: boolean
  make_active: boolean
}

export interface PreviousFestivalInput {
  name: string
  year: number
  location?: string | null
  committee_name?: string | null
  festival_date?: string | null
  start_date: string
  end_date: string
  copy_donors: boolean
}

export const memberService = {
  list: () => http.get<FestivalMember[]>('/members'),
  invite: (body: { email: string; full_name: string; role_code: RoleCode }) => http.post<FestivalMember>('/members', body),
  /** Email a fresh invite (or a set-password link if they already have an account). */
  resendInvite: (id: string) => http.post<{ sent: 'invite' | 'reset'; email: string }>(`/members/${id}/resend-invite`),
  /** Email the member a link to set a new password. */
  sendPasswordReset: (id: string) => http.post<{ sent: 'reset'; email: string }>(`/members/${id}/send-password-reset`),
  update: (id: string, body: { role_code?: RoleCode; is_active?: boolean }) => http.patch<FestivalMember>(`/members/${id}`, body),
  roles: () => http.get<{ roles: Role[]; permissions: string[] }>('/members/roles'),
  updateRole: (code: RoleCode, permissions: string[]) => http.patch<Role>(`/members/roles/${code}`, { permissions }),

  festivals: () => http.get<Festival[]>('/settings/festivals'),
  createFestival: (body: FestivalInput) => http.post<Festival>('/settings/festivals', body),
  updateFestival: (body: Partial<FestivalInput> & { message_templates?: Record<string, string> }) => http.patch<Festival>('/settings/festival', body),
  activateFestival: () => http.post<Festival>('/settings/festival/activate'),
  /** Start next year's festival from the current one. */
  startNextFestival: (body: NextFestivalInput) => http.post<Festival>('/settings/festival/next', body),
  /** Add an earlier year before the current festival. */
  addPreviousFestival: (body: PreviousFestivalInput) => http.post<Festival>('/settings/festival/previous', body),
  /** Post last year's closing balance as this year's opening balance. */
  carryForward: () => http.post<{ carried_paise: number }>('/settings/festival/carry-forward'),
  /** Set the opening balance to an exact amount (0 removes it). Recorded as ledger corrections. */
  setOpeningBalance: (amount_paise: number) => http.post<{ opening_paise: number }>('/settings/festival/opening-balance', { amount_paise }),
  /** Don't carry it: reverse this year's opening balance entry. */
  removeCarryForward: () => http.post<{ removed_paise: number }>('/settings/festival/carry-forward/remove'),
  /** Undo a wrong previous-year link. */
  unlinkPreviousFestival: () => http.post<Festival>('/settings/festival/unlink-previous'),
  linkPreviousFestival: (previous_festival_id: string) => http.post<Festival>('/settings/festival/link-previous', { previous_festival_id }),

  auditLogs: (params: { table_name?: string; action?: string; record_id?: string; page?: number; page_size?: number }) =>
    http.get<Page<AuditLog>>('/audit-logs', { params }),
}
