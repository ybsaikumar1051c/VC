import type { PaymentMode } from './user'
import type { Receipt } from './transaction'

export type AuctionStatus = 'open' | 'closed' | 'paid' | 'cancelled' | 'reversed' | 'carried_forward'

/** The other year's end of a laddu carried forward to the next festival. */
export interface CarryRef {
  id: string
  status: AuctionStatus
  festival_id: string
  festival_name: string | null
  year: number | null
  amount_paise: number | null
}

export interface AuctionBid {
  id: string
  auction_id: string
  donor_id: string | null
  bidder_name: string
  bidder_phone: string | null
  amount_paise: number
  reference: string
  created_at: string
}

export interface Auction {
  id: string
  festival_id: string
  item_name: string
  description: string | null
  base_price_paise: number
  auction_date: string
  status: AuctionStatus
  winning_bid_id: string | null
  payment_mode: PaymentMode | null
  payment_reference: string | null
  paid_at: string | null
  reference: string
  created_at: string
  winning_bid?: (Pick<AuctionBid, 'id' | 'bidder_name' | 'bidder_phone' | 'amount_paise' | 'created_at'> & { donor?: { official_name?: string | null } | null }) | null
  bids?: AuctionBid[]
  bid_count?: number
  highest_bid_paise?: number | null
  highest_bidder?: string | null
  receipt?: Receipt | null
  /** Interest chosen when this laddu was carried to next year. */
  carry_interest_pct?: number | null
  carried_from_auction_id?: string | null
  carried_principal_paise?: number | null
  carried_interest_paise?: number | null
  carried_from?: CarryRef | null
  carried_to?: CarryRef | null
}

export interface AuctionInput {
  item_name: string
  description?: string | null
  base_price_paise: number
  auction_date?: string | null
}

export interface BidInput {
  bidder_name: string
  bidder_phone?: string | null
  donor_id?: string | null
  amount_paise: number
}
