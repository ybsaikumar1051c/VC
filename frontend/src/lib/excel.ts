/**
 * Formatted Excel (.xlsx) exports, made in the browser: a title, a coloured
 * header that stays on screen and repeats on every printed page, borders on
 * every cell (so blank columns can be filled in by hand after printing),
 * rupee amounts and a total line. Printing fits all columns on the page width.
 */
import type { Feature, FileContent, SheetData } from 'write-excel-file/browser'

// Cells are built loosely and handed to the writer as SheetData.
type Cell = Record<string, unknown>
type Row = Cell[]

export type ExportValue = string | number | Date | null | undefined

export interface ExportColumn<T> {
  key: string
  header: string
  /** Width in characters. */
  width?: number
  /** money: a number of rupees, shown as ₹1,00,000 and totalled. */
  type?: 'text' | 'money' | 'number' | 'date'
  value: (row: T) => ExportValue
  /** Ticked when the dialog first opens. */
  default?: boolean
}

export interface ExcelOptions<T> {
  fileName: string
  title: string
  /** Shown under the title, e.g. the committee, festival and filter. */
  subtitle?: string
  sheetName?: string
  columns: ExportColumn<T>[]
  rows: T[]
  /** Empty columns with only a header, to write in by hand. */
  blankColumns?: string[]
  /** Taller rows, with room to write. */
  writingSpace?: boolean
  /** Empty numbered rows after the list, to add entries by hand. */
  extraRows?: number
}

const BORDER = '#9CA3AF'
const HEADER_FILL = '#FDE7D3'
const HEADER_TEXT = '#7C2D12'
const ZEBRA = '#F9FAFB'
// Indian grouping: ₹1,00,000 and ₹1,00,00,000.
const MONEY = '[>=10000000]"₹"##\\,##\\,##\\,##0;[>=100000]"₹"##\\,##\\,##0;"₹"#,##0'
const DATE = 'dd-mm-yyyy'

const bordered = { borderStyle: 'thin', borderColor: BORDER } as const

/** Excel would treat text starting with these as a formula. */
function safeText(v: string): string {
  return /^[=+\-@\t\r]/.test(v) ? `'${v}` : v
}

function toDate(v: ExportValue): Date | null {
  if (v instanceof Date) return v
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) {
    const d = new Date(`${v.slice(0, 10)}T00:00:00Z`)
    return Number.isNaN(d.getTime()) ? null : d
  }
  return null
}

/** Fit all columns on the printed page width, repeat the header row on each page. */
function printSetup(headerRow: number, landscape: boolean): Feature<FileContent | string> {
  return {
    files: {
      transform: {
        'xl/worksheets/sheet{id}.xml': {
          transform: (xml) => {
            let out = xml
            if (!out.includes('<sheetPr')) out = out.replace(/(<worksheet\b[^>]*>)/, '$1<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>')
            const setup = `<pageSetup paperSize="9"${landscape ? ' orientation="landscape"' : ''} fitToWidth="1" fitToHeight="0"/>`
            if (out.includes('<pageSetup')) out = out.replace(/<pageSetup\b[^>]*\/>/, setup)
            else if (out.includes('<pageMargins')) out = out.replace(/(<pageMargins\b[^>]*\/>)/, `$1${setup}`)
            return out
          },
        },
        'xl/workbook.xml': {
          transform: (xml) => {
            const name = `<definedName name="_xlnm.Print_Titles" localSheetId="0">'Sheet1'!$${headerRow}:$${headerRow}</definedName>`
            if (xml.includes('<definedNames/>')) return xml.replace('<definedNames/>', `<definedNames>${name}</definedNames>`)
            if (xml.includes('</definedNames>')) return xml.replace('</definedNames>', `${name}</definedNames>`)
            return xml.replace('</sheets>', `</sheets><definedNames>${name}</definedNames>`)
          },
        },
      },
    },
  }
}

