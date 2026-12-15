import { forwardRef, useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { cn } from '@/lib/utils'
import { inputClass } from '@/components/ui/input'
import { amountInWords, formatINR, paiseToRupeesInput, rupeesToPaise } from '@/utils/currency'

interface AmountInputProps {
  value: number | null | undefined
  onChange: (paise: number | null) => void
  onBlur?: () => void
  id?: string
  placeholder?: string
  invalid?: boolean
  quickAmounts?: number[] // rupees
  showWords?: boolean
  autoFocus?: boolean
  size?: 'default' | 'lg'
}

/**
 * Rupee input that hands the form integer paise (never floats).
 * Shows the amount in words and offers quick-pick chips (₹501, ₹1,116 …).
 */
export const AmountInput = forwardRef<HTMLInputElement, AmountInputProps>(function AmountInput(
  { value, onChange, onBlur, id, placeholder = '0', invalid, quickAmounts, showWords = true, autoFocus, size = 'default' },
  ref,
) {
  const [text, setText] = useState(paiseToRupeesInput(value))

  useEffect(() => {
    // Keep the text in sync when the value is changed from outside (e.g. quick chips, reset)
    if (rupeesToPaise(text) !== (value ?? null)) setText(paiseToRupeesInput(value))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])

  return (
    <div className="space-y-2">
      <div className="relative">
        <span className={cn('pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-semibold text-muted-foreground', size === 'lg' && 'left-4 text-xl')}>
          ₹
        </span>
        <input
          ref={ref}
          id={id}
          inputMode="decimal"
          autoComplete="off"
          autoFocus={autoFocus}
          value={text}
          placeholder={placeholder}
          aria-invalid={invalid || undefined}
          onBlur={onBlur}
          onChange={(e) => {
            const next = e.target.value.replace(/[^\d.,]/g, '')
            if (!/^[\d,]*(\.\d{0,2})?$/.test(next)) return
            setText(next)
            onChange(next ? rupeesToPaise(next) : null)
          }}
          className={cn(inputClass, 'pl-7 font-semibold tabular', size === 'lg' && 'h-14 pl-9 text-2xl')}
        />
      </div>
      {quickAmounts && (
        <div className="flex flex-wrap gap-1.5">
          {quickAmounts.map((r) => {
            const active = value === r * 100
            return (
              <motion.button
                key={r}
                type="button"
                whileTap={{ scale: 0.92 }}
                onClick={() => onChange(r * 100)}
                className={cn(
                  'rounded-full border px-3.5 py-2 text-sm font-semibold transition-colors tabular sm:px-3 sm:py-1 sm:text-xs',
                  active ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:border-primary/50 hover:bg-accent',
                )}
              >
                {formatINR(r * 100)}
              </motion.button>
            )
          })}
        </div>
      )}
      {showWords && value ? <p className="text-xs italic text-muted-foreground">{amountInWords(value)}</p> : null}
    </div>
  )
})
