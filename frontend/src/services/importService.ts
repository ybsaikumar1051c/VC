import type { ImportKind, ImportRowInput } from '@/lib/sheet'
import { http } from './api'

export type ImportStatus = 'ok' | 'duplicate' | 'error'

export interface ImportResultRow {
  line: number
  status: ImportStatus
  message?: string | null
  name?: string | null
  phone?: string | null
  year?: number
  festival?: string
  festival_new?: boolean
  donor?: 'new' | 'existing'
  /** How the known donor was found. */
  matched_by?: 'phone' | 'name' | null
  /** The donor's name in the app, when the file spells it differently. */
  saved_as?: string | null
  linked_previous?: boolean
  category?: string
  category_new?: boolean
  amount_paise?: number
  date?: string
  reference?: string
  id?: string
}

export interface ImportResult {
  kind: ImportKind
  dry_run: boolean
  rows: ImportResultRow[]
  festivals_created: { year: number; name: string }[]
  summary: {
    total: number
    ok: number
    duplicate: number
    error: number
    amount_paise: number
    years: Record<string, { count: number; amount_paise: number }>
    donors_new?: number
    donors_existing?: number
    categories_new?: string[]
  }
}

// Large files take a while: every row is matched and saved in the database.
const LONG = { timeout: 180_000 }

export const importService = {
  preview: (kind: ImportKind, rows: ImportRowInput[]) => http.post<ImportResult>('/imports/preview', { kind, rows }, LONG),
  run: (kind: ImportKind, rows: ImportRowInput[]) => http.post<ImportResult>('/imports', { kind, rows }, LONG),
}
