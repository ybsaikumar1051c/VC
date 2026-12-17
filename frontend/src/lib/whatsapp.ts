/**
 * Free WhatsApp "click to chat": the app fills a message and opens
 * https://wa.me/<number>?text=..., WhatsApp shows it ready to send and the
 * person taps Send. Nothing is sent automatically and there is no cost.
 * For many people at once the app opens one chat after another (see the
 * Messages page) or shares one message to a group / broadcast list.
 */
import type { Festival } from '@/types/user'

export type TemplateKey = 'thank_you' | 'pending' | 'festival' | 'auction' | 'auction_won' | 'event' | 'custom'
export type MessageSettings = Partial<Record<TemplateKey | 'signature' | 'upi_id', string>>
export type Lang = 'en' | 'te'

export const TEMPLATE_INFO: Record<TemplateKey, { label: string; hint: string; emoji: string }> = {
  thank_you: { label: 'Thank you', hint: 'Donors who paid', emoji: '🙏' },
  pending: { label: 'Payment reminder', hint: 'Pending Chandha', emoji: '⏰' },
  festival: { label: 'Festival greeting', hint: 'Happy Vinayaka Chavithi', emoji: '🪔' },
  auction: { label: 'Live auction', hint: 'Laddu auction is on', emoji: '🟠' },
  auction_won: { label: 'Auction winner', hint: 'Congratulate, ask to pay', emoji: '🏆' },
  event: { label: 'Event invite', hint: 'Pooja, cultural night…', emoji: '📅' },
  custom: { label: 'Own message', hint: 'Write anything', emoji: '✍️' },
}

export const PLACEHOLDERS: { key: string; label: string }[] = [
  { key: 'name', label: 'Name' },
  { key: 'amount', label: 'Amount' },
  { key: 'festival', label: 'Festival' },
  { key: 'committee', label: 'Committee' },
  { key: 'receipt', label: 'Receipt no.' },
  { key: 'item', label: 'Auction item' },
  { key: 'bid', label: 'Bid' },
  { key: 'event', label: 'Event' },
  { key: 'date', label: 'Date' },
  { key: 'time', label: 'Time' },
  { key: 'place', label: 'Place' },
  { key: 'upi', label: 'UPI ID' },
  { key: 'signature', label: 'Signature' },
]

export const DEFAULT_TEMPLATES: Record<Lang, Record<TemplateKey, string>> = {
  en: {
    thank_you:
      'Namaste {name} garu 🙏\nThank you for your Chandha of {amount} for {festival}.\nReceipt: {receipt}\nMay Lord Ganesha bless you and your family.\n- {signature}',
    pending:
      'Namaste {name} garu 🙏\nA gentle reminder: your Chandha of {amount} for {festival} is still pending.\nPlease pay at the earliest.\nUPI: {upi}\n- {signature}',
    festival:
      'Happy Vinayaka Chavithi, {name} garu! 🪔🐘\nMay Lord Ganesha remove all obstacles and fill your home with joy.\nPlease join the {festival} celebrations with your family.\n- {signature}',
    auction:
      'Namaste {name} garu 🙏\nThe laddu auction is live now! 🟠\nItem: {item}\nHighest bid so far: {bid}\nCome to the pandal and place your bid.\n- {signature}',
    auction_won:
      'Congratulations {name} garu! 🎉\nYou won {item} in the {festival} auction with a bid of {bid}.\nPlease pay the amount at the earliest.\nUPI: {upi}\n- {signature}',
    event:
      'Namaste {name} garu 🙏\nYou are invited: {event}\nDate: {date} {time}\nPlace: {place}\nPlease come with your family.\n- {signature}',
    custom: 'Namaste {name} garu 🙏\n\n- {signature}',
  },
  te: {
    thank_you:
      'నమస్తే {name} గారు 🙏\n{festival} కి మీరు ఇచ్చిన {amount} చందాకు ధన్యవాదాలు.\nరసీదు: {receipt}\nవిఘ్నేశ్వరుడు మీ కుటుంబాన్ని చల్లగా చూడాలి.\n- {signature}',
    pending:
      'నమస్తే {name} గారు 🙏\n{festival} కి మీరు ఇస్తానన్న {amount} చందా ఇంకా రావాల్సి ఉంది.\nదయచేసి త్వరగా చెల్లించగలరు.\nUPI: {upi}\n- {signature}',
    festival:
      '{name} గారికి వినాయక చవితి శుభాకాంక్షలు! 🪔🐘\nవిఘ్నేశ్వరుడు మీ ఇంట సుఖసంతోషాలు నింపాలి.\n{festival} వేడుకలకు కుటుంబ సమేతంగా రండి.\n- {signature}',
    auction:
      'నమస్తే {name} గారు 🙏\nలడ్డు వేలం ఇప్పుడు జరుగుతోంది! 🟠\nవస్తువు: {item}\nఇప్పటి వరకు అత్యధిక పాట: {bid}\nమండపానికి వచ్చి పాట పాడండి.\n- {signature}',
    auction_won:
      'అభినందనలు {name} గారు! 🎉\n{festival} వేలంలో {bid} పాటతో {item} మీకు దక్కింది.\nదయచేసి త్వరగా చెల్లించగలరు.\nUPI: {upi}\n- {signature}',
    event:
      'నమస్తే {name} గారు 🙏\n{event} కు ఆహ్వానం.\nతేదీ: {date} {time}\nస్థలం: {place}\nకుటుంబ సమేతంగా రండి.\n- {signature}',
    custom: 'నమస్తే {name} గారు 🙏\n\n- {signature}',
  },
}

