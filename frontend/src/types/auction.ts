import type { PaymentMode } from './user'
import type { Receipt } from './transaction'

export type AuctionStatus = 'open' | 'closed' | 'paid' | 'cancelled' | 'reversed'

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
  winning_bid?: Pick<AuctionBid, 'id' | 'bidder_name' | 'bidder_phone' | 'amount_paise' | 'created_at'> | null
  bids?: AuctionBid[]
  bid_count?: number
  highest_bid_paise?: number | null
  highest_bidder?: string | null
  receipt?: Receipt | null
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
