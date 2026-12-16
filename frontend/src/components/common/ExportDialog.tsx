import { useEffect, useState } from 'react'
import { FileSpreadsheet, FileText, Plus, Rows3, X } from 'lucide-react'
import { toast } from 'sonner'
import { Dialog } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/misc'
import { Checkbox } from '@/components/common/DataTable'
import { useAuth } from '@/hooks/useAuth'
import { downloadExcel, type ExportColumn } from '@/lib/excel'
import { downloadListPdf } from '@/lib/pdf'
import { errorMessage } from '@/services/api'
import { cn } from '@/lib/utils'

export interface ExportScope<T> {
  value: string
  label: string
  hint?: string
  rows: () => Promise<T[]>
}

interface Saved {
  columns: string[]
  blank: string[]
  writing: boolean
  extraRows?: number
}

const ROW_CHOICES = [0, 5, 10, 20, 50]
const BLANK_SUGGESTIONS = ['Amount received', 'Signature', 'Remarks', 'Date', 'Phone']

function load(key: string): Saved | null {
  try {
    const v = JSON.parse(localStorage.getItem(`vf-export:${key}`) ?? 'null')
    return v && Array.isArray(v.columns) && Array.isArray(v.blank) ? v : null
  } catch {
    return null
  }
}

/**
 * Export a list to a formatted Excel sheet: pick the columns, add empty
 * columns to write in by hand after printing, choose which records.
 */
