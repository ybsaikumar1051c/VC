import * as React from 'react'
import * as RS from '@radix-ui/react-select'
import { Check, ChevronDown, ChevronUp } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface SelectOption<V extends string = string> {
  value: V
  label: React.ReactNode
  /** Shown under the label in the list only. */
  hint?: React.ReactNode
  icon?: React.ComponentType<{ className?: string }>
  disabled?: boolean
}

interface SelectProps<V extends string> {
  value: V | null | undefined
  onValueChange: (value: V) => void
  options: SelectOption<V>[]
  placeholder?: string
  id?: string
  name?: string
  disabled?: boolean
  invalid?: boolean
  className?: string
  /** Class for the open list (width etc). */
  contentClassName?: string
  size?: 'sm' | 'default'
  align?: 'start' | 'end'
  onBlur?: () => void
  'aria-label'?: string
  /** Replaces the default trigger look (e.g. a status pill). */
  triggerClassName?: string
  /** What the closed trigger shows; defaults to the option's icon + label. */
  renderValue?: (option: SelectOption<V> | undefined) => React.ReactNode
}

// Radix reserves "" for "no value", so filters like "All modes" ("") map to a token.
const EMPTY = '__empty__'
const toRadix = (v: string | null | undefined) => (v === '' ? EMPTY : (v ?? undefined))
const fromRadix = (v: string) => (v === EMPTY ? '' : v)

/**
 * Styled dropdown that replaces the native <select>: same look in every
 * browser and in dark mode, full keyboard support (arrows, type-ahead, Esc).
 */
export function Select<V extends string = string>({
  value,
  onValueChange,
  options,
  placeholder = 'Choose…',
  id,
  name,
  disabled,
  invalid,
  className,
  contentClassName,
  size = 'default',
  align = 'start',
  onBlur,
  triggerClassName,
  renderValue,
  ...aria
}: SelectProps<V>) {
  const current = options.find((o) => o.value === value)
  return (
    <RS.Root
      value={toRadix(value)}
      onValueChange={(v) => onValueChange(fromRadix(v) as V)}
      disabled={disabled}
      name={name}
      onOpenChange={(open) => !open && onBlur?.()}
    >
      <RS.Trigger
        id={id}
        aria-label={aria['aria-label']}
        aria-invalid={invalid || undefined}
        className={
          triggerClassName ??
          cn(
            'group flex w-full items-center justify-between gap-2 rounded-lg border border-input bg-card px-3 text-left text-sm shadow-sm transition-[border-color,box-shadow,background-color] duration-200',
            'hover:border-foreground/25 focus-visible:border-primary focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/15',
            'data-[state=open]:border-primary data-[state=open]:ring-4 data-[state=open]:ring-primary/15',
            'disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-destructive',
            'data-[placeholder]:text-muted-foreground/80',
            size === 'sm' ? 'h-8 px-2.5' : 'h-10',
            className,
          )
        }
      >
        <span className="flex min-w-0 items-center gap-2 truncate">
          {renderValue ? (
            renderValue(current)
          ) : current ? (
            <>
              {current.icon && <current.icon className="h-4 w-4 shrink-0 text-muted-foreground" />}
              <span className="truncate">{current.label}</span>
            </>
          ) : (
            <RS.Value placeholder={placeholder} />
          )}
        </span>
        {!triggerClassName && (
          <RS.Icon asChild>
            <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 group-data-[state=open]:rotate-180" />
          </RS.Icon>
        )}
      </RS.Trigger>
      <RS.Portal>
        <RS.Content
          position="popper"
          align={align}
          sideOffset={6}
          collisionPadding={8}
          className={cn(
            'relative z-[60] max-h-[min(22rem,var(--radix-select-content-available-height))] min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-lift',
            'data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95',
            'data-[side=bottom]:slide-in-from-top-1 data-[side=top]:slide-in-from-bottom-1',
            contentClassName,
          )}
        >
          <RS.ScrollUpButton className="flex h-6 items-center justify-center text-muted-foreground">
            <ChevronUp className="h-4 w-4" />
          </RS.ScrollUpButton>
          <RS.Viewport className="p-1">
            {options.map((o) => (
              <RS.Item
                key={o.value}
                value={toRadix(o.value)!}
                disabled={o.disabled}
                className={cn(
                  'relative flex cursor-pointer select-none items-center gap-2.5 rounded-lg py-2 pl-2.5 pr-8 text-sm outline-none transition-colors',
                  'data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground data-[state=checked]:font-semibold',
                  'data-[disabled]:pointer-events-none data-[disabled]:opacity-45',
                )}
              >
                {o.icon && <o.icon className="h-4 w-4 shrink-0 text-muted-foreground" />}
                <span className="min-w-0">
                  <RS.ItemText>{o.label}</RS.ItemText>
                  {o.hint && <span className="block text-xs font-normal text-muted-foreground">{o.hint}</span>}
                </span>
                <RS.ItemIndicator className="absolute right-2.5 inline-flex items-center text-primary">
                  <Check className="h-4 w-4" />
                </RS.ItemIndicator>
              </RS.Item>
            ))}
          </RS.Viewport>
          <RS.ScrollDownButton className="flex h-6 items-center justify-center text-muted-foreground">
            <ChevronDown className="h-4 w-4" />
          </RS.ScrollDownButton>
        </RS.Content>
      </RS.Portal>
    </RS.Root>
  )
}
