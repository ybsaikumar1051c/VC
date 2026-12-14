/**
 * Money helpers. Amounts travel as integer paise; rupees exist only in the UI.
 */

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 })
const inrWhole = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })

/** 12345678 -> "₹1,23,456.78" */
export function formatINR(paise: number | null | undefined, opts: { whole?: boolean } = {}): string {
  const value = (paise ?? 0) / 100
  if (opts.whole || Number.isInteger(value)) return inrWhole.format(value)
  return inr.format(value)
}

/** Short form for charts and tiles: ₹1.2L, ₹3.4Cr, ₹12.5K */
export function formatCompactINR(paise: number | null | undefined): string {
  const rupees = (paise ?? 0) / 100
  const abs = Math.abs(rupees)
  const sign = rupees < 0 ? '-' : ''
  if (abs >= 1e7) return `${sign}₹${trim(abs / 1e7)}Cr`
  if (abs >= 1e5) return `${sign}₹${trim(abs / 1e5)}L`
  if (abs >= 1e3) return `${sign}₹${trim(abs / 1e3)}K`
  return `${sign}₹${trim(abs)}`
}

function trim(n: number): string {
  return n.toFixed(n >= 100 ? 0 : 1).replace(/\.0$/, '')
}

/**
 * Parse what a person typed ("1,250.50", "₹ 501") into integer paise without
 * floating point error. Returns null for anything invalid.
 */
export function rupeesToPaise(input: string | number): number | null {
  const text = String(input).replace(/[₹,\s]/g, '').trim()
  if (!/^\d+(\.\d{0,2})?$/.test(text)) return null
  const [whole, fraction = ''] = text.split('.')
  const paise = Number(whole) * 100 + Number((fraction + '00').slice(0, 2))
  return Number.isSafeInteger(paise) ? paise : null
}

export function paiseToRupeesInput(paise: number | null | undefined): string {
  if (!paise) return ''
  const rupees = Math.floor(paise / 100)
  const rest = paise % 100
  return rest ? `${rupees}.${String(rest).padStart(2, '0')}` : String(rupees)
}

/** Amount in words (Indian system) for receipts. */
export function amountInWords(paise: number): string {
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve',
    'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen']
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']
  const two = (n: number) => (n < 20 ? ones[n] : `${tens[Math.floor(n / 10)]}${n % 10 ? ' ' + ones[n % 10] : ''}`)
  const three = (n: number) => {
    const h = Math.floor(n / 100)
    const r = n % 100
    return [h ? `${ones[h]} Hundred` : '', r ? two(r) : ''].filter(Boolean).join(' ')
  }
  let rupees = Math.floor(paise / 100)
  const p = paise % 100
  if (rupees === 0 && p === 0) return 'Zero Rupees Only'
  const parts: string[] = []
  const crore = Math.floor(rupees / 1e7); rupees %= 1e7
  const lakh = Math.floor(rupees / 1e5); rupees %= 1e5
  const thousand = Math.floor(rupees / 1e3); rupees %= 1e3
  if (crore) parts.push(`${three(crore)} Crore`)
  if (lakh) parts.push(`${two(lakh)} Lakh`)
  if (thousand) parts.push(`${two(thousand)} Thousand`)
  if (rupees) parts.push(three(rupees))
  let words = parts.length ? `${parts.join(' ')} Rupees` : ''
  if (p) words += `${words ? ' and ' : ''}${two(p)} Paise`
  return `${words} Only`
}

export const PAYMENT_MODE_LABELS: Record<string, string> = {
  cash: 'Cash',
  upi: 'UPI',
  bank_transfer: 'Bank transfer',
  cheque: 'Cheque',
}
