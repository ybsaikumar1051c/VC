import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, Loader2, Plus, RefreshCw, Save, Send, X, Zap } from 'lucide-react'
import { toast } from 'sonner'
import { WhatsAppIcon } from '@/components/messages/ContactButtons'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { useAuth } from '@/hooks/useAuth'
import { PLACEHOLDERS, TEMPLATE_INFO, type TemplateKey } from '@/lib/whatsapp'
import { errorMessage } from '@/services/api'
import { memberService } from '@/services/memberService'
import { loadWhatsAppStatus, whatsappService, type ApiTemplate, type MetaTemplate, type WhatsAppStatus } from '@/services/whatsappService'

const KEYS: TemplateKey[] = ['thank_you', 'pending', 'festival', 'auction', 'auction_won', 'event', 'custom']
const NONE = '__none'
const label = (key: string) => PLACEHOLDERS.find((p) => p.key === key)?.label ?? key

/** "Namaste {{1}}, thanks for {{2}}" with the chosen values shown as [Name], [Amount]. */
function previewBody(body: string, params: string[]) {
  return body.replace(/\{\{\s*(\d+)\s*\}\}/g, (m, n: string) => (params[Number(n) - 1] ? `[${label(params[Number(n) - 1])}]` : m))
}

/**
 * Automatic sending with the WhatsApp Business Cloud API: shows whether the
 * API is connected, sends a test message and maps each app message to an
 * approved Meta template. The access token stays in the API's settings.
 */