export function ExportDialog<T>({
  open,
  onOpenChange,
  storageKey,
  title,
  fileName,
  filterLabel,
  columns,
  scopes: givenScopes,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Remembers the choices per list. */
  storageKey: string
  /** Sheet title, e.g. "Chandha collections". */
  title: string
  fileName: string
  /** What the current tab/search shows, for the subtitle. */
  filterLabel?: string
  columns: ExportColumn<T>[]
  scopes: ExportScope<T>[]
}) {
  const { festival } = useAuth()
  const scopes: ExportScope<T>[] = [
    ...givenScopes,
    { value: 'empty', label: 'Empty sheet (no records)', hint: 'Only the column headings and empty rows, to fill in by hand', rows: async () => [] },
  ]
  const [chosen, setChosen] = useState<string[]>([])
  const [blank, setBlank] = useState<string[]>([])
  const [writing, setWriting] = useState(true)
  const [scope, setScope] = useState(scopes[0]?.value ?? '')
  const [newBlank, setNewBlank] = useState('')
  const [extraRows, setExtraRows] = useState(0)
  const [busy, setBusy] = useState<'excel' | 'pdf' | null>(null)

  useEffect(() => {
    if (!open) return
    const saved = load(storageKey)
    const keys = new Set(columns.map((c) => c.key))
    setChosen(saved ? saved.columns.filter((k) => keys.has(k)) : columns.filter((c) => c.default !== false).map((c) => c.key))
    setBlank(saved?.blank ?? [])
    setWriting(saved?.writing ?? true)
    setExtraRows(saved?.extraRows ?? 0)
    setScope(scopes[0]?.value ?? '')
    setNewBlank('')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const addBlank = (name: string) => {
    const n = name.trim()
    if (!n) return
    setBlank((b) => (b.some((x) => x.toLowerCase() === n.toLowerCase()) ? b : [...b, n]))
    setNewBlank('')
  }

  const toggle = (key: string, on: boolean) =>
    setChosen((c) => (on ? columns.filter((col) => c.includes(col.key) || col.key === key).map((col) => col.key) : c.filter((k) => k !== key)))

  async function run(format: 'excel' | 'pdf') {
    const s = scopes.find((x) => x.value === scope) ?? scopes[0]
    const cols = columns.filter((c) => chosen.includes(c.key))
    if (!cols.length && !blank.length) {
      toast.error('Choose at least one column.')
      return
    }
    if (s.value === 'empty' && !extraRows) {
      toast.error('Choose how many empty rows the sheet should have.')
      return
    }
    setBusy(format)
    try {
      const rows = await s.rows()
      const parts = [festival?.committee_name, festival ? (festival.name.includes(String(festival.year)) ? festival.name : `${festival.name} ${festival.year}`) : null, s.value === 'filtered' ? filterLabel : s.value === 'empty' ? null : s.label, s.value === 'empty' ? null : `${rows.length} records`, `Exported ${new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}`]
      const sheet = {
        fileName: `${fileName}-${s.value}`,
        title,
        subtitle: parts.filter(Boolean).join('  ·  '),
        columns: cols,
        rows,
        blankColumns: blank,
        writingSpace: writing,
        extraRows,
      }
      if (format === 'pdf') await downloadListPdf(sheet)
      else await downloadExcel(sheet)
      try {
        localStorage.setItem(`vf-export:${storageKey}`, JSON.stringify({ columns: chosen, blank, writing, extraRows } satisfies Saved))
      } catch {
        /* storage unavailable */
      }
      toast.success(s.value === 'empty' ? `Empty sheet ready: ${extraRows} rows` : format === 'pdf' ? `PDF ready: ${rows.length} records` : `Exported ${rows.length} records`)
      onOpenChange(false)
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !busy && onOpenChange(o)}
      title={`Export ${title}`}
      description="Download as Excel or PDF, ready to print. Add empty columns and rows to write in by hand."
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={!!busy}>
            Cancel
          </Button>
          <Button variant="outline" onClick={() => run('pdf')} loading={busy === 'pdf'} disabled={!!busy}>
            <FileText /> Download PDF
          </Button>
          <Button onClick={() => run('excel')} loading={busy === 'excel'} disabled={!!busy}>
            <FileSpreadsheet /> Download Excel
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {scopes.length > 1 && (
          <section className="space-y-2">
            <h3 className="text-sm font-semibold">Which records</h3>
            <div className="grid gap-2">
              {scopes.map((s) => (
                <label
                  key={s.value}
                  className={cn('flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 text-sm transition-colors', scope === s.value ? 'border-primary bg-primary/5' : 'hover:bg-accent/50')}
                >
                  <input type="radio" name="export-scope" className="mt-0.5 h-4 w-4 accent-[hsl(var(--primary))]" checked={scope === s.value} onChange={() => {
                      setScope(s.value)
                      if (s.value === 'empty' && !extraRows) setExtraRows(25)
                    }}
                  />
                  <span>
                    <span className="font-medium">{s.label}</span>
                    {s.hint && <span className="block text-xs text-muted-foreground">{s.hint}</span>}
                  </span>
                </label>
              ))}
            </div>
          </section>
        )}

        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Columns</h3>
            <div className="flex gap-3 text-xs">
              <button type="button" className="font-medium text-primary hover:underline" onClick={() => setChosen(columns.map((c) => c.key))}>
                All
              </button>
              <button type="button" className="font-medium text-muted-foreground hover:underline" onClick={() => setChosen([])}>
                None
              </button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
            {columns.map((c) => (
              <label key={c.key} className="flex cursor-pointer items-center gap-2 rounded-lg px-1 py-1 text-sm hover:bg-accent/50">
                <Checkbox checked={chosen.includes(c.key)} onChange={(on) => toggle(c.key, on)} label={c.header} />
                <span className="truncate">{c.header}</span>
              </label>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">Columns are included even when they are empty.</p>
        </section>

        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Extra empty columns (to write by hand)</h3>
          {blank.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {blank.map((b) => (
                <span key={b} className="inline-flex items-center gap-1 rounded-full border bg-muted/40 py-1 pl-3 pr-1.5 text-sm">
                  {b}
                  <button type="button" aria-label={`Remove ${b}`} className="rounded-full p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground" onClick={() => setBlank((x) => x.filter((y) => y !== b))}>
                    <X className="h-3.5 w-3.5" />
                  </button>
                </span>
              ))}
            </div>
          )}
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              addBlank(newBlank)
            }}
          >
            <Input value={newBlank} onChange={(e) => setNewBlank(e.target.value)} placeholder="Column name, e.g. Amount received" aria-label="New empty column name" maxLength={40} />
            <Button type="submit" variant="outline" disabled={!newBlank.trim()}>
              <Plus /> Add
            </Button>
          </form>
          <div className="flex flex-wrap gap-1.5">
            {BLANK_SUGGESTIONS.filter((s) => !blank.some((b) => b.toLowerCase() === s.toLowerCase())).map((s) => (
              <button key={s} type="button" onClick={() => addBlank(s)} className="rounded-full border border-dashed px-2.5 py-0.5 text-xs text-muted-foreground hover:border-primary hover:text-primary">
                {`+ ${s}`}
              </button>
            ))}
          </div>
        </section>

        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Extra empty rows (to add entries by hand)</h3>
          <div className="flex flex-wrap items-center gap-2">
            {ROW_CHOICES.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setExtraRows(n)}
                className={cn('rounded-full border px-3 py-1 text-sm transition-colors', extraRows === n ? 'border-primary bg-primary/10 font-medium text-primary' : 'hover:bg-accent/50')}
              >
                {n === 0 ? 'None' : `${n}`}
              </button>
            ))}
            <span className="inline-flex items-center gap-2 text-sm text-muted-foreground">
              <Rows3 className="h-4 w-4" />
              <Input
                type="number"
                inputMode="numeric"
                min={0}
                max={500}
                value={extraRows || ''}
                placeholder="Other"
                onChange={(e) => setExtraRows(Math.max(0, Math.min(500, Math.floor(Number(e.target.value) || 0))))}
                aria-label="Number of empty rows"
                className="h-9 w-24"
              />
            </span>
          </div>
          <p className="text-xs text-muted-foreground">Numbered blank rows after the list, with the same columns.</p>
        </section>

        <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-3 py-2.5">
          <span className="flex items-center gap-2 text-sm">
            <FileSpreadsheet className="h-4 w-4 text-muted-foreground" />
            <span>
              <span className="font-medium">Taller rows for writing</span>
              <span className="block text-xs text-muted-foreground">More space in each row when printed</span>
            </span>
          </span>
          <Switch checked={writing} onCheckedChange={setWriting} />
        </label>
      </div>
    </Dialog>
  )
}
