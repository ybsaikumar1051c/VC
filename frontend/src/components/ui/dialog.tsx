import * as React from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { AnimatePresence, motion } from 'framer-motion'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'

interface DialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: React.ReactNode
  description?: React.ReactNode
  children: React.ReactNode
  className?: string
  footer?: React.ReactNode
}

/** Animated modal: fades the backdrop, springs the panel in (bottom sheet on mobile). */
export function Dialog({ open, onOpenChange, title, description, children, className, footer }: DialogProps) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <AnimatePresence>
        {open && (
          <DialogPrimitive.Portal forceMount>
            <DialogPrimitive.Overlay asChild forceMount>
              <motion.div
                className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
              />
            </DialogPrimitive.Overlay>
            <DialogPrimitive.Content asChild forceMount>
              <div
                className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
                onPointerDown={(e) => e.target === e.currentTarget && onOpenChange(false)}
              >
                <motion.div
                  className={cn(
                    'flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl border bg-card shadow-lift sm:max-w-lg sm:rounded-2xl',
                    className,
                  )}
                  initial={{ opacity: 0, y: 48, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 32, scale: 0.97 }}
                  transition={{ type: 'spring', damping: 28, stiffness: 320 }}
                >
                  <div className="mx-auto mt-2 h-1.5 w-10 rounded-full bg-border sm:hidden" />
                  <div className="flex items-start justify-between gap-4 px-6 pb-2 pt-5">
                    <div className="space-y-1">
                      <DialogPrimitive.Title className="text-lg font-semibold tracking-tight">{title}</DialogPrimitive.Title>
                      <DialogPrimitive.Description className={description ? 'text-sm text-muted-foreground' : 'sr-only'}>
                        {description ?? (typeof title === 'string' ? title : 'Dialog')}
                      </DialogPrimitive.Description>
                    </div>
                    <DialogPrimitive.Close className="rounded-full p-1.5 text-muted-foreground transition hover:rotate-90 hover:bg-muted hover:text-foreground">
                      <X className="h-4 w-4" />
                      <span className="sr-only">Close</span>
                    </DialogPrimitive.Close>
                  </div>
                  <div className="scrollbar-thin flex-1 overflow-y-auto px-6 pb-6 pt-2">{children}</div>
                  {footer && <div className="flex flex-col-reverse gap-2 border-t bg-muted/30 px-6 py-4 sm:flex-row sm:justify-end">{footer}</div>}
                </motion.div>
              </div>
            </DialogPrimitive.Content>
          </DialogPrimitive.Portal>
        )}
      </AnimatePresence>
    </DialogPrimitive.Root>
  )
}