export function buildSheet<T>({ title, subtitle, columns, rows, blankColumns = [], writingSpace, extraRows = 0 }: Omit<ExcelOptions<T>, 'fileName'>) {
  const width = 1 + columns.length + blankColumns.length
  const data: Row[] = []

  data.push([{ value: title, fontWeight: 'bold', fontSize: 15, textColor: HEADER_TEXT, columnSpan: width, height: 26, alignVertical: 'center' }])
  data.push([{ value: subtitle ?? '', fontSize: 10, textColor: '#4B5563', columnSpan: width, height: 18 }])
  data.push([])

  const header: Row = [
    { value: 'S.No', fontWeight: 'bold', backgroundColor: HEADER_FILL, textColor: HEADER_TEXT, align: 'center', alignVertical: 'center', ...bordered },
    ...columns.map((c) => ({
      value: c.header,
      fontWeight: 'bold' as const,
      backgroundColor: HEADER_FILL,
      textColor: HEADER_TEXT,
      align: c.type === 'money' || c.type === 'number' ? ('right' as const) : ('left' as const),
      alignVertical: 'center' as const,
      wrap: true,
      ...bordered,
    })),
    ...blankColumns.map((h) => ({ value: h, fontWeight: 'bold' as const, backgroundColor: HEADER_FILL, textColor: HEADER_TEXT, align: 'center' as const, alignVertical: 'center' as const, wrap: true, ...bordered })),
  ]
  header[0] = { ...header[0], height: 24 }
  data.push(header)
  const headerRow = data.length

  const rowHeight = writingSpace ? 26 : 18
  rows.forEach((r, i) => {
    const fill: Cell = i % 2 === 1 ? { backgroundColor: ZEBRA } : {}
    const line: Row = [{ value: i + 1, type: Number, align: 'center', alignVertical: 'center', textColor: '#6B7280', height: rowHeight, ...bordered, ...fill }]
    for (const c of columns) {
      const v = c.value(r)
      const base: Cell = { alignVertical: 'center', ...bordered, ...fill }
      if (c.type === 'money' || c.type === 'number') {
        const n = typeof v === 'number' ? v : v === null || v === undefined || v === '' ? null : Number(v)
        line.push(n === null || Number.isNaN(n) ? { value: undefined, ...base } : { value: n, type: Number, format: c.type === 'money' ? MONEY : '#,##0', align: 'right', ...base })
      } else if (c.type === 'date') {
        const d = toDate(v)
        line.push(d ? { value: d, type: Date, format: DATE, align: 'left', ...base } : { value: undefined, ...base })
      } else {
        line.push({ value: v === null || v === undefined || v === '' ? null : safeText(String(v)), type: String, wrap: true, ...base })
      }
    }
    for (let b = 0; b < blankColumns.length; b++) line.push({ value: undefined, ...bordered, ...fill })
    data.push(line)
  })

  const extra = Math.max(0, Math.min(500, extraRows))
  for (let i = 0; i < extra; i++) {
    const n = rows.length + i
    const fill: Cell = n % 2 === 1 ? { backgroundColor: ZEBRA } : {}
    const line: Row = [{ value: n + 1, type: Number, align: 'center', alignVertical: 'center', textColor: '#6B7280', height: rowHeight, ...bordered, ...fill }]
    for (let c = 0; c < columns.length + blankColumns.length; c++) line.push({ value: undefined, ...bordered, ...fill })
    data.push(line)
  }

  // Total line under the money columns.
  if (rows.length && columns.some((c) => c.type === 'money')) {
    const totalStyle = { fontWeight: 'bold' as const, backgroundColor: HEADER_FILL, textColor: HEADER_TEXT, alignVertical: 'center' as const, ...bordered, topBorderStyle: 'medium' as const, topBorderColor: HEADER_TEXT }
    const line: Row = [{ value: undefined, height: 22, ...totalStyle }]
    let labelled = false
    for (const c of columns) {
      if (c.type === 'money') {
        const sum = rows.reduce((s, r) => {
          const v = c.value(r)
          const n = typeof v === 'number' ? v : Number(v)
          return s + (Number.isFinite(n) ? n : 0)
        }, 0)
        line.push({ value: sum, type: Number, format: MONEY, align: 'right', ...totalStyle })
      } else if (!labelled) {
        line.push({ value: `Total (${rows.length})`, type: String, ...totalStyle })
        labelled = true
      } else line.push({ value: undefined, ...totalStyle })
    }
    for (let b = 0; b < blankColumns.length; b++) line.push({ value: undefined, ...totalStyle })
    data.push(line)
  }

  const widths = [6, ...columns.map((c) => c.width ?? 16), ...blankColumns.map((h) => Math.max(16, h.length + 4))]
  return { data: data as unknown as SheetData, widths, headerRow, landscape: widths.reduce((s, w) => s + w, 0) > 95 }
}

export async function downloadExcel<T>(opts: ExcelOptions<T>) {
  const { default: writeXlsxFile } = await import('write-excel-file/browser')
  const { data, widths, headerRow, landscape } = buildSheet(opts)
  const lastCol = widths.length
  await writeXlsxFile(data, {
    sheet: 'Sheet1',
    columns: widths.map((width) => ({ width })),
    stickyRowsCount: headerRow,
    orientation: landscape ? 'landscape' : undefined,
    autoFilter: opts.rows.length ? { from: { row: headerRow, column: 1 }, to: { row: headerRow + opts.rows.length, column: lastCol } } : undefined,
  }, {
    fontFamily: 'Calibri',
    fontSize: 11,
    features: [printSetup(headerRow, landscape)],
  }).toFile(opts.fileName.endsWith('.xlsx') ? opts.fileName : `${opts.fileName}.xlsx`)
}
