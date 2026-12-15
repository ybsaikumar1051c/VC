import { useEffect, useMemo, useRef, useState } from 'react'
import * as Popover from '@radix-ui/react-popover'
import { AnimatePresence, motion } from 'framer-motion'
import {
  addDays,
  addMonths,
  addYears,
  format as fnsFormat,
  isSameDay,
  isSameMonth,
  isValid,
  parseISO,
  setMonth,
  startOfMonth,
  startOfWeek,
} from 'date-fns'
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react'
import { te } from 'date-fns/locale'
import { getLang } from '@/i18n/language'
import { cn } from '@/lib/utils'

const TE = getLang() === 'te'
const format = (d: Date, f: string) => fnsFormat(d, f, TE ? { locale: te } : undefined)

export interface DatePickerProps {
  /** yyyy-MM-dd, or '' for none */
  value: string | null | undefined
  onChange: (value: string) => void
  onBlur?: () => void
  min?: string
  max?: string
  id?: string
  invalid?: boolean
  placeholder?: string
  className?: string
  /** Shows an × to empty the field (filters, optional dates). */
  clearable?: boolean
  size?: 'sm' | 'default'
  'aria-label'?: string
}

const ISO = 'yyyy-MM-dd'
const WEEKDAYS = TE ? ['ఆ', 'సో', 'మం', 'బు', 'గు', 'శు', 'శ'] : ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']
const MONTHS = TE
  ? ['జన', 'ఫిబ్ర', 'మార్చి', 'ఏప్రి', 'మే', 'జూన్', 'జులై', 'ఆగ', 'సెప్టెం', 'అక్టో', 'నవం', 'డిసెం']
  : ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const parse = (v: string | null | undefined) => {
  if (!v) return null
  const d = parseISO(v)
  return isValid(d) ? d : null
}

