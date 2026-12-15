/** Placeholder values for WhatsApp messages from app records. */
import type { MessageVars, TemplateKey } from '@/lib/whatsapp'
import type { Auction } from '@/types/auction'
import type { Collection } from '@/types/collection'
import type { FestivalEvent } from '@/types/event'
import { formatINR } from '@/utils/currency'
import { formatDate } from '@/utils/date'

export function chandhaVars(c: Pick<Collection, 'amount_paise' | 'collected_on' | 'receipt'>): MessageVars {
  return {
    amount: formatINR(c.amount_paise),
    date: formatDate(c.collected_on),
    receipt: c.receipt && !c.receipt.cancelled_at ? c.receipt.receipt_no : '',
  }
}

/** Collected → thank you, pending → reminder. */
export function chandhaTemplate(c: Pick<Collection, 'status'>): TemplateKey {
  if (c.status === 'received') return 'thank_you'
  if (c.status === 'pending') return 'pending'
  return 'custom'
}

export function auctionVars(a: Pick<Auction, 'item_name' | 'highest_bid_paise' | 'winning_bid' | 'base_price_paise'>): MessageVars {
  const bid = a.winning_bid?.amount_paise ?? a.highest_bid_paise ?? 0
  return { item: a.item_name, bid: bid ? formatINR(bid) : formatINR(a.base_price_paise) + ' (base price)' }
}

export function eventVars(e: Pick<FestivalEvent, 'title' | 'event_date' | 'start_time' | 'location'>): MessageVars {
  return {
    event: e.title,
    date: formatDate(e.event_date),
    time: e.start_time ? formatTime(e.start_time) : '',
    place: e.location ?? '',
  }
}

/** "18:30:00" → "6:30 PM" */
export function formatTime(t: string): string {
  const [h, m] = t.split(':').map(Number)
  if (Number.isNaN(h)) return t
  return `${((h + 11) % 12) + 1}:${String(m || 0).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}
