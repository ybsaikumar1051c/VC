import { forwardRef } from 'react'
import { CalendarDays } from 'lucide-react'
import { cn } from '@/lib/utils'
import { inputClass } from '@/components/ui/input'

export const DateInput = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(
  function DateInput({ className, invalid, ...props }, ref) {
    return (
      <div className="relative">
        <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input
          ref={ref}
          type="date"
          aria-invalid={invalid || undefined}
          className={cn(inputClass, 'pl-9 [&::-webkit-calendar-picker-indicator]:opacity-60', className)}
          {...props}
        />
      </div>
    )
  },
)
