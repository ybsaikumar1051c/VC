import type { Auction, AuctionInput, AuctionStatus, BidInput } from '@/types/auction'
import type { Page, PaymentMode } from '@/types/user'
import { http, withIdempotency } from './api'

export const auctionService = {
  list: (params: { status?: AuctionStatus | ''; page?: number; page_size?: number }) => http.get<Page<Auction>>('/auctions', { params }),
  get: (id: string) => http.get<Auction>(`/auctions/${id}`),
  winners: () => http.get<Auction[]>('/auctions/winners'),
  create: (body: AuctionInput, key: string) => http.post<Auction>('/auctions', body, withIdempotency(key)),
  bid: (id: string, body: BidInput, key: string) => http.post<Auction>(`/auctions/${id}/bids`, body, withIdempotency(key)),
  close: (id: string) => http.post<Auction>(`/auctions/${id}/close`),
  cancel: (id: string) => http.post<Auction>(`/auctions/${id}/cancel`),
  /** Winner pays next year: bid + interest moves to next year's festival, unpaid. */
  carryForward: (id: string, interest_pct: number) => http.post<Auction>(`/auctions/${id}/carry-forward`, { interest_pct }),
  undoCarryForward: (id: string) => http.post<Auction>(`/auctions/${id}/carry-forward/undo`),
  pay: (id: string, payment_mode: PaymentMode, payment_reference?: string) =>
    http.post<Auction>(`/auctions/${id}/payment`, { payment_mode, payment_reference: payment_reference || null }),
}
