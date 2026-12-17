/**
 * The same search rules as the API (backend services/_query.py), for lists
 * filtered in the browser:
 * - every word must appear in some field, in any order ("ramesh reddy" finds "Reddy Ramesh");
 * - a phone number typed with spaces, +91 or a leading 0 still matches;
 * - "500", "₹5,000" or "1,00,000" also matches that amount.
 */
export interface SearchQuery {
  text: string
  words: string[]
  phone: string | null
  amountPaise: number | null
}

const AMOUNT = /^(?:₹|rs\.?|inr)?\s*(\d{1,3}(?:,\d{2,3})+|\d+)(?:\.(\d{1,2}))?\s*(?:\/-)?$/i

export function parseSearch(term: string | null | undefined): SearchQuery | null {
  const raw = (term ?? '').trim().slice(0, 80)
  const text = raw.toLowerCase().replace(/\s+/g, ' ')
  if (!text) return null
  const words = [...new Set(text.split(' ').filter(Boolean))].slice(0, 5)
  let phone: string | null = null
  if (/^[\d\s+()-]+$/.test(raw)) {
    let digits = raw.replace(/\D/g, '')
    if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2)
    else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1)
    if (digits.length >= 4) phone = digits
  }
  let amountPaise: number | null = null
  const m = AMOUNT.exec(raw)
  if (m) {
    const rupees = Number(m[1].replace(/,/g, ''))
    if (rupees > 0 && rupees <= 100_000_000) amountPaise = rupees * 100 + Number((m[2] ?? '0').padEnd(2, '0'))
  }
  return { text, words, phone, amountPaise }
}

/** Does a record match? `text` fields are searched by words; `phones` and `amount` as numbers. */
export function matchesSearch(
  q: SearchQuery | null,
  fields: { text: (string | null | undefined)[]; phones?: (string | null | undefined)[]; amountPaise?: number | null },
): boolean {
  if (!q) return true
  const hay = fields.text.map((f) => (f ?? '').toLowerCase())
  if (q.phone && (fields.phones ?? []).some((p) => (p ?? '').replace(/\D/g, '').includes(q.phone!))) return true
  if (q.amountPaise != null && fields.amountPaise === q.amountPaise) return true
  if (hay.some((h) => h.includes(q.text))) return true
  return q.words.length > 1 && q.words.every((w) => hay.some((h) => h.includes(w)))
}
