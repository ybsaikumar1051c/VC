import { useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import {
  AlertTriangle,
  CalendarPlus,
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  HandCoins,
  Link2,
  Loader2,
  ReceiptIndianRupee,
  RotateCcw,
  Upload,
  UserPlus,
  UserCheck,
  XCircle,
} from 'lucide-react'
import { Page } from '@/components/common/Motion'
import { PageHeader } from '@/components/common/PageHeader'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs } from '@/components/ui/misc'
import { Select } from '@/components/ui/select'
import { useAuth } from '@/hooks/useAuth'
import { notifyDataChanged } from '@/hooks/useFetch'
import { cn } from '@/lib/utils'
import {
  FIELDS,
  buildRows,
  cellToText,
  columnLabels,
  findHeaderRow,
  guessMapping,
  readTables,
  templateCsv,
  type FieldKey,
  type ImportKind,
  type SheetTable,
} from '@/lib/sheet'
import { errorMessage } from '@/services/api'
import { importService, type ImportResult, type ImportResultRow } from '@/services/importService'
import { formatINR } from '@/utils/currency'
import { formatDate } from '@/utils/date'

const NONE = '__none__'
type RowFilter = 'all' | 'ok' | 'duplicate' | 'error'

export default function ImportData() {
  const { festival, refresh } = useAuth()
  const [kind, setKind] = useState<ImportKind>('chandha')
  const [fileName, setFileName] = useState<string | null>(null)
  const [tables, setTables] = useState<SheetTable[]>([])
  const [sheetIndex, setSheetIndex] = useState(0)
  const [header, setHeader] = useState(0)
  const [mapping, setMapping] = useState<Partial<Record<FieldKey, number>>>({})
  const [defaultYear, setDefaultYear] = useState<string>(String(festival?.year ?? new Date().getFullYear()))
  const [reading, setReading] = useState(false)
  const [busy, setBusy] = useState<'preview' | 'import' | null>(null)
  const [preview, setPreview] = useState<ImportResult | null>(null)
  const [done, setDone] = useState<ImportResult | null>(null)
  const [filter, setFilter] = useState<RowFilter>('all')
  const [confirm, setConfirm] = useState(false)
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const table = tables[sheetIndex]
  const labels = useMemo(() => (table ? columnLabels(table.rows, header) : []), [table, header])
  const rows = useMemo(() => (table ? buildRows(table.rows, header, mapping, mapping.year === undefined ? defaultYear : null) : []), [table, header, mapping, defaultYear])
  const fields = FIELDS[kind]
  const missing = fields.filter((f) => f.required && mapping[f.key] === undefined)

  const thisYear = new Date().getFullYear()
  const yearOptions = Array.from({ length: 15 }, (_, i) => String(Math.max(thisYear, festival?.year ?? thisYear) - i)).map((y) => ({ value: y, label: y }))

  const applyTable = (t: SheetTable | undefined, k: ImportKind) => {
    if (!t) return
    const h = findHeaderRow(t.rows)
    setHeader(h)
    setMapping(guessMapping(k, columnLabels(t.rows, h), t.rows, h))
    setPreview(null)
  }

  const onFile = async (file: File | undefined) => {
    if (!file) return
    if (file.size > 15 * 1024 * 1024) {
      toast.error('That file is larger than 15 MB. Split it into smaller files.')
      return
    }
    setReading(true)
    setDone(null)
    try {
      const read = (await readTables(file)).filter((t) => t.rows.length > 0)
      if (!read.length) throw new Error('The file is empty.')
      // Pick the sheet whose columns look most like this import.
      const scored = read.map((t, i) => {
        const h = findHeaderRow(t.rows)
        return { i, n: Object.keys(guessMapping(kind, columnLabels(t.rows, h), t.rows, h)).length }
      })
      const best = scored.sort((a, b) => b.n - a.n)[0].i
      setTables(read)
      setFileName(file.name)
      setSheetIndex(best)
      applyTable(read[best], kind)
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setReading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  const changeKind = (k: ImportKind) => {
    setKind(k)
    setDone(null)
    applyTable(table, k)
  }

  const reset = () => {
    setTables([])
    setFileName(null)
    setPreview(null)
    setDone(null)
    setMapping({})
  }

  const runPreview = async () => {
    if (!rows.length) {
      toast.error('No rows found under the header row.')
      return
    }
    if (rows.length > 2000) {
      toast.error(`The sheet has ${rows.length} rows. Import at most 2000 at a time: split the file.`)
      return
    }
    setBusy('preview')
    try {
      setPreview(await importService.preview(kind, rows))
      setFilter('all')
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  const runImport = async () => {
    setBusy('import')
    try {
      const result = await importService.run(kind, rows)
      setDone(result)
      setPreview(null)
      notifyDataChanged()
      if (result.festivals_created.length) await refresh()
      toast.success(`${result.summary.ok} ${kind === 'chandha' ? 'Chandha entries' : 'bills'} imported`)
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  const download = () => {
    const blob = new Blob([templateCsv(kind)], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = kind === 'chandha' ? 'chandha-import-template.csv' : 'bills-import-template.csv'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }

  const setField = (key: FieldKey, value: string) => {
    setMapping((m) => {
      const next = { ...m }
      if (value === NONE) delete next[key]
      else {
        const col = Number(value)
        for (const k of Object.keys(next) as FieldKey[]) if (next[k] === col) delete next[k] // a column feeds one field
        next[key] = col
      }
      return next
    })
    setPreview(null)
  }

  const columnOptions = [{ value: NONE, label: <span className="text-muted-foreground">Not in this file</span> }, ...labels.map((l, i) => ({ value: String(i), label: l, hint: sampleOf(table, header, i) }))]

  return (
    <Page>
      <PageHeader
        title="Import from Excel"
        description="Bring old registers into the app: donors and their Chandha for any year, or bills."
        actions={
          <Button variant="outline" onClick={download}>
            <Download /> Sample file
          </Button>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>1. What is in the file?</CardTitle>
          <CardDescription>
            {kind === 'chandha'
              ? 'Each row is one donation. If a donor with the same phone number is already in the app, the Chandha is added to that donor (no new donor). With no phone, the name is used. Only donors not found are created. Chandha is saved as Collected, with a receipt.'
              : 'Each row is one bill. Bills are saved as Pending approval and then approved and paid as usual. A category not found is created.'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs
            id="import-kind"
            value={kind}
            onChange={changeKind}
            options={[
              { value: 'chandha', label: <span className="flex items-center gap-1.5"><HandCoins className="h-4 w-4" /> Chandha<span className="hidden sm:inline"> (donors)</span></span> },
              { value: 'expense', label: <span className="flex items-center gap-1.5"><ReceiptIndianRupee className="h-4 w-4" /> Bills<span className="hidden sm:inline"> (expenses)</span></span> },
            ]}
          />
        </CardContent>
      </Card>

      <AnimatePresence mode="popLayout" initial={false}>
        {done ? (
          <motion.div key="done" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <DoneCard result={done} onAgain={reset} />
          </motion.div>
        ) : !table ? (
          <motion.div key="pick" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <Card>
              <CardHeader>
                <CardTitle>2. Choose the file</CardTitle>
                <CardDescription>Excel (.xlsx) or CSV. The first row with column names is used as the header.</CardDescription>
              </CardHeader>
              <CardContent>
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  onDragOver={(e) => {
                    e.preventDefault()
                    setDragging(true)
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault()
                    setDragging(false)
                    void onFile(e.dataTransfer.files[0])
                  }}
                  className={cn(
                    'flex w-full flex-col items-center gap-3 rounded-2xl border-2 border-dashed px-6 py-12 text-center transition-colors',
                    dragging ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/50 hover:bg-muted/40',
                  )}
                >
                  {reading ? <Loader2 className="h-10 w-10 animate-spin text-primary" /> : <FileSpreadsheet className="h-10 w-10 text-primary" />}
                  <span className="text-base font-semibold">{reading ? 'Reading the file…' : 'Choose or drop an Excel / CSV file'}</span>
                  <span className="text-sm text-muted-foreground">
                    Columns like {kind === 'chandha' ? 'Name, Phone, Amount, Year' : 'Item, Category, Amount, Date'}. Telugu headers work too.
                  </span>
                </button>
                <input
                  ref={inputRef}
                  type="file"
                  accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  className="hidden"
                  aria-label="Choose file to import"
                  onChange={(e) => void onFile(e.target.files?.[0])}
                />
              </CardContent>
            </Card>
          </motion.div>
        ) : (
          <motion.div key="map" className="space-y-6" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <Card>
              <CardHeader className="flex-row flex-wrap items-start justify-between gap-3 space-y-0">
                <div className="space-y-1.5">
                  <CardTitle>2. Match the columns</CardTitle>
                  <CardDescription>
                    <span className="font-medium text-foreground">{fileName}</span> · {rows.length} row{rows.length === 1 ? '' : 's'} found. Check each field points to the right column.
                  </CardDescription>
                </div>
                <Button variant="ghost" size="sm" onClick={reset}>
                  <RotateCcw /> Other file
                </Button>
              </CardHeader>
              <CardContent className="space-y-5">
                {tables.length > 1 && (
                  <div className="max-w-xs space-y-1.5">
                    <p className="text-sm font-medium">Sheet</p>
                    <Select
                      aria-label="Sheet"
                      value={String(sheetIndex)}
                      onValueChange={(v) => {
                        setSheetIndex(Number(v))
                        applyTable(tables[Number(v)], kind)
                      }}
                      options={tables.map((t, i) => ({ value: String(i), label: t.name, hint: `${t.rows.length} rows` }))}
                    />
                  </div>
                )}
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {fields.map((f) => (
                    <div key={f.key} className="space-y-1.5">
                      <p className="text-sm font-medium">
                        {f.label}
                        {f.required && <span className="ml-0.5 text-destructive">*</span>}
                      </p>
                      <Select
                        aria-label={f.label}
                        value={mapping[f.key] === undefined ? NONE : String(mapping[f.key])}
                        onValueChange={(v) => setField(f.key, v)}
                        options={columnOptions}
                        invalid={f.required && mapping[f.key] === undefined}
                      />
                      {f.key === 'year' && mapping.year === undefined ? (
                        <div className="flex items-center gap-2 pt-1 text-xs text-muted-foreground">
                          <span className="shrink-0">Rows without a date go to</span>
                          <Select size="sm" aria-label="Year for rows without a year" value={defaultYear} onValueChange={setDefaultYear} options={yearOptions} className="w-24" />
                        </div>
                      ) : (
                        f.hint && <p className="text-xs text-muted-foreground">{f.hint}</p>
                      )}
                    </div>
                  ))}
                </div>
                {missing.length > 0 && (
                  <p className="flex items-center gap-2 text-sm text-destructive">
                    <AlertTriangle className="h-4 w-4" /> Choose the column for: {missing.map((f) => f.label).join(', ')}
                  </p>
                )}
                <SamplePreview table={table} header={header} mapping={mapping} kind={kind} />
                <div className="flex flex-wrap items-center gap-3">
                  <Button onClick={runPreview} disabled={!!missing.length || !rows.length || busy !== null}>
                    {busy === 'preview' ? <Loader2 className="animate-spin" /> : <CheckCircle2 />} Check {rows.length} rows
                  </Button>
                  <span className="text-xs text-muted-foreground">Nothing is saved until you press Import.</span>
                </div>
              </CardContent>
            </Card>

            {preview && (
              <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
                <Card>
                  <CardHeader>
                    <CardTitle>3. Check and import</CardTitle>
                    <CardDescription>This is exactly what will be saved.</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-5">
                    <SummaryTiles result={preview} />
                    <Tabs
                      id="import-filter"
                      value={filter}
                      onChange={setFilter}
                      options={[
                        { value: 'all', label: 'All', count: preview.summary.total },
                        { value: 'ok', label: 'Ready', count: preview.summary.ok },
                        { value: 'duplicate', label: 'Already imported', count: preview.summary.duplicate },
                        { value: 'error', label: 'Problems', count: preview.summary.error },
                      ]}
                    />
                    <ResultTable rows={preview.rows.filter((r) => filter === 'all' || r.status === filter)} kind={kind} />
                    <div className="flex flex-wrap items-center gap-3 border-t pt-4">
                      <Button onClick={() => setConfirm(true)} disabled={!preview.summary.ok || busy !== null}>
                        {busy === 'import' ? <Loader2 className="animate-spin" /> : <Upload />} Import {preview.summary.ok} row{preview.summary.ok === 1 ? '' : 's'}
                      </Button>
                      {preview.summary.error > 0 && (
                        <span className="text-sm text-muted-foreground">
                          {preview.summary.error} row{preview.summary.error === 1 ? '' : 's'} with problems will be skipped. Fix them in the file and import it again later; rows already imported are skipped.
                        </span>
                      )}
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={`Import ${preview?.summary.ok ?? 0} ${kind === 'chandha' ? 'Chandha entries' : 'bills'}?`}
        description={
          kind === 'chandha'
            ? `${formatINR(preview?.summary.amount_paise ?? 0)} will be added to the ledger as Collected, with receipts.${preview?.festivals_created.length ? ` New years will be created: ${preview.festivals_created.map((f) => f.year).join(', ')}.` : ''} Mistakes are fixed later by cancelling the Chandha (the ledger keeps a reversal).`
            : `${formatINR(preview?.summary.amount_paise ?? 0)} of bills will wait for approval.${preview?.festivals_created.length ? ` New years will be created: ${preview.festivals_created.map((f) => f.year).join(', ')}.` : ''}`
        }
        confirmLabel="Import"
        onConfirm={runImport}
      />
    </Page>
  )
}

function sampleOf(table: SheetTable | undefined, header: number, col: number): string | undefined {
  if (!table) return undefined
  const values = table.rows
    .slice(header + 1, header + 6)
    .map((r) => cellToText(r[col] ?? null))
    .filter(Boolean)
    .slice(0, 2)
  return values.length ? `e.g. ${values.join(', ')}`.slice(0, 60) : undefined
}

function SamplePreview({ table, header, mapping, kind }: { table: SheetTable; header: number; mapping: Partial<Record<FieldKey, number>>; kind: ImportKind }) {
  const used = FIELDS[kind].filter((f) => mapping[f.key] !== undefined)
  const sample = table.rows.slice(header + 1).filter((r) => r.some((c) => cellToText(c) !== null)).slice(0, 3)
  if (!used.length || !sample.length) return null
  return (
    <div className="overflow-x-auto rounded-xl border">
      <p className="border-b bg-muted/40 px-3 py-2 text-xs font-medium text-muted-foreground">First rows, as read</p>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
            {used.map((f) => (
              <th key={f.key} className="px-3 py-2 font-semibold">{f.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sample.map((r, i) => (
            <tr key={i} className="border-b last:border-0">
              {used.map((f) => (
                <td key={f.key} className="max-w-[14rem] truncate px-3 py-2">{cellToText(r[mapping[f.key]!] ?? null) ?? <span className="text-muted-foreground">–</span>}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Tile({ icon: Icon, label, value, tone }: { icon: typeof CheckCircle2; label: string; value: React.ReactNode; tone?: 'good' | 'warn' | 'bad' }) {
  return (
    <div className="rounded-xl bg-muted/50 p-3">
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Icon className={cn('h-3.5 w-3.5', tone === 'good' && 'text-success', tone === 'warn' && 'text-amber-600', tone === 'bad' && 'text-destructive')} />
        {label}
      </p>
      <p className="mt-1 text-lg font-semibold tabular">{value}</p>
    </div>
  )
}

function SummaryTiles({ result }: { result: ImportResult }) {
  const s = result.summary
  const years = Object.entries(s.years)
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Tile icon={CheckCircle2} tone="good" label="Ready to import" value={s.ok} />
        <Tile icon={HandCoins} label="Total amount" value={formatINR(s.amount_paise)} />
        {result.kind === 'chandha' ? (
          <>
            <Tile icon={UserPlus} label="New donors" value={s.donors_new ?? 0} />
            <Tile icon={UserCheck} label="Added to existing donors" value={s.donors_existing ?? 0} />
          </>
        ) : (
          <>
            <Tile icon={Copy} tone={s.duplicate ? 'warn' : undefined} label="Already imported" value={s.duplicate} />
            <Tile icon={XCircle} tone={s.error ? 'bad' : undefined} label="Problems" value={s.error} />
          </>
        )}
      </div>
      {years.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {years.map(([year, y]) => (
            <Badge key={year} variant="outline" className="py-1">
              {year}: {y.count} · {formatINR(y.amount_paise)}
            </Badge>
          ))}
        </div>
      )}
      {result.festivals_created.length > 0 && (
        <p className="flex items-start gap-2 rounded-xl bg-blue-500/10 p-3 text-sm text-blue-800 dark:text-blue-200">
          <CalendarPlus className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            {result.dry_run ? 'Will create' : 'Created'} {result.festivals_created.map((f) => f.name).join(', ')} (not active), with this year's committee and categories, linked to the other years.
          </span>
        </p>
      )}
      {!!result.summary.categories_new?.length && (
        <p className="text-sm text-muted-foreground">New categories: {result.summary.categories_new.join(', ')}</p>
      )}
    </div>
  )
}

function StatusCell({ row, kind }: { row: ImportResultRow; kind: ImportKind }) {
  if (row.status === 'error') return <Badge variant="destructive"><XCircle /> Problem</Badge>
  if (row.status === 'duplicate') return <Badge variant="muted"><Copy /> Already imported</Badge>
  if (kind === 'chandha')
    return row.donor === 'new' ? (
      <Badge variant="info"><UserPlus /> New donor</Badge>
    ) : (
      <Badge variant="success" title="Chandha is added to the donor already in the app; no new donor is made">
        <UserCheck /> Known donor{row.matched_by === 'phone' ? ' · same phone' : row.matched_by === 'name' ? ' · same name' : ''}
      </Badge>
    )
  return row.category_new ? <Badge variant="info">New category</Badge> : <Badge variant="success"><CheckCircle2 /> Ready</Badge>
}

function ResultTable({ rows, kind }: { rows: ImportResultRow[]; kind: ImportKind }) {
  const [limit, setLimit] = useState(100)
  if (!rows.length) return <p className="py-6 text-center text-sm text-muted-foreground">No rows here.</p>
  return (
    <div className="overflow-x-auto rounded-xl border">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
            <th className="hidden px-3 py-2 font-semibold sm:table-cell">Row</th>
            <th className="px-3 py-2 font-semibold">{kind === 'chandha' ? 'Donor' : 'Bill'}</th>
            <th className="hidden px-3 py-2 font-semibold sm:table-cell">Year</th>
            <th className="px-3 py-2 text-right font-semibold">Amount</th>
            <th className="hidden px-3 py-2 font-semibold sm:table-cell">Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, limit).map((r) => (
            <tr key={r.line} className={cn('border-b align-top last:border-0', r.status === 'error' && 'bg-destructive/5')}>
              <td className="hidden px-3 py-2 tabular text-muted-foreground sm:table-cell">{r.line}</td>
              <td className="px-3 py-2">
                <p className="font-medium">{r.name ?? '–'}</p>
                {/* phones: year and status under the name instead of their own columns */}
                <div className="mt-1 flex flex-wrap items-center gap-1.5 sm:hidden">
                  <StatusCell row={r} kind={kind} />
                  <span className="text-xs text-muted-foreground">
                    Row {r.line}
                    {r.year ? ` · ${r.year}${r.festival_new ? ' (new)' : ''}` : ''}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  {[r.phone, kind === 'expense' ? r.category : null, r.date ? formatDate(r.date) : null].filter(Boolean).join(' · ')}
                </p>
                {r.message && (
                  <p className={cn('mt-0.5 flex items-start gap-1 text-xs', r.status === 'error' ? 'text-destructive' : 'text-amber-700 dark:text-amber-300')}>
                    <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" /> {r.message}
                  </p>
                )}
                {r.saved_as && (
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                    <UserCheck className="h-3 w-3" /> Added to {r.saved_as}{r.matched_by === 'phone' ? ' (same phone)' : ''}
                  </p>
                )}
                {r.linked_previous && (
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                    <Link2 className="h-3 w-3" /> Linked to the same donor the year before
                  </p>
                )}
              </td>
              <td className="hidden px-3 py-2 tabular sm:table-cell">
                {r.year ?? '–'}
                {r.festival_new && <span className="ml-1 text-xs text-blue-700 dark:text-blue-300">(new)</span>}
              </td>
              <td className="whitespace-nowrap px-3 py-2 text-right tabular">{r.amount_paise ? formatINR(r.amount_paise) : '–'}</td>
              <td className="hidden px-3 py-2 sm:table-cell"><StatusCell row={r} kind={kind} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > limit && (
        <div className="border-t p-2 text-center">
          <Button variant="ghost" size="sm" onClick={() => setLimit((l) => l + 200)}>
            Show more ({rows.length - limit} left)
          </Button>
        </div>
      )}
    </div>
  )
}

function DoneCard({ result, onAgain }: { result: ImportResult; onAgain: () => void }) {
  const s = result.summary
  return (
    <Card>
      <CardContent className="space-y-5 pt-6">
        <div className="flex items-center gap-3">
          <motion.div initial={{ scale: 0.5 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 300, damping: 18 }}>
            <CheckCircle2 className="h-10 w-10 text-success" />
          </motion.div>
          <div>
            <p className="text-lg font-semibold">
              {s.ok} {result.kind === 'chandha' ? 'Chandha entries' : 'bills'} imported
            </p>
            <p className="text-sm text-muted-foreground">
              {[s.duplicate ? `${s.duplicate} already there (skipped)` : null, s.error ? `${s.error} with problems (skipped)` : null].filter(Boolean).join(' · ') || 'Every row was imported.'}
            </p>
          </div>
        </div>
        <SummaryTiles result={result} />
        {s.error > 0 && <ResultTable rows={result.rows.filter((r) => r.status === 'error')} kind={result.kind} />}
        <div className="flex flex-wrap gap-2">
          {result.kind === 'chandha' ? (
            <>
              <Button asChild><Link to="/collections"><HandCoins /> See Chandha</Link></Button>
              <Button asChild variant="outline"><Link to="/donors">Donors</Link></Button>
            </>
          ) : (
            <Button asChild><Link to="/expenses"><ReceiptIndianRupee /> See bills to approve</Link></Button>
          )}
          <Button variant="ghost" onClick={onAgain}><RotateCcw /> Import another file</Button>
        </div>
        {result.festivals_created.length > 0 && (
          <p className="text-xs text-muted-foreground">Old years are in the year picker at the top. Switch to a year to see its donors and Chandha.</p>
        )}
      </CardContent>
    </Card>
  )
}
