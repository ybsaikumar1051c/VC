import type { Collection, CollectionInput, CollectionStatus } from '@/types/collection'
import type { Receipt } from '@/types/transaction'
import type { Page, PaymentMode } from '@/types/user'
import { http, withIdempotency } from './api'

export interface CollectionFilters {
  status?: CollectionStatus | ''
  payment_mode?: PaymentMode | ''
  search?: string
  donor_id?: string
  date_from?: string
  date_to?: string
  page?: number
  page_size?: number
}

export const collectionService = {
  list: (params: CollectionFilters) => http.get<Page<Collection>>('/collections', { params }),
  get: (id: string) => http.get<Collection>(`/collections/${id}`),
  create: (body: CollectionInput, idempotencyKey: string) => http.post<Collection>('/collections', body, withIdempotency(idempotencyKey)),
  verify: (id: string) => http.post<Collection>(`/collections/${id}/verify`),
  reject: (id: string, reason: string) => http.post<Collection>(`/collections/${id}/reject`, { reason }),
  receipts: (params: { search?: string; page?: number; page_size?: number }) => http.get<Page<Receipt>>('/collections/receipts', { params }),
  receipt: (id: string) => http.get<Receipt & { festival: { name: string; year: number; location: string | null } }>(`/collections/receipts/${id}`),
}
