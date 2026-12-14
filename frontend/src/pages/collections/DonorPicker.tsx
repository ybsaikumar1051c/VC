import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, History, Search, UserPlus, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { inputClass } from '@/components/ui/input'
import { Avatar } from '@/components/ui/misc'
import { useDebounced } from '@/hooks/usePagination'
import { donorService } from '@/services/donorService'
import type { Donor } from '@/types/collection'
import { formatINR } from '@/utils/currency'

/** Type-ahead donor search with an inline "add new donor" option. */
export function DonorPicker({
  value,
  onSelect,
  onCreateNew,
  invalid,
}: {
  value: Donor | null
  onSelect: (donor: Donor | null) => void
  onCreateNew: (name: string) => void
  invalid?: boolean
}) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [results, setResults] = useState<Donor[]>([])
  const [loading, setLoading] = useState(false)
  const [active, setActive] = useState(0)
  const debounced = useDebounced(query, 200)
  const boxRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setLoading(true)
    donorService
      .list({ search: debounced, page_size: 8 })
      .then((r) => !cancelled && setResults(r.items))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [debounced, open])

  useEffect(() => {
    const onClick = (e: MouseEvent) => !boxRef.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [])

  if (value) {
    return (
      <motion.div layout initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} className="flex items-center gap-3 rounded-xl border border-primary/40 bg-primary/5 p-3">
        <Avatar name={value.full_name} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{value.full_name}</p>
          <p className="text-xs text-muted-foreground">{[value.phone, value.area].filter(Boolean).join(' · ') || 'No contact details'}</p>
          <LastYearLine donor={value} />
        </div>
        <button type="button" onClick={() => onSelect(null)} className="rounded-full p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Change donor">
          <X className="h-4 w-4" />
        </button>
      </motion.div>
    )
  }

  const options = results.length
  return (
    <div ref={boxRef} className="relative">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <input
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setOpen(true)
          setActive(0)
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setActive((a) => Math.min(a + 1, options))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setActive((a) => Math.max(a - 1, 0))
          } else if (e.key === 'Enter' && open) {
            e.preventDefault()
            if (active < options) onSelect(results[active])
            else onCreateNew(query)
            setOpen(false)
          } else if (e.key === 'Escape') setOpen(false)
        }}
        placeholder="Search donor by name, phone or area…"
        className={cn(inputClass, 'pl-9')}
        aria-invalid={invalid || undefined}
        role="combobox"
        aria-expanded={open}
        aria-autocomplete="list"
      />
      <AnimatePresence>
        {open && (
          <motion.ul
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.15 }}
            className="absolute z-20 mt-2 max-h-72 w-full overflow-auto rounded-xl border bg-popover p-1 shadow-lift"
            role="listbox"
          >
            {loading && !results.length && <li className="px-3 py-2 text-sm text-muted-foreground">Searching…</li>}
            {results.map((d, i) => (
              <li
                key={d.id}
                role="option"
                aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => {
                  e.preventDefault()
                  onSelect(d)
                  setOpen(false)
                }}
                className={cn('flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-sm', i === active && 'bg-accent')}
              >
                <Avatar name={d.full_name} className="h-8 w-8" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{d.full_name}</p>
                  <p className="truncate text-xs text-muted-foreground">{[d.phone, d.area].filter(Boolean).join(' · ')}</p>
                </div>
                <span className="text-right text-xs tabular">
                  {d.total_paise ? <span className="block font-semibold text-muted-foreground">{formatINR(d.total_paise)}</span> : null}
                  {d.previous_total_paise != null && <span className="block text-[11px] text-muted-foreground">last year {formatINR(d.previous_total_paise)}</span>}
                </span>
                {i === active && <Check className="h-4 w-4 text-primary" />}
              </li>
            ))}
            <li
              role="option"
              aria-selected={active === options}
              onMouseEnter={() => setActive(options)}
              onMouseDown={(e) => {
                e.preventDefault()
                onCreateNew(query)
                setOpen(false)
              }}
              className={cn('flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-sm font-medium text-primary', active === options && 'bg-accent')}
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10">
                <UserPlus className="h-4 w-4" />
              </span>
              {query ? `Add “${query}” as a new donor` : 'Add a new donor'}
            </li>
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  )
}

/** "Gave ₹X last year · ₹Y so far this year" for donors carried over from last year. */
export function LastYearLine({ donor }: { donor: Donor }) {
  if (donor.previous_total_paise == null && !donor.total_paise) return null
  return (
    <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs">
      {donor.previous_total_paise != null && (
        <span className="inline-flex items-center gap-1 font-medium text-primary">
          <History className="h-3 w-3" aria-hidden /> Gave {formatINR(donor.previous_total_paise)} last year
        </span>
      )}
      {donor.total_paise ? <span className="text-muted-foreground">{formatINR(donor.total_paise)} so far this year</span> : null}
    </p>
  )
}
