import type { PaymentMode } from './user'
import type { Receipt, Transaction, FileAttachment } from './transaction'

export type CollectionStatus = 'pending' | 'received' | 'rejected' | 'reversed'

export interface Donor {
  id: string
  festival_id: string
  full_name: string
  /** Full name with surname for receipts and WhatsApp messages; empty → full_name. */
  official_name?: string | null
  phone: string | null
  email: string | null
  address: string | null
  area: string | null
  notes: string | null
  created_at: string
  total_paise?: number
  collection_count?: number
  last_collected_on?: string | null
  has_given?: boolean
  /** Received from this donor in the previous year's festival (null when not linked). */
  previous_total_paise?: number | null
  previous_donor_id?: string | null
  carried_over?: boolean
  collections?: Collection[]
}

export interface Collection {
  id: string
  festival_id: string
  donor_id: string
  amount_paise: number
  payment_mode: PaymentMode
  payment_reference: string | null
  status: CollectionStatus
  reference: string
  collected_by: string | null
  collected_on: string
  verified_by: string | null
  verified_at: string | null
  rejection_reason: string | null
  notes: string | null
  created_at: string
  donor?: Pick<Donor, 'id' | 'full_name' | 'official_name' | 'phone' | 'area'>
  collector?: { id: string; full_name: string } | null
  verifier?: { id: string; full_name: string } | null
  receipt?: Receipt | null
  transactions?: Transaction[]
  attachments?: FileAttachment[]
}

export interface DonorInput {
  full_name: string
  official_name?: string | null
  phone?: string | null
  email?: string | null
  address?: string | null
  area?: string | null
  notes?: string | null
}

export interface CollectionInput {
  donor_id?: string | null
  new_donor?: DonorInput | null
  amount_paise: number
  payment_mode: PaymentMode
  payment_reference?: string | null
  collected_on?: string | null
  notes?: string | null
  verify_now?: boolean
}