export function WhatsAppApiCard() {
  const { festival, refresh } = useAuth()
  const [status, setStatus] = useState<WhatsAppStatus | null>(null)
  const [checking, setChecking] = useState(true)
  const [templates, setTemplates] = useState<MetaTemplate[] | null>(null)
  const [templatesError, setTemplatesError] = useState<string | null>(null)
  const [map, setMap] = useState<Partial<Record<TemplateKey, ApiTemplate>>>({})
  const [saving, setSaving] = useState(false)
  const [testPhone, setTestPhone] = useState('')
  const [testing, setTesting] = useState(false)

  const check = async (force = false) => {
    setChecking(true)
    const s = await loadWhatsAppStatus(force)
    setStatus(s)
    setChecking(false)
    if (s?.configured && s.connected && s.templates_available) {
      whatsappService
        .templates()
        .then((t) => {
          setTemplates(t)
          setTemplatesError(null)
        })
        .catch((e) => setTemplatesError(errorMessage(e)))
    }
  }
  useEffect(() => {
    check()
  }, [])

  useEffect(() => {
    setMap((festival?.whatsapp_api_templates ?? {}) as Partial<Record<TemplateKey, ApiTemplate>>)
  }, [festival])

  const approved = useMemo(() => (templates ?? []).filter((t) => t.status === 'APPROVED'), [templates])
  const find = (t?: ApiTemplate) => (t ? (templates ?? []).find((x) => x.name === t.name && x.language === t.language) : undefined)

  const setKind = (k: TemplateKey, t: ApiTemplate | null) =>
    setMap((m) => {
      const next = { ...m }
      if (t) next[k] = t
      else delete next[k]
      return next
    })

  const pickTemplate = (k: TemplateKey, value: string) => {
    if (value === NONE) return setKind(k, null)
    const [name, language] = value.split('|')
    const meta = approved.find((t) => t.name === name && t.language === language)
    const count = meta?.param_count ?? 0
    const old = map[k]?.params ?? []
    // a sensible start: Name first, then the message's own values
    const guess = ['name', ...(k === 'thank_you' || k === 'pending' ? ['amount', 'festival'] : k === 'auction' || k === 'auction_won' ? ['item', 'bid'] : k === 'event' ? ['event', 'date', 'time', 'place'] : ['festival', 'signature'])]
    setKind(k, { name, language, params: Array.from({ length: count }, (_, i) => old[i] ?? guess[i] ?? 'name') })
  }

  const save = async () => {
    for (const k of KEYS) {
      const t = map[k]
      if (t && (!/^[a-z0-9_]+$/.test(t.name) || !/^[a-z]{2,3}(_[A-Z]{2})?$/.test(t.language))) {
        toast.error(`${TEMPLATE_INFO[k].label}: template name is small letters, numbers and _; language like en or en_US`)
        return
      }
    }
    setSaving(true)
    try {
      await memberService.updateFestival({ whatsapp_api_templates: map as Record<string, ApiTemplate> })
      await refresh()
      toast.success('Automatic WhatsApp templates saved')
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setSaving(false)
    }
  }

  const test = async () => {
    setTesting(true)
    try {
      const r = await whatsappService.test(testPhone)
      toast.success(`Test message sent to +${r.to}. Check WhatsApp on that phone.`)
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setTesting(false)
    }
  }

  const ready = Boolean(status?.configured && status.connected)

  return (
    <Card id="whatsapp-api" className="scroll-mt-24">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-600 text-white">
            <Zap className="h-4 w-4" />
          </span>
          Automatic WhatsApp (Business API)
        </CardTitle>
        <CardDescription>
          Sends messages straight from the app, without opening WhatsApp for each person. Uses your WhatsApp Business number and templates that Meta has
          approved. Meta charges per message.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {checking ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Checking WhatsApp…
          </p>
        ) : !status?.configured ? (
          <div className="space-y-2 rounded-xl bg-muted/60 p-3 text-sm">
            <p className="font-medium">Not set up yet. Click-to-chat (free) keeps working.</p>
            <p className="text-muted-foreground">
              Put <code className="rounded bg-background px-1">WHATSAPP_PHONE_NUMBER_ID</code> and <code className="rounded bg-background px-1">WHATSAPP_ACCESS_TOKEN</code>{' '}
              in the API's settings (backend <code>.env</code>), then restart the API. Add <code className="rounded bg-background px-1">WHATSAPP_BUSINESS_ACCOUNT_ID</code> to
              pick templates from a list. Never put the token in the app or in chat.
            </p>
          </div>
        ) : !status.connected ? (
          <div className="flex items-start gap-2 rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-medium">WhatsApp did not accept the settings</p>
              <p>{status.error}</p>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-emerald-500/10 p-3 text-sm text-emerald-900 dark:text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span className="font-medium">Connected</span>
            <span>
              {status.phone}
              {status.verified_name ? ` · ${status.verified_name}` : ''}
            </span>
            {status.quality_rating && <Badge variant={status.quality_rating === 'GREEN' ? 'success' : 'warning'}>Quality {status.quality_rating.toLowerCase()}</Badge>}
            <Badge variant={status.webhook_ready ? 'success' : 'muted'}>{status.webhook_ready ? 'Delivery reports on' : 'Delivery reports off'}</Badge>
          </div>
        )}
        {!checking && (
          <Button variant="ghost" size="sm" onClick={() => check(true)}>
            <RefreshCw /> Check again
          </Button>
        )}

        {ready && (
          <>
            <div className="space-y-1.5">
              <label htmlFor="wa-test" className="text-sm font-medium">Send a test message</label>
              <div className="flex flex-wrap gap-2">
                <Input id="wa-test" value={testPhone} onChange={(e) => setTestPhone(e.target.value)} placeholder="Your phone number" inputMode="tel" className="max-w-xs" />
                <Button variant="outline" onClick={test} disabled={testing || testPhone.replace(/\D/g, '').length < 10}>
                  {testing ? <Loader2 className="animate-spin" /> : <Send />} Send hello_world
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">With Meta's test number, only the (up to 5) numbers added in Meta → WhatsApp → API Setup can receive messages.</p>
            </div>

            <div className="space-y-3">
              <div>
                <p className="text-sm font-medium">Template for each message</p>
                <p className="text-xs text-muted-foreground">
                  Create the templates in WhatsApp Manager first (category Utility or Marketing). Then pick one here and choose what goes in {'{{1}}'}, {'{{2}}'}…
                  Messages without a template are sent with click-to-chat only.
                </p>
                {templatesError && <p className="mt-1 text-xs text-destructive">{templatesError}</p>}
              </div>
              <div className="grid gap-3 lg:grid-cols-2">
                {KEYS.map((k) => {
                  const t = map[k]
                  const meta = find(t)
                  const listed = templates !== null
                  return (
                    <div key={k} className="space-y-2 rounded-xl border p-3">
                      <p className="text-sm font-semibold">
                        {TEMPLATE_INFO[k].emoji} {TEMPLATE_INFO[k].label}
                      </p>
                      {listed ? (
                        <Select
                          aria-label={`Template for ${TEMPLATE_INFO[k].label}`}
                          value={t ? `${t.name}|${t.language}` : NONE}
                          onValueChange={(v) => pickTemplate(k, v)}
                          options={[
                            { value: NONE, label: 'Not sent automatically' },
                            ...approved.map((x) => ({ value: `${x.name}|${x.language}`, label: x.name, hint: x.language })),
                            ...(t && !meta ? [{ value: `${t.name}|${t.language}`, label: t.name, hint: `${t.language} · not approved`, disabled: true }] : []),
                          ]}
                        />
                      ) : (
                        <div className="flex gap-2">
                          <Input
                            aria-label={`Template name for ${TEMPLATE_INFO[k].label}`}
                            placeholder="template_name"
                            value={t?.name ?? ''}
                            onChange={(e) => {
                              const name = e.target.value.trim().toLowerCase()
                              setKind(k, name ? { name, language: t?.language ?? 'en', params: t?.params ?? ['name'] } : null)
                            }}
                          />
                          <Input
                            aria-label={`Language for ${TEMPLATE_INFO[k].label}`}
                            placeholder="en"
                            className="w-24"
                            value={t?.language ?? ''}
                            disabled={!t}
                            onChange={(e) => t && setKind(k, { ...t, language: e.target.value.trim() })}
                          />
                        </div>
                      )}
                      {t && (
                        <div className="space-y-2">
                          {t.params.map((p, i) => (
                            <div key={i} className="flex items-center gap-2">
                              <span className="w-12 shrink-0 font-mono text-xs text-muted-foreground">{`{{${i + 1}}}`}</span>
                              <Select
                                aria-label={`Value ${i + 1} for ${TEMPLATE_INFO[k].label}`}
                                value={p}
                                onValueChange={(v) => setKind(k, { ...t, params: t.params.map((x, j) => (j === i ? v : x)) })}
                                options={PLACEHOLDERS.map((x) => ({ value: x.key, label: x.label }))}
                              />
                              {!meta && (
                                <Button variant="ghost" size="icon" aria-label="Remove value" onClick={() => setKind(k, { ...t, params: t.params.filter((_, j) => j !== i) })}>
                                  <X />
                                </Button>
                              )}
                            </div>
                          ))}
                          {!meta && t.params.length < 10 && (
                            <Button variant="ghost" size="sm" onClick={() => setKind(k, { ...t, params: [...t.params, 'name'] })}>
                              <Plus /> Add value
                            </Button>
                          )}
                          {meta && (
                            <div className="whitespace-pre-wrap rounded-xl rounded-tl-sm bg-[#dcf8c6] p-2.5 text-xs text-[#111b21] dark:bg-emerald-900/60 dark:text-emerald-50">
                              {previewBody(meta.body, t.params)}
                            </div>
                          )}
                          {meta?.named_params && <p className="text-xs text-destructive">This template uses named values; create it with numbered values ({'{{1}}'}, {'{{2}}'}) instead.</p>}
                          {meta?.has_header_value && <p className="text-xs text-destructive">This template has a header with a value or picture, which the app doesn't fill. Use a template without one.</p>}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
              <Button onClick={save} disabled={saving}>
                {saving ? <Loader2 className="animate-spin" /> : <Save />} Save automatic templates
              </Button>
            </div>
          </>
        )}
        {!ready && !checking && (
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <WhatsAppIcon className="h-3.5 w-3.5" /> Until then the WhatsApp buttons open each chat with the message filled in (free).
          </p>
        )}
      </CardContent>
    </Card>
  )
}
