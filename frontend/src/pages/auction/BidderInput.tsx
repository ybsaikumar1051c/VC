import { forwardRef, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Link2, UserRound, X } from 'lucide-react'
import { inputClass } from '@/components/ui/input'
import { Avatar } from '@/components/ui/misc'
import { useDebounced } from '@/hooks/usePagination'
import { cn } from '@/lib/utils'
import { donorService } from '@/services/donorService'
import type { Donor } from '@/types/collection'
import { formatINR } from '@/utils/currency'

export interface Bidder {
  name: string
  donor_id: string | null
  phone: string | null
  /** Shown under the name when linked to a donor. */
  area?: string | null
}

export const EMPTY_BIDDER: Bidder = { name: '', donor_id: null, phone: null }

/**
 * Bidder name with donor suggestions. Pick a donor to link the bid (it then
 * shows on their profile as a laddu win), or just type any name for a
 * bidder who isn't a donor. Enter places the bid unless a suggestion is
 * highlighted with the arrow keys.
 */
export const BidderInput = forwardRef<HTMLInputElement, { value: Bidder; onChange: (b: Bidder) => void; onSubmit: () => void }>(
  function BidderInput({ value, onChange, onSubmit }, ref) {
    const [open, setOpen] = useState(false)
    const [results, setResults] = useState<Donor[]>([])
    const [active, setActive] = useState(-1)
    const q = useDebounced(value.name, 180)
    const box = useRef<HTMLDivElement>(null)

    useEffect(() => {
      if (!open || value.donor_id || q.trim().length < 1) return setResults([])
      let cancelled = false
      donorService
        .list({ search: q.trim(), page_size: 6 })
        .then((r) => !cancelled && setResults(r.items))
        .catch(() => !cancelled && setResults([]))
      return () => {
        cancelled = true
      }
    }, [q, open, value.donor_id])

    useEffect(() => {
      const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
      document.addEventListener('mousedown', close)
      return () => document.removeEventListener('mousedown', close)
    }, [])

    function pick(d: Donor) {
      onChange({ name: d.full_name, donor_id: d.id, phone: d.phone, area: d.area })
      setOpen(false)
      setActive(-1)
    }

    const showList = open && !value.donor_id && results.length > 0

    return (
      <div ref={box} className="relative">
        <UserRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <input
          ref={ref}
          value={value.name}
          onChange={(e) => {
            // Typing after picking a donor unlinks them: the name no longer matches.
            onChange({ name: e.target.value, donor_id: null, phone: null })
            setOpen(true)
            setActive(-1)
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' && showList) {
              e.preventDefault()
              setActive((a) => Math.min(a + 1, results.length - 1))
            } else if (e.key === 'ArrowUp' && showList) {
              e.preventDefault()
              setActive((a) => Math.max(a - 1, -1))
            } else if (e.key === 'Enter') {
              e.preventDefault()
              if (showList && active >= 0) pick(results[active])
              else {
                setOpen(false)
                onSubmit()
              }
            } else if (e.key === 'Escape') setOpen(false)
          }}
          placeholder="Bidder name — type to find a donor"
          className={cn(inputClass, 'h-12 pl-10 text-base', value.donor_id && 'pr-10')}
          role="combobox"
          aria-expanded={showList}
          aria-autocomplete="list"
          aria-label="Bidder name"
          autoComplete="off"
        />
        {value.donor_id && (
          <button
            type="button"
            onClick={() => onChange(EMPTY_BIDDER)}
            className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"
            aria-label="Clear bidder"
          >
            <X className="h-4 w-4" />
          </button>
        )}
        <AnimatePresence>
          {value.donor_id && (
            <motion.p
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-success"
            >
              <Link2 className="h-3.5 w-3.5" aria-hidden /> Linked to donor{[value.phone, value.area].filter(Boolean).length ? ` · ${[value.phone, value.area].filter(Boolean).join(' · ')}` : ''}
            </motion.p>
          )}
        </AnimatePresence>
        <AnimatePresence>
          {showList && (
            <motion.ul
              initial={{ opacity: 0, y: -6, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.98 }}
              transition={{ duration: 0.15 }}
              className="absolute z-20 mt-2 max-h-72 w-full overflow-auto rounded-xl border bg-popover p-1 shadow-lift"
              role="listbox"
            >
              <li className="px-2.5 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Donors</li>
              {results.map((d, i) => (
                <li
                  key={d.id}
                  role="option"
                  aria-selected={i === active}
                  onMouseEnter={() => setActive(i)}
                  onMouseDown={(e) => {
                    e.preventDefault()
                    pick(d)
                  }}
                  className={cn('flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-sm', i === active && 'bg-accent')}
                >
                  <Avatar name={d.full_name} className="h-8 w-8" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{d.full_name}</p>
                    <p className="truncate text-xs text-muted-foreground">{[d.phone, d.area].filter(Boolean).join(' · ') || 'No contact details'}</p>
                  </div>
                  {d.total_paise ? <span className="text-xs font-semibold tabular text-muted-foreground">{formatINR(d.total_paise)} Chandha</span> : null}
                </li>
              ))}
              <li className="px-2.5 py-1.5 text-xs text-muted-foreground">Not a donor? Just keep typing and press Enter.</li>
            </motion.ul>
          )}
        </AnimatePresence>
      </div>
    )
  },
)
