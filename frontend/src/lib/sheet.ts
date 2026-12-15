/**
 * Reading an Excel (.xlsx) or CSV file in the browser and guessing which
 * column is which. Cells are sent to the API as text; the server reads
 * amounts, dates and payment modes (see backend import_service.py).
 */

export type Cell = string | number | boolean | Date | null
export interface SheetTable {
  name: string
  rows: Cell[][]
}

export type ImportKind = 'chandha' | 'expense'
export type FieldKey = 'name' | 'phone' | 'area' | 'title' | 'category' | 'vendor' | 'amount' | 'year' | 'date' | 'payment_mode' | 'notes'

export interface FieldDef {
  key: FieldKey
  label: string
  required?: boolean
  hint?: string
  words: string[]
}

const NAME_WORDS = ['name', 'donor', 'devotee', 'person', 'peru', 'naam', 'పేరు', 'नाम', 'దాత']
const AMOUNT_WORDS = ['amount', 'amt', 'rs', 'rupees', 'chandha', 'chanda', 'donation', 'paid', 'మొత్తం', 'రూ', 'राशि', 'value', 'cost', 'price', 'total']
const COMMON: FieldDef[] = [
  { key: 'amount', label: 'Amount', required: true, hint: '₹1,000 or 1000 or 1,00,000/-', words: AMOUNT_WORDS },
  { key: 'year', label: 'Year', hint: 'Which festival year (2023, 2024…)', words: ['year', 'yr', 'sal', 'సంవత్సరం', 'वर्ष', 'festival'] },
  { key: 'date', label: 'Date', hint: 'DD-MM-YYYY', words: ['date', 'dt', 'తేదీ', 'तारीख', 'day', 'on'] },
  { key: 'payment_mode', label: 'Payment mode', hint: 'Cash, UPI, PhonePe, Cheque…', words: ['mode', 'payment', 'pay', 'method', 'via', 'upi/cash'] },
  { key: 'notes', label: 'Notes', words: ['notes', 'note', 'remark', 'remarks', 'comment', 'comments'] },
]

export const FIELDS: Record<ImportKind, FieldDef[]> = {
  chandha: [
    { key: 'name', label: 'Donor name', required: true, words: NAME_WORDS },
    { key: 'phone', label: 'Phone', hint: 'Used to find the same donor', words: ['phone', 'mobile', 'cell', 'contact', 'ph', 'mob', 'whatsapp', 'ఫోన్', 'फोन'] },
    { key: 'area', label: 'Area / street', words: ['area', 'street', 'colony', 'address', 'place', 'village', 'ward', 'lane', 'వీధి', 'ఏరియా'] },
    ...COMMON,
  ],
  expense: [
    { key: 'title', label: 'Bill / item', required: true, words: ['item', 'title', 'description', 'expense', 'particulars', 'details', 'purpose', 'bill', 'name', 'work'] },
    { key: 'category', label: 'Category', hint: 'Created if new', words: ['category', 'head', 'type', 'group'] },
    { key: 'vendor', label: 'Vendor / paid to', words: ['vendor', 'shop', 'paid to', 'supplier', 'party', 'to whom', 'store'] },
    ...COMMON,
  ],
}

const IGNORE = /^(s\.?\s?no\.?|sl\.?\s?no\.?|sr\.?\s?no\.?|no\.?|#|serial|receipt.*|id)$/i

/** Reads every sheet of an .xlsx, or the single table of a .csv. */
export async function readTables(file: File): Promise<SheetTable[]> {
  const name = file.name.toLowerCase()
  if (name.endsWith('.csv') || name.endsWith('.txt') || file.type === 'text/csv') {
    return [{ name: file.name, rows: parseCsv(await file.text()) }]
  }
  if (name.endsWith('.xls')) {
    throw new Error('Old .xls files cannot be read. In Excel use File → Save As → Excel Workbook (.xlsx) or CSV.')
  }
  if (!name.endsWith('.xlsx')) throw new Error('Choose an Excel (.xlsx) or CSV file.')
  const { default: readXlsxFile } = await import('read-excel-file/browser')
  const sheets = await readXlsxFile(file)
  return sheets.map((s) => ({ name: s.sheet, rows: s.data as Cell[][] }))
}

/** CSV with quotes, commas or semicolons, CRLF; strips a UTF-8 BOM. */
export function parseCsv(text: string): Cell[][] {
  text = text.replace(/^﻿/, '')
  const firstLine = text.split(/\r?\n/, 1)[0] ?? ''
  const sep = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : ','
  const rows: Cell[][] = []
  let row: Cell[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"' && cell === '') quoted = true
    else if (ch === sep) {
      row.push(cell.trim() || null)
      cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(cell.trim() || null)
      rows.push(row)
      row = []
      cell = ''
    } else cell += ch
  }
  if (cell !== '' || row.length) {
    row.push(cell.trim() || null)
    rows.push(row)
  }
  return rows.filter((r) => r.some((c) => c !== null && c !== ''))
}

const isBlank = (c: Cell) => c === null || c === undefined || (typeof c === 'string' && c.trim() === '')

/** The header is the first row (of the first 10) with at least two text cells; registers often have a title above it. */
export function findHeaderRow(rows: Cell[][]): number {
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const texts = rows[i].filter((c) => typeof c === 'string' && c.trim() !== '' && !/^[\d.,₹\s/-]+$/.test(c))
    if (texts.length >= 2) return i
  }
  return 0
}

