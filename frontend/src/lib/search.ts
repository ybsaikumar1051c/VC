/**
 * The same search rules as the API (backend services/_query.py), for lists
 * filtered in the browser:
 * - every word must appear in some field, in any order ("ramesh reddy" finds "Reddy Ramesh");
 * - a phone number typed with spaces, +91 or a leading 0 still matches;
 * - "500", "₹5,000" or "1,00,000" also matches that amount;
 * - spelling differences are forgiven (Sreenivas / Srinivas, Dhasarath / Dasarath),
 *   like migration 030's search_key + similarity.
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

/** One spelling for common transliteration variants (mirrors public.search_key in migration 030). */
export function searchKey(text: string | null | undefined): string {
  let t = (text ?? '').toLowerCase().replace(/[^a-z\u0c00-\u0c7f]+/g, ' ')
  const swaps: [string, string][] = [
    ['ksh', 'x'], ['ks', 'x'], ['sh', 's'], ['th', 't'], ['dh', 'd'], ['bh', 'b'], ['kh', 'k'], ['gh', 'g'], ['ph', 'f'],
    ['ch', 'c'], ['jh', 'j'], ['ck', 'k'], ['q', 'k'], ['ee', 'i'], ['oo', 'u'], ['w', 'v'], ['z', 'j'], ['h', ''],
  ]
  for (const [a, b] of swaps) t = t.split(a).join(b)
  return t.replace(/([a-z])\1+/g, '$1').replace(/su(\s|$)/g, 's$1').replace(/y(\s|$)/g, 'i$1').replace(/\s+/g, ' ').trim()
}

function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    prev = cur
  }
  return prev[b.length]
}

/** Every query word appears in the text after searchKey, or nearly (one typo; two for long words). */
function fuzzyMatch(words: string[], fields: (string | null | undefined)[]): boolean {
  const key = searchKey(fields.filter(Boolean).join(' '))
  const flat = key.replace(/ /g, '')
  const parts = key.split(' ')
  const pieces = [...parts, ...parts.slice(1).map((p, i) => parts[i] + p)]
  const keyed = words.map(searchKey).filter((w) => w.length >= 3)
  const near = (w: string, p: string) => {
    const max = w.length >= 8 ? 2 : 1
    // the whole word, or its start ("mahendra" in "mahendranat")
    return editDistance(w, p, max) <= max || editDistance(w, p.slice(0, w.length + 1), max) <= max
  }
  return keyed.length > 0 && keyed.every((w) => flat.includes(w) || (w.length >= 5 && pieces.some((p) => near(w, p))))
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
  if (q.words.length > 1 && q.words.every((w) => hay.some((h) => h.includes(w)))) return true
  return !q.phone && q.amountPaise == null && fuzzyMatch(q.words, fields.text)
}
