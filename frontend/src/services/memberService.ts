import type { AuditLog, Festival, FestivalMember, Page, Role, RoleCode } from '@/types/user'
import { http } from './api'

export interface FestivalInput {
  name: string
  year: number
  location?: string | null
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
  festival_date?: string | null
  start_date: string
  end_date: string
  carry_balance: boolean
  copy_donors: boolean
  copy_members: boolean
  copy_categories: boolean
  make_active: boolean
}

export const memberService = {
  list: () => http.get<FestivalMember[]>('/members'),
  invite: (body: { email: string; full_name: string; role_code: RoleCode }) => http.post<FestivalMember>('/members', body),
  update: (id: string, body: { role_code?: RoleCode; is_active?: boolean }) => http.patch<FestivalMember>(`/members/${id}`, body),
  roles: () => http.get<{ roles: Role[]; permissions: string[] }>('/members/roles'),
  updateRole: (code: RoleCode, permissions: string[]) => http.patch<Role>(`/members/roles/${code}`, { permissions }),

  festivals: () => http.get<Festival[]>('/settings/festivals'),
  createFestival: (body: FestivalInput) => http.post<Festival>('/settings/festivals', body),
  updateFestival: (body: Partial<FestivalInput>) => http.patch<Festival>('/settings/festival', body),
  activateFestival: () => http.post<Festival>('/settings/festival/activate'),
  /** Start next year's festival from the current one. */
  startNextFestival: (body: NextFestivalInput) => http.post<Festival>('/settings/festival/next', body),
  linkPreviousFestival: (previous_festival_id: string) => http.post<Festival>('/settings/festival/link-previous', { previous_festival_id }),

  auditLogs: (params: { table_name?: string; action?: string; record_id?: string; page?: number; page_size?: number }) =>
    http.get<Page<AuditLog>>('/audit-logs', { params }),
}