export function columnLabels(rows: Cell[][], header: number): string[] {
  const width = Math.max(0, ...rows.slice(header, header + 50).map((r) => r.length))
  return Array.from({ length: width }, (_, i) => {
    const v = rows[header]?.[i]
    return isBlank(v) ? `Column ${String.fromCharCode(65 + (i % 26))}` : String(v).trim()
  })
}

function score(label: string, words: string[]): number {
  const l = label.toLowerCase().replace(/[_.:()]/g, ' ').replace(/\s+/g, ' ').trim()
  if (IGNORE.test(l)) return 0
  let best = 0
  for (const w of words) {
    if (l === w) best = Math.max(best, 3)
    else if (new RegExp(`(^|\\s)${w.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}(\\s|$)`).test(l)) best = Math.max(best, 2)
    else if (w.length > 3 && l.includes(w)) best = Math.max(best, 1)
  }
  return best
}

/** Best column for each field; one column is used once. */
export function guessMapping(kind: ImportKind, labels: string[], rows: Cell[][], header: number): Partial<Record<FieldKey, number>> {
  const pairs: { key: FieldKey; col: number; s: number }[] = []
  for (const f of FIELDS[kind]) labels.forEach((label, col) => {
    const s = score(label, f.words)
    if (s) pairs.push({ key: f.key, col, s })
  })
  pairs.sort((a, b) => b.s - a.s)
  const map: Partial<Record<FieldKey, number>> = {}
  const used = new Set<number>()
  for (const p of pairs) {
    if (map[p.key] !== undefined || used.has(p.col)) continue
    map[p.key] = p.col
    used.add(p.col)
  }
  // No amount header? Use the column whose cells are mostly numbers.
  if (map.amount === undefined) {
    const body = rows.slice(header + 1, header + 30)
    let bestCol = -1
    let bestCount = 0
    labels.forEach((_, col) => {
      if (used.has(col)) return
      const n = body.filter((r) => typeof r[col] === 'number' && (r[col] as number) > 9 && (r[col] as number) < 10_000_000 && !/^\d{10}$/.test(String(r[col]))).length
      if (n > bestCount) [bestCol, bestCount] = [col, n]
    })
    if (bestCol >= 0 && bestCount >= Math.min(3, body.length)) map.amount = bestCol
  }
  return map
}

/** Excel dates become ISO; whole numbers stay plain (no 9.848e9 for phones). */
export function cellToText(c: Cell): string | null {
  if (isBlank(c)) return null
  if (c instanceof Date) return Number.isNaN(c.getTime()) ? null : c.toISOString().slice(0, 10)
  if (typeof c === 'number') return Number.isInteger(c) ? String(c) : String(Math.round(c * 100) / 100)
  if (typeof c === 'boolean') return c ? 'yes' : 'no'
  return String(c).trim() || null
}

export type ImportRowInput = { line: number } & Partial<Record<FieldKey, string | null>>

/** Rows below the header, as the API expects; blank rows and total lines are dropped. */
export function buildRows(rows: Cell[][], header: number, map: Partial<Record<FieldKey, number>>, defaultYear: string | null): ImportRowInput[] {
  const out: ImportRowInput[] = []
  rows.forEach((r, index) => {
    if (index <= header) return
    const row: ImportRowInput = { line: index + 1 }
    let filled = 0
    for (const [key, col] of Object.entries(map) as [FieldKey, number][]) {
      const v = cellToText(r[col] ?? null)
      if (v !== null) filled++
      row[key] = v
    }
    if (!filled) return
    const label = (row.name ?? row.title ?? '').toLowerCase()
    if (/^(grand\s*)?total\b|^మొత్తం$/.test(label)) return // a "Total" line at the bottom
    if (!row.year && !row.date && defaultYear) row.year = defaultYear
    out.push(row)
  })
  return out
}

/** A sample file people can fill in. */
export function templateCsv(kind: ImportKind): string {
  const lines =
    kind === 'chandha'
      ? ['Name,Phone,Area,Amount,Year,Date,Payment mode,Notes', 'Ravi Kumar,9848012345,Gandhi Nagar,1116,2025,14-09-2025,Cash,', 'Sita Devi,9000011111,Main Road,501,2024,,PhonePe,']
      : ['Item,Category,Vendor,Amount,Year,Date,Payment mode,Notes', 'Ganesh idol,Idol & Decoration,Shiva Arts,25000,2025,01-09-2025,Cash,', 'Tent hire,Pandal & Tent,Sri Tents,8000,2025,,UPI,']
  return lines.join('\r\n') + '\r\n'
}
