import { useEffect, useState } from 'react'
import { Copy, ExternalLink, Loader2, Phone, Zap } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/input'
import { useAuth } from '@/hooks/useAuth'
import { cn } from '@/lib/utils'
import {
  TEMPLATE_INFO,
  apiTemplate,
  baseVars,
  fillTemplate,
  openWhatsApp,
  telLink,
  templateText,
  waLink,
  type MessageVars,
  type TemplateKey,
} from '@/lib/whatsapp'
import { errorMessage } from '@/services/api'
import { apiVars, useWhatsAppApi, whatsappService } from '@/services/whatsappService'

/** The WhatsApp mark (speech bubble with a handset). */
export function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={cn('h-4 w-4', className)}>
      <path d="M12 2.2a9.8 9.8 0 0 0-8.4 14.8L2.2 21.8l4.9-1.3A9.8 9.8 0 1 0 12 2.2Zm0 1.8a8 8 0 1 1-4.1 14.9l-.3-.2-2.9.8.8-2.8-.2-.3A8 8 0 0 1 12 4Z" />
      <path d="M8.9 7.4c-.2-.4-.4-.4-.6-.4h-.5c-.2 0-.5.1-.7.3-.3.3-.9.9-.9 2.2s.9 2.6 1 2.7c.1.2 1.8 2.9 4.5 4 2.2.9 2.7.7 3.2.7.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.2-.2-.5-.3l-1.7-.8c-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1-.3-.1-1.1-.4-2-1.2-.7-.7-1.2-1.5-1.4-1.7-.1-.3 0-.4.1-.5l.4-.5.3-.4v-.5l-.8-1.9Z" />
    </svg>
  )
}

interface ContactButtonsProps {
  phone: string | null | undefined
  name: string | null | undefined
  /** Values for the placeholders: amount, receipt, item, bid… */
  vars?: MessageVars
  /** Template picked when the message opens (e.g. thank_you for collected Chandha). */
  template?: TemplateKey
  className?: string
  size?: 'sm' | 'default'
}

/**
 * Call and WhatsApp buttons for a person. WhatsApp opens a small editor with
 * the committee's template filled in; "Open WhatsApp" hands it to WhatsApp,
 * where the person taps Send. Safe inside clickable table rows.
 */
export function ContactButtons({ phone, name, vars, template = 'custom', className, size = 'default' }: ContactButtonsProps) {
  const [open, setOpen] = useState(false)
  const tel = telLink(phone)
  if (!tel) return null
  const box = size === 'sm' ? 'h-9 w-9' : 'h-10 w-10'
  return (
    // stop clicks (also from the dialog, which React bubbles through the portal) reaching the row link
    <span className={cn('inline-flex shrink-0 items-center gap-1.5', className)} onClick={(e) => e.stopPropagation()}>
      <a
        href={tel}
        aria-label={`Call ${name ?? ''}`}
        title={`Call ${phone}`}
        className={cn('inline-flex items-center justify-center rounded-full border bg-card text-sky-700 transition-colors hover:bg-sky-50 dark:text-sky-300 dark:hover:bg-sky-500/10', box)}
      >
        <Phone className="h-4 w-4" />
      </a>
      <button
        type="button"
        aria-label={`WhatsApp ${name ?? ''}`}
        title="Send on WhatsApp"
        onClick={() => setOpen(true)}
        className={cn('inline-flex items-center justify-center rounded-full bg-[#25D366] text-white shadow-sm transition-transform hover:scale-105 active:scale-95', box)}
      >
        <WhatsAppIcon className="h-[18px] w-[18px]" />
      </button>
      <WhatsAppDialog open={open} onOpenChange={setOpen} phone={phone} name={name} vars={vars} template={template} />
    </span>
  )
}

const QUICK: TemplateKey[] = ['thank_you', 'pending', 'festival', 'auction', 'auction_won', 'event', 'custom']

export function WhatsAppDialog({
  open,
  onOpenChange,
  phone,
  name,
  vars,
  template,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  phone: string | null | undefined
  name: string | null | undefined
  vars?: MessageVars
  template: TemplateKey
}) {
  const { festival, can } = useAuth()
  const [key, setKey] = useState<TemplateKey>(template)
  const api = useWhatsAppApi(open && can('collections.create'))
  const mapped = apiTemplate(festival, key)
  const [sending, setSending] = useState(false)
  const sendAuto = async () => {
    if (!phone) return
    setSending(true)
    try {
      const res = await whatsappService.send(key, [{ name: name ?? '', phone, vars: apiVars({ ...baseVars(festival), name: name ?? '', ...vars }) }])
      const r = res.results[0]
      if (r?.ok) {
        toast.success(`Sent to ${name ?? phone} on WhatsApp`)
        onOpenChange(false)
      } else toast.error(r?.error ?? 'Could not send')
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setSending(false)
    }
  }
  const [text, setText] = useState('')
  const build = (k: TemplateKey) => fillTemplate(templateText(festival, k), { ...baseVars(festival), name: name ?? '', ...vars })

  useEffect(() => {
    if (open) {
      setKey(template)
      setText(build(template))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const pick = (k: TemplateKey) => {
    setKey(k)
    setText(build(k))
  }
  const url = waLink(phone, text)

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={`WhatsApp ${name ?? ''}`}
      description={`${phone} · WhatsApp opens with this message; tap Send there.`}
      footer={
        <>
          <Button
            variant="outline"
            onClick={async () => {
              await navigator.clipboard?.writeText(text)
              toast.success('Message copied')
            }}
          >
            <Copy /> Copy
          </Button>
          {api.ready && mapped && (
            <Button variant="outline" className="border-emerald-600/40 text-emerald-800 dark:text-emerald-300" disabled={sending} onClick={sendAuto} title={`Sends the approved template ${mapped.name}`}>
              {sending ? <Loader2 className="animate-spin" /> : <Zap />} Send automatically
            </Button>
          )}
          <Button
            className="bg-[#25D366] text-white hover:bg-[#1ebe5b]"
            disabled={!url || !text.trim()}
            onClick={() => {
              if (url) openWhatsApp(url)
              onOpenChange(false)
            }}
          >
            <WhatsAppIcon /> Open WhatsApp <ExternalLink className="opacity-70" />
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Message">
          {QUICK.map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={key === k}
              onClick={() => pick(k)}
              className={cn(
                'rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors',
                key === k ? 'border-[#25D366] bg-[#25D366]/10 text-emerald-800 dark:text-emerald-300' : 'bg-card hover:bg-muted',
              )}
            >
              {TEMPLATE_INFO[k].emoji} {TEMPLATE_INFO[k].label}
            </button>
          ))}
        </div>
        <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={8} aria-label="Message text" className="min-h-[11rem] text-sm leading-relaxed" />
        <p className="text-xs text-muted-foreground">
          You can change the words before sending. The committee's templates are under Settings → General.
          {api.ready && mapped && ' "Send automatically" sends the approved WhatsApp template instead of these words.'}
        </p>
      </div>
    </Dialog>
  )
}
