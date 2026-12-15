import { useEffect, useRef, useState } from 'react'
import { Languages, Loader2, Save } from 'lucide-react'
import { toast } from 'sonner'
import { WhatsAppIcon } from '@/components/messages/ContactButtons'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input, Textarea } from '@/components/ui/input'
import { useAuth } from '@/hooks/useAuth'
import { DEFAULT_TEMPLATES, PLACEHOLDERS, TEMPLATE_INFO, defaultSignature, messageSettings, type TemplateKey } from '@/lib/whatsapp'
import { errorMessage } from '@/services/api'
import { memberService } from '@/services/memberService'

const KEYS: TemplateKey[] = ['thank_you', 'pending', 'festival', 'auction', 'auction_won', 'event', 'custom']

/** The committee's WhatsApp texts (saved on the festival, so everyone sends the same words). */
export function MessageTemplatesCard() {
  const { festival, refresh } = useAuth()
  const [values, setValues] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  // opened from "Edit templates" (/settings/general#messages)
  useEffect(() => {
    if (window.location.hash === '#messages') setTimeout(() => ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 400)
  }, [])

  useEffect(() => {
    const s = messageSettings(festival)
    const v: Record<string, string> = { signature: s.signature ?? '', upi_id: s.upi_id ?? '' }
    for (const k of KEYS) v[k] = s[k] || DEFAULT_TEMPLATES.en[k]
    setValues(v)
  }, [festival])

  const load = (lang: 'en' | 'te') => setValues((v) => ({ ...v, ...DEFAULT_TEMPLATES[lang] }))

  const save = async () => {
    setSaving(true)
    try {
      const body: Record<string, string> = { signature: values.signature?.trim() ?? '', upi_id: values.upi_id?.trim() ?? '' }
      // the English defaults are not stored, so later improvements to them still arrive
      for (const k of KEYS) body[k] = values[k]?.trim() === DEFAULT_TEMPLATES.en[k] ? '' : values[k] ?? ''
      await memberService.updateFestival({ message_templates: body })
      await refresh()
      toast.success('Message templates saved for the whole committee')
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card id="messages" ref={ref} className="scroll-mt-24">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#25D366] text-white">
            <WhatsAppIcon className="h-4 w-4" />
          </span>
          WhatsApp message templates
        </CardTitle>
        <CardDescription>
          Used by the WhatsApp buttons and the WhatsApp messages page. Words in {'{curly brackets}'} are filled in:{' '}
          {PLACEHOLDERS.map((p) => `{${p.key}}`).join(' ')}. A line is left out when its value is empty.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="msg-signature" className="text-sm font-medium">Signature</label>
            <Input id="msg-signature" value={values.signature ?? ''} placeholder={defaultSignature(festival)} onChange={(e) => setValues((v) => ({ ...v, signature: e.target.value }))} />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="msg-upi" className="text-sm font-medium">UPI ID for payments</label>
            <Input id="msg-upi" value={values.upi_id ?? ''} placeholder="e.g. ganeshcommittee@upi" onChange={(e) => setValues((v) => ({ ...v, upi_id: e.target.value }))} />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Languages className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm text-muted-foreground">Start from:</span>
          <Button variant="outline" size="sm" onClick={() => load('en')}>English</Button>
          <Button variant="outline" size="sm" onClick={() => load('te')}>తెలుగు</Button>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          {KEYS.map((k) => (
            <div key={k} className="space-y-1.5">
              <label htmlFor={`msg-${k}`} className="text-sm font-medium">
                {TEMPLATE_INFO[k].emoji} {TEMPLATE_INFO[k].label} <span className="font-normal text-muted-foreground">· {TEMPLATE_INFO[k].hint}</span>
              </label>
              <Textarea id={`msg-${k}`} rows={6} value={values[k] ?? ''} onChange={(e) => setValues((v) => ({ ...v, [k]: e.target.value }))} className="min-h-[9rem] text-sm leading-relaxed" />
            </div>
          ))}
        </div>
        <Button onClick={save} disabled={saving}>
          {saving ? <Loader2 className="animate-spin" /> : <Save />} Save templates
        </Button>
      </CardContent>
    </Card>
  )
}