export function messageSettings(festival: Festival | null | undefined): MessageSettings {
  return (festival?.message_templates ?? {}) as MessageSettings
}

/** The committee's text for a template, else the English default. */
export function templateText(festival: Festival | null | undefined, key: TemplateKey): string {
  return messageSettings(festival)[key] || DEFAULT_TEMPLATES.en[key]
}

/** The name for receipts and messages: the donor's official name when set, else their list name. */
export function officialName(d: { full_name?: string | null; official_name?: string | null } | null | undefined): string {
  return d?.official_name?.trim() || d?.full_name?.trim() || ''
}

/** The committee's name (Festival settings), else "<festival> Committee". */
export function committeeName(festival: Festival | null | undefined): string {
  const name = festival?.committee_name?.trim()
  if (name) return name
  return festival ? `${festival.name} Committee` : 'Festival Committee'
}

/** Messages end with "- <committee name>" unless the committee typed its own signature. */
export function defaultSignature(festival: Festival | null | undefined) {
  return committeeName(festival)
}

export type MessageVars = Partial<Record<string, string | null | undefined>>

/**
 * Fills {placeholders}. A line whose placeholders are all empty is dropped,
 * so "Receipt: {receipt}" disappears when there is no receipt.
 */
export function fillTemplate(template: string, vars: MessageVars): string {
  const has = (key: string) => {
    const v = vars[key]
    return v !== undefined && v !== null && String(v).trim() !== ''
  }
  const out: string[] = []
  for (const line of template.replace(/\r\n/g, '\n').split('\n')) {
    const keys = [...line.matchAll(/\{(\w+)\}/g)].map((m) => m[1])
    if (keys.length && !keys.some(has)) continue
    out.push(line.replace(/\{(\w+)\}/g, (_, key: string) => (has(key) ? String(vars[key]).trim() : '')).replace(/ {2,}/g, ' ').trimEnd())
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

/** Values every message can use. */
export function baseVars(festival: Festival | null | undefined): MessageVars {
  const s = messageSettings(festival)
  return {
    festival: festival?.name ?? 'the festival',
    committee: committeeName(festival),
    signature: s.signature?.trim() || defaultSignature(festival),
    upi: s.upi_id || '',
  }
}

/** Digits for wa.me: India numbers get 91 in front. Null when not a phone number. */
export function waNumber(phone: string | null | undefined): string | null {
  if (!phone) return null
  let d = phone.replace(/\D/g, '')
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1)
  if (d.length === 10) return `91${d}`
  if (d.length >= 11 && d.length <= 15) return d
  return null
}

export function waLink(phone: string | null | undefined, text: string): string | null {
  const n = waNumber(phone)
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(text)}` : null
}

/** WhatsApp opens with the message and lets you pick a chat, group or broadcast list. */
export function waShareLink(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`
}

export function telLink(phone: string | null | undefined): string | null {
  const n = waNumber(phone)
  return n ? `tel:+${n}` : null
}

export function openWhatsApp(url: string) {
  window.open(url, '_blank', 'noopener,noreferrer')
}
