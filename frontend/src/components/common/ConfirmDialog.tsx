import { useEffect, useState, type ReactNode } from 'react'
import { Button, type ButtonProps } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Field } from '@/components/ui/misc'
import { Textarea } from '@/components/ui/input'

interface ConfirmDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: ReactNode
  confirmLabel?: string
  variant?: ButtonProps['variant']
  /** When set, the user must type a reason (min 3 chars) which is passed to onConfirm. */
  reasonLabel?: string
  reasonPlaceholder?: string
  children?: ReactNode
  onConfirm: (reason: string) => Promise<void> | void
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = 'Confirm',
  variant = 'default',
  reasonLabel,
  reasonPlaceholder,
  children,
  onConfirm,
}: ConfirmDialogProps) {
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (open) setReason('')
  }, [open])

  const needsReason = !!reasonLabel
  const valid = !needsReason || reason.trim().length >= 3

  async function handleConfirm() {
    if (!valid) return
    setBusy(true)
    try {
      await onConfirm(reason.trim())
      onOpenChange(false)
    } catch {
      // The caller already showed the error; keep the dialog open so the user can retry.
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !busy && onOpenChange(o)}
      title={title}
      description={description}
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button variant={variant} onClick={handleConfirm} loading={busy} disabled={!valid}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {children}
        {needsReason && (
          <Field label={reasonLabel!} required hint="At least 3 characters. This is saved in the audit log.">
            <Textarea autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder={reasonPlaceholder} maxLength={300} />
          </Field>
        )}
      </div>
    </Dialog>
  )
}
