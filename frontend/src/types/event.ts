export type EventKind = 'pooja' | 'procession' | 'auction' | 'meeting' | 'immersion' | 'cultural' | 'collection' | 'other'
export type EventStatus = 'scheduled' | 'done' | 'cancelled'

export interface FestivalEvent {
  id: string
  festival_id: string
  title: string
  kind: EventKind
  event_date: string
  start_time: string | null
  location: string | null
  notes: string | null
  remind_days_before: number
  status: EventStatus
  carried_from: string | null
  created_at: string
}

export interface EventInput {
  title: string
  kind: EventKind
  event_date: string
  start_time?: string | null
  location?: string | null
  notes?: string | null
  remind_days_before: number
}

export type SponsorKind = 'cash' | 'in_kind'
export type SponsorStatus = 'pledged' | 'fulfilled' | 'cancelled'

export interface Sponsorship {
  id: string
  festival_id: string
  donor_id: string | null
  sponsor_name: string
  sponsor_phone: string | null
  item: string
  kind: SponsorKind
  value_paise: number | null
  status: SponsorStatus
  notes: string | null
  carried_from: string | null
  created_at: string
  donor?: { id: string; full_name: string; phone: string | null; area: string | null } | null
}

export interface SponsorInput {
  sponsor_name: string
  sponsor_phone?: string | null
  donor_id?: string | null
  item: string
  kind: SponsorKind
  value_paise?: number | null
  status?: SponsorStatus
  notes?: string | null
}

export interface DonorYear {
  festival_id: string
  festival_name: string
  year: number
  donor_id: string
  is_current: boolean
  chandha_paise: number
  gifts: { id: string; amount_paise: number; payment_mode: string; collected_on: string; status: string; reference: string }[]
  auctions_won: { auction_id: string; item_name: string; amount_paise: number; status: string; auction_date: string }[]
  bid_count: number
  sponsorships: { id: string; item: string; kind: SponsorKind; value_paise: number | null; status: SponsorStatus }[]
}

export interface DonorHistory {
  donor: { id: string; festival_id: string; full_name: string; phone: string | null; email: string | null; area: string | null; address: string | null; notes: string | null }
  years: DonorYear[]
}
