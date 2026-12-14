import type { Donor, DonorInput } from '@/types/collection'
import type { DonorHistory } from '@/types/event'
import type { Page } from '@/types/user'
import { http } from './api'

export type DonorGiven = 'yes' | 'no'
export type DonorSort = 'name' | 'this_year' | 'last_year' | 'recent'

export const donorService = {
  list: (params: { search?: string; area?: string; given?: DonorGiven; sort?: DonorSort; page?: number; page_size?: number }) => http.get<Page<Donor>>('/donors', { params }),
  get: (id: string) => http.get<Donor>(`/donors/${id}`),
  /** The donor across every year of this festival. */
  history: (id: string) => http.get<DonorHistory>(`/donors/${id}/history`),
  create: (body: DonorInput) => http.post<Donor>('/donors', body),
  update: (id: string, body: Partial<DonorInput>) => http.patch<Donor>(`/donors/${id}`, body),
}