/** Calendar date picker that replaces the browser's native date input. */
export function DatePicker({
  value,
  onChange,
  onBlur,
  min,
  max,
  id,
  invalid,
  placeholder = 'Pick a date',
  className,
  clearable,
  size = 'default',
  ...aria
}: DatePickerProps) {
  const selected = parse(value)
  const [open, setOpen] = useState(false)

  return (
    <Popover.Root
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (!o) onBlur?.()
      }}
    >
      <div className={cn('relative', className)}>
        <Popover.Trigger
          id={id}
          aria-label={aria['aria-label']}
          aria-invalid={invalid || undefined}
          className={cn(
            'group flex w-full items-center gap-2 rounded-lg border border-input bg-card pl-3 text-left text-sm shadow-sm transition-[border-color,box-shadow] duration-200',
            'hover:border-foreground/25 focus-visible:border-primary focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/15',
            'data-[state=open]:border-primary data-[state=open]:ring-4 data-[state=open]:ring-primary/15 aria-[invalid=true]:border-destructive',
            size === 'sm' ? 'h-9' : 'h-10',
            clearable && selected ? 'pr-9' : 'pr-3',
          )}
        >
          <CalendarDays className="h-4 w-4 shrink-0 text-muted-foreground transition-colors group-data-[state=open]:text-primary" aria-hidden />
          <span className={cn('truncate tabular', !selected && 'text-muted-foreground/80')}>
            {selected ? format(selected, 'd MMM yyyy') : placeholder}
          </span>
        </Popover.Trigger>
        {clearable && selected && (
          <button
            type="button"
            onClick={() => onChange('')}
            className="absolute right-1.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            aria-label="Clear date"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          collisionPadding={8}
          className={cn(
            'z-[60] w-[18.5rem] rounded-2xl border bg-popover p-3 text-popover-foreground shadow-lift outline-none',
            'data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95',
            'data-[side=bottom]:slide-in-from-top-1 data-[side=top]:slide-in-from-bottom-1',
          )}
        >
          <Calendar
            selected={selected}
            min={parse(min)}
            max={parse(max)}
            onPick={(d) => {
              onChange(format(d, ISO))
              setOpen(false)
            }}
            onClear={clearable ? () => (onChange(''), setOpen(false)) : undefined}
          />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

function Calendar({
  selected,
  min,
  max,
  onPick,
  onClear,
}: {
  selected: Date | null
  min: Date | null
  max: Date | null
  onPick: (d: Date) => void
  onClear?: () => void
}) {
  const today = useMemo(() => new Date(new Date().toDateString()), [])
  const [view, setView] = useState<'days' | 'months'>('days')
  const [month, setMonthState] = useState(() => startOfMonth(selected ?? clamp(today, min, max)))
  const [focus, setFocus] = useState<Date>(() => selected ?? clamp(today, min, max))
  const [dir, setDir] = useState(0)
  const grid = useRef<HTMLDivElement>(null)
  const keyboard = useRef(false)

  const disabled = (d: Date) => (!!min && d < min) || (!!max && d > max)
  const go = (n: number) => {
    setDir(n)
    setMonthState((m) => addMonths(m, n))
  }

  const days = useMemo(() => {
    const start = startOfWeek(month)
    return Array.from({ length: 42 }, (_, i) => addDays(start, i))
  }, [month])

  // Keep keyboard focus on the focused day as it moves.
  useEffect(() => {
    if (!keyboard.current) return
    grid.current?.querySelector<HTMLButtonElement>(`[data-day="${format(focus, ISO)}"]`)?.focus()
  }, [focus, month])

  useEffect(() => {
    // Initial focus inside the popover goes to the selected (or today's) day.
    const t = setTimeout(() => grid.current?.querySelector<HTMLButtonElement>('[tabindex="0"]')?.focus(), 30)
    return () => clearTimeout(t)
  }, [])

  function move(d: Date) {
    keyboard.current = true
    if (!isSameMonth(d, month)) {
      setDir(d > month ? 1 : -1)
      setMonthState(startOfMonth(d))
    }
    setFocus(d)
  }

  function onKey(e: React.KeyboardEvent) {
    const step: Record<string, () => Date> = {
      ArrowLeft: () => addDays(focus, -1),
      ArrowRight: () => addDays(focus, 1),
      ArrowUp: () => addDays(focus, -7),
      ArrowDown: () => addDays(focus, 7),
      PageUp: () => addMonths(focus, e.shiftKey ? -12 : -1),
      PageDown: () => addMonths(focus, e.shiftKey ? 12 : 1),
      Home: () => startOfWeek(focus),
      End: () => addDays(startOfWeek(focus), 6),
    }
    if (step[e.key]) {
      e.preventDefault()
      move(step[e.key]())
    }
  }

  const header = view === 'days' ? format(month, 'MMMM yyyy') : format(month, 'yyyy')

  return (
    <div className="select-none">
      <div className="mb-2 flex items-center justify-between">
        <button
          type="button"
          onClick={() => setView(view === 'days' ? 'months' : 'days')}
          className="rounded-lg px-2 py-1 font-display text-[15px] font-semibold transition-colors hover:bg-accent"
          aria-label={view === 'days' ? 'Choose month and year' : 'Back to days'}
        >
          {header}
        </button>
        <div className="flex gap-1">
          <NavButton label={view === 'days' ? 'Previous month' : 'Previous year'} onClick={() => (view === 'days' ? go(-1) : setMonthState((m) => addYears(m, -1)))}>
            <ChevronLeft className="h-4 w-4" />
          </NavButton>
          <NavButton label={view === 'days' ? 'Next month' : 'Next year'} onClick={() => (view === 'days' ? go(1) : setMonthState((m) => addYears(m, 1)))}>
            <ChevronRight className="h-4 w-4" />
          </NavButton>
        </div>
      </div>

      {view === 'months' ? (
        <div className="grid grid-cols-3 gap-1.5 py-1">
          {MONTHS.map((m, i) => {
            const d = setMonth(month, i)
            const active = selected && isSameMonth(d, selected)
            return (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setMonthState(d)
                  setFocus(clamp(d, min, max))
                  setView('days')
                }}
                className={cn(
                  'h-10 rounded-lg text-sm font-medium transition-colors hover:bg-accent',
                  active && 'bg-primary text-primary-foreground hover:bg-primary/90',
                  !active && isSameMonth(d, today) && 'ring-1 ring-inset ring-primary/50',
                )}
              >
                {m}
              </button>
            )
          })}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-7 pb-1 text-center text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            {WEEKDAYS.map((w) => (
              <span key={w} className="py-1">
                {w}
              </span>
            ))}
          </div>
          <div className="relative overflow-hidden">
            <AnimatePresence initial={false} mode="popLayout" custom={dir}>
              <motion.div
                key={month.toISOString()}
                ref={grid}
                role="grid"
                aria-label={format(month, 'MMMM yyyy')}
                custom={dir}
                initial={{ x: dir * 40, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                exit={{ x: dir * -40, opacity: 0 }}
                transition={{ duration: 0.18, ease: 'easeOut' }}
                onKeyDown={onKey}
                className="grid grid-cols-7 gap-y-0.5"
              >
                {days.map((d) => {
                  const off = disabled(d)
                  const isSel = !!selected && isSameDay(d, selected)
                  const isToday = isSameDay(d, today)
                  const outside = !isSameMonth(d, month)
                  return (
                    <button
                      key={d.toISOString()}
                      type="button"
                      data-day={format(d, ISO)}
                      tabIndex={isSameDay(d, focus) ? 0 : -1}
                      disabled={off}
                      aria-selected={isSel}
                      aria-current={isToday ? 'date' : undefined}
                      aria-label={format(d, 'EEEE d MMMM yyyy')}
                      onClick={() => onPick(d)}
                      className={cn(
                        'mx-auto flex h-9 w-9 items-center justify-center rounded-full text-sm tabular transition-colors',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                        outside ? 'text-muted-foreground/45' : 'text-foreground',
                        !isSel && !off && 'hover:bg-accent',
                        isToday && !isSel && 'font-semibold text-primary ring-1 ring-inset ring-primary/50',
                        isSel && 'bg-primary font-semibold text-primary-foreground shadow-sm',
                        off && 'cursor-not-allowed text-muted-foreground/30 line-through decoration-muted-foreground/30',
                      )}
                    >
                      {format(d, 'd')}
                    </button>
                  )
                })}
              </motion.div>
            </AnimatePresence>
          </div>
        </>
      )}

      <div className="mt-2 flex items-center justify-between border-t pt-2">
        <button
          type="button"
          disabled={disabled(today)}
          onClick={() => onPick(today)}
          className="rounded-lg px-2.5 py-1.5 text-sm font-semibold text-primary transition-colors hover:bg-primary/10 disabled:opacity-40"
        >
          Today
        </button>
        {onClear && (
          <button type="button" onClick={onClear} className="rounded-lg px-2.5 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">
            Clear
          </button>
        )}
      </div>
    </div>
  )
}

function NavButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
    >
      {children}
    </button>
  )
}

function clamp(d: Date, min: Date | null, max: Date | null) {
  if (min && d < min) return min
  if (max && d > max) return max
  return d
}
