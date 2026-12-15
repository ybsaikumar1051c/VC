import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { AlertTriangle, Check, CheckCircle2, CheckCheck, Copy, Info, Loader2, Phone, RotateCcw, Search, Send, Settings2, Users, UsersRound, Zap } from 'lucide-react'
import { Page } from '@/components/common/Motion'
import { PageHeader } from '@/components/common/PageHeader'
import { EmptyState } from '@/components/common/EmptyState'
import { WhatsAppIcon } from '@/components/messages/ContactButtons'
import { Badge } from '@/components/ui/badge'
import { Dialog } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input, Textarea } from '@/components/ui/input'
import { Progress, Tabs } from '@/components/ui/misc'
import { Select } from '@/components/ui/select'
import { useAuth } from '@/hooks/useAuth'
import { useFetch } from '@/hooks/useFetch'
import { auctionVars, eventVars } from '@/lib/messageVars'
import { cn } from '@/lib/utils'
import {
  PLACEHOLDERS,
  TEMPLATE_INFO,
  apiTemplate,
  baseVars,
  fillTemplate,
  openWhatsApp,
  templateText,
  waLink,
  waNumber,
  waShareLink,
  type MessageVars,
  type TemplateKey,
} from '@/lib/whatsapp'
import { auctionService } from '@/services/auctionService'
import { collectionService } from '@/services/collectionService'
import { donorService } from '@/services/donorService'
import { eventService } from '@/services/eventService'
import { errorMessage } from '@/services/api'
import { SEND_BATCH, apiVars, useWhatsAppApi, whatsappService, type SendResult, type WhatsAppMessage } from '@/services/whatsappService'
import { formatINR } from '@/utils/currency'
import { formatDateTime, todayISO } from '@/utils/date'

interface Recipient {
  key: string
  name: string
  phone: string | null
  vars: MessageVars
  note?: string
}

type Audience = 'all' | 'given' | 'not_given'
const KINDS: TemplateKey[] = ['thank_you', 'pending', 'festival', 'auction', 'auction_won', 'event', 'custom']
/** Messages that are the same for everyone can also go to a group or broadcast list. */
const GROUP_KINDS: TemplateKey[] = ['festival', 'auction', 'event', 'custom']

/** "Namaste {name} garu" → "Namaste" for a group message. */
function groupText(template: string, vars: MessageVars) {
  const t = template.replace(/,?\s*\{name\}\s*(garu|గారు|గారికి)?/g, '').replace(/ +([!,.])/g, '$1')
  return fillTemplate(t, vars)
}

export default function Messages() {
  const { festival, festivalId, can } = useAuth()
  const [kind, setKind] = useState<TemplateKey>('festival')
  const [audience, setAudience] = useState<Audience>('all')
  const [eventId, setEventId] = useState<string>('')
  const [auctionId, setAuctionId] = useState<string>('')
  const [template, setTemplate] = useState(() => templateText(festival, 'festival'))
  const [search, setSearch] = useState('')
  const [unselected, setUnselected] = useState<Set<string>>(new Set())

  const donors = useFetch(() => donorService.list({ page_size: 1000, sort: 'name' }), [])
  const pending = useFetch(() => collectionService.list({ status: 'pending', page_size: 1000 }), [], { enabled: kind === 'pending' })
  const events = useFetch(() => eventService.list('upcoming'), [], { enabled: kind === 'event' })
  const auctions = useFetch(() => auctionService.list({ page_size: 100 }), [], { enabled: kind === 'auction' || kind === 'auction_won' })

  useEffect(() => {
    setTemplate(templateText(festival, kind))
    setUnselected(new Set())
  }, [kind, festival])

  const openAuctions = (auctions.data?.items ?? []).filter((a) => a.status === 'open')
  const eventList = (events.data ?? []).filter((e) => e.status === 'scheduled')
  useEffect(() => {
    if (kind === 'auction' && !openAuctions.some((a) => a.id === auctionId)) setAuctionId(openAuctions[0]?.id ?? '')
    if (kind === 'event' && !eventList.some((e) => e.id === eventId)) setEventId(eventList[0]?.id ?? '')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, auctions.data, events.data])

  const shared: MessageVars = useMemo(() => {
    const v = { ...baseVars(festival) }
    if (kind === 'auction') {
      const a = openAuctions.find((x) => x.id === auctionId)
      if (a) Object.assign(v, auctionVars(a))
    }
    if (kind === 'event') {
      const e = eventList.find((x) => x.id === eventId)
      if (e) Object.assign(v, eventVars(e))
    }
    return v
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [festival, kind, auctionId, eventId, auctions.data, events.data])

  const recipients: Recipient[] = useMemo(() => {
    const all = donors.data?.items ?? []
    if (kind === 'thank_you')
      return all.filter((d) => (d.total_paise ?? 0) > 0).map((d) => ({ key: d.id, name: d.full_name, phone: d.phone, vars: { amount: formatINR(d.total_paise ?? 0) }, note: formatINR(d.total_paise ?? 0) }))
    if (kind === 'pending') {
      const byDonor = new Map<string, Recipient & { paise: number }>()
      for (const c of pending.data?.items ?? []) {
        const id = c.donor_id
        const r = byDonor.get(id) ?? { key: id, name: c.donor?.full_name ?? 'Donor', phone: c.donor?.phone ?? null, vars: {}, paise: 0 }
        r.paise += c.amount_paise
        r.vars = { amount: formatINR(r.paise) }
        r.note = `${formatINR(r.paise)} pending`
        byDonor.set(id, r)
      }
      return [...byDonor.values()].sort((a, b) => a.name.localeCompare(b.name))
    }
    if (kind === 'auction_won')
      return (auctions.data?.items ?? [])
        .filter((a) => a.status === 'closed' && a.winning_bid)
        .map((a) => ({ key: a.id, name: a.winning_bid!.bidder_name, phone: a.winning_bid!.bidder_phone, vars: auctionVars(a), note: `${a.item_name} · ${formatINR(a.winning_bid!.amount_paise)}` }))
    return all
      .filter((d) => audience === 'all' || (audience === 'given' ? d.has_given : !d.has_given))
      .map((d) => ({ key: d.id, name: d.full_name, phone: d.phone, vars: {}, note: d.area ?? undefined }))
  }, [kind, audience, donors.data, pending.data, auctions.data])

  const reachable = recipients.filter((r) => waNumber(r.phone))
  const noPhone = recipients.length - reachable.length
  const term = search.trim().toLowerCase()
  const shown = term ? reachable.filter((r) => r.name.toLowerCase().includes(term) || (r.phone ?? '').includes(term)) : reachable
  const selected = reachable.filter((r) => !unselected.has(r.key))

  // Sent ticks survive a refresh (per festival, message type and day).
  const campaign = `vf-wa-sent:${festivalId}:${kind}:${auctionId || eventId || audience}:${todayISO()}`
  const [sent, setSent] = useState<Set<string>>(new Set())
  useEffect(() => {
    try {
      setSent(new Set(JSON.parse(localStorage.getItem(campaign) ?? '[]')))
    } catch {
      setSent(new Set())
    }
  }, [campaign])
  const markSent = (key: string, on = true) => {
    setSent((prev) => {
      const next = new Set(prev)
      if (on) next.add(key)
      else next.delete(key)
      localStorage.setItem(campaign, JSON.stringify([...next]))
      return next
    })
  }

  // Automatic sending (WhatsApp Business API), when it is set up and this message has an approved template.
  const api = useWhatsAppApi()
  const mapped = apiTemplate(festival, kind)
  const autoReady = api.ready && Boolean(mapped)
  const [results, setResults] = useState<Map<string, SendResult>>(new Map())
  const [autoOpen, setAutoOpen] = useState(false)
  const [auto, setAuto] = useState<{ done: number; total: number; sent: number; failed: number; running: boolean } | null>(null)
  useEffect(() => setResults(new Map()), [campaign])
  const log = useFetch(() => whatsappService.messages(30), [], { enabled: api.ready })

  const messageFor = (r: Recipient) => fillTemplate(template, { ...shared, name: r.name, ...r.vars })
  const send = (r: Recipient) => {
    const url = waLink(r.phone, messageFor(r))
    if (!url) return
    openWhatsApp(url)
    markSent(r.key)
  }
  const nextUp = selected.find((r) => !sent.has(r.key))
  const toSend = selected.filter((r) => !sent.has(r.key))

  const runAuto = async () => {
    const people = toSend
    setAuto({ done: 0, total: people.length, sent: 0, failed: 0, running: true })
    let sentN = 0
    let failedN = 0
    for (let i = 0; i < people.length; i += SEND_BATCH) {
      const batch = people.slice(i, i + SEND_BATCH)
      try {
        const res = await whatsappService.send(
          kind,
          batch.map((r) => ({ name: r.name, phone: r.phone ?? '', vars: apiVars({ ...shared, name: r.name, ...r.vars }) })),
        )
        setResults((prev) => {
          const next = new Map(prev)
          res.results.forEach((x, j) => next.set(batch[j].key, x))
          return next
        })
        res.results.forEach((x, j) => x.ok && markSent(batch[j].key))
        sentN += res.sent
        failedN += res.failed
        setAuto({ done: i + batch.length, total: people.length, sent: sentN, failed: failedN, running: true })
      } catch (e) {
        toast.error(errorMessage(e))
        break
      }
    }
    setAuto((a) => (a ? { ...a, running: false } : a))
    log.reload()
    if (sentN) toast.success(`${sentN} message${sentN === 1 ? '' : 's'} sent on WhatsApp${failedN ? `, ${failedN} failed` : ''}`)
  }
  const failedHere = selected.filter((r) => results.get(r.key) && !results.get(r.key)!.ok)
  const sentCount = selected.filter((r) => sent.has(r.key)).length
  const preview = selected[0] ?? reachable[0]

  const insert = (key: string) => setTemplate((t) => `${t}${t.endsWith(' ') || t.endsWith('\n') || !t ? '' : ' '}{${key}}`)
  const loading = donors.loading || (kind === 'pending' && pending.loading) || ((kind === 'auction' || kind === 'auction_won') && auctions.loading)
  const needsPick = (kind === 'auction' && !openAuctions.length) || (kind === 'event' && !eventList.length)

  return (
    <Page>
      <PageHeader
        title="WhatsApp messages"
        description="Thank donors, remind pending Chandha, wish everyone, announce the live auction or invite to events."
        actions={
          can('settings.manage') && (
            <Button asChild variant="outline">
              <Link to="/settings/general#messages">
                <Settings2 /> Edit templates
              </Link>
            </Button>
          )
        }
      />

      <div className="flex items-start gap-2 rounded-xl bg-emerald-500/10 p-3 text-sm text-emerald-900 dark:text-emerald-200">
        <Info className="mt-0.5 h-4 w-4 shrink-0" />
        {api.ready ? (
          <p>
            <b>Automatic sending is on</b> ({api.status?.phone}): messages that have an approved template go out straight from the app with <b>Send automatically</b>.
            Meta charges per message. The free one-by-one buttons still work for everything.
          </p>
        ) : (
        <p>
          Free, using WhatsApp click-to-chat: each message opens in WhatsApp already written, and you tap <b>Send</b>. WhatsApp doesn't allow free automatic bulk sending.
          For greetings and invites to a big list, use <b>Send to a group</b> with a WhatsApp group or broadcast list.
        </p>
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>1. What do you want to send?</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
            {KINDS.map((k) => (
              <motion.button
                key={k}
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={() => setKind(k)}
                aria-pressed={kind === k}
                className={cn(
                  'flex flex-col items-start gap-1 rounded-2xl border p-3 text-left transition-colors',
                  kind === k ? 'border-[#25D366] bg-[#25D366]/10 ring-1 ring-[#25D366]/40' : 'bg-card hover:bg-muted/60',
                )}
              >
                <span className="text-xl" aria-hidden>{TEMPLATE_INFO[k].emoji}</span>
                <span className="text-sm font-semibold leading-tight">{TEMPLATE_INFO[k].label}</span>
                <span className="text-xs text-muted-foreground">{TEMPLATE_INFO[k].hint}</span>
              </motion.button>
            ))}
          </div>

          {kind === 'auction' && openAuctions.length > 0 && (
            <div className="max-w-sm space-y-1.5">
              <p className="text-sm font-medium">Auction</p>
              <Select value={auctionId} onValueChange={setAuctionId} aria-label="Auction" options={openAuctions.map((a) => ({ value: a.id, label: a.item_name }))} />
            </div>
          )}
          {kind === 'event' && eventList.length > 0 && (
            <div className="max-w-sm space-y-1.5">
              <p className="text-sm font-medium">Event</p>
              <Select value={eventId} onValueChange={setEventId} aria-label="Event" options={eventList.map((e) => ({ value: e.id, label: e.title, hint: eventVars(e).date }))} />
            </div>
          )}
          {needsPick && (
            <p className="text-sm text-muted-foreground">
              {kind === 'auction' ? 'No auction is live right now. Start one under Laddu Auction.' : 'No upcoming events. Add one under Events & reminders.'}
            </p>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="min-w-0 lg:col-span-2">
          <CardHeader>
            <CardTitle>2. Message</CardTitle>
            <CardDescription>Words in {'{curly brackets}'} are filled in for each person. Changes here are for this sending only.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Textarea value={template} onChange={(e) => setTemplate(e.target.value)} rows={9} aria-label="Message template" className="min-h-[14rem] font-mono text-[13px] leading-relaxed" />
            <div className="flex flex-wrap gap-1.5">
              {PLACEHOLDERS.map((p) => (
                <button key={p.key} type="button" onClick={() => insert(p.key)} className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium hover:bg-accent">
                  + {p.label}
                </button>
              ))}
            </div>
            <div className="flex justify-end">
              <Button variant="ghost" size="sm" onClick={() => setTemplate(templateText(festival, kind))}>
                <RotateCcw /> Saved template
              </Button>
            </div>
            {preview && (
              <div>
                <p className="mb-1.5 text-xs font-medium text-muted-foreground">Preview for {preview.name}</p>
                <div className="whitespace-pre-wrap rounded-2xl rounded-tl-sm bg-[#dcf8c6] p-3 text-sm text-[#111b21] shadow-sm dark:bg-emerald-900/60 dark:text-emerald-50">
                  {messageFor(preview)}
                </div>
              </div>
            )}
            {GROUP_KINDS.includes(kind) && (
            <div className="flex flex-wrap gap-2 border-t pt-3">
              <Button variant="outline" onClick={() => openWhatsApp(waShareLink(groupText(template, shared)))}>
                <Users /> Send to a group
              </Button>
              <Button
                variant="ghost"
                onClick={async () => {
                  await navigator.clipboard?.writeText(groupText(template, shared))
                  toast.success('Message copied: paste it in any group')
                }}
              >
                <Copy /> Copy
              </Button>
            </div>
            )}
          </CardContent>
        </Card>

        <Card className="min-w-0 lg:col-span-3">
          <CardHeader className="space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-1.5">
                <CardTitle>3. Send one by one</CardTitle>
                <CardDescription>
                  {selected.length} selected{noPhone ? ` · ${noPhone} without a phone number` : ''}
                </CardDescription>
              </div>
              {GROUP_KINDS.includes(kind) && (
                <Tabs
                  id="msg-audience"
                  value={audience}
                  onChange={setAudience}
                  options={[
                    { value: 'all', label: 'All donors' },
                    { value: 'given', label: 'Gave' },
                    { value: 'not_given', label: 'Not yet' },
                  ]}
                />
              )}
            </div>
            {api.ready && selected.length > 0 && (
              autoReady ? (
                <div className="space-y-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-3">
                  <p className="text-sm font-medium">
                    <Zap className="mr-1.5 inline h-4 w-4 align-[-3px] text-emerald-600" />
                    Automatic · template <code className="break-all text-xs">{mapped!.name}</code>
                  </p>
                  {toSend.length > 0 ? (
                    <Button className="w-full bg-emerald-700 text-white hover:bg-emerald-800" size="lg" onClick={() => { setAuto(null); setAutoOpen(true) }} disabled={needsPick}>
                      <Zap className="h-5 w-5" /> Send automatically to {toSend.length}
                    </Button>
                  ) : (
                    <p className="text-center text-sm text-muted-foreground">Everyone selected has been sent this message today.</p>
                  )}
                  {failedHere.length > 0 && (
                    <p className="flex items-center gap-1.5 text-xs text-destructive">
                      <AlertTriangle className="h-3.5 w-3.5" /> {failedHere.length} could not be sent: see the list below. Try them one by one.
                    </p>
                  )}
                </div>
              ) : (
                <p className="rounded-xl bg-muted/50 p-2.5 text-xs text-muted-foreground">
                  <Zap className="mr-1 inline h-3.5 w-3.5" />
                  To send this message automatically, choose its approved template in{' '}
                  {can('settings.manage') ? <Link to="/settings/general#whatsapp-api" className="font-medium underline">Settings → Automatic WhatsApp</Link> : 'Settings (ask an admin)'}.
                </p>
              )
            )}
            {selected.length > 0 && (
              <div className="space-y-2 rounded-2xl bg-muted/50 p-3">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium">
                    {sentCount} of {selected.length} sent
                  </span>
                  {sentCount > 0 && (
                    <button type="button" className="text-xs text-muted-foreground hover:text-foreground" onClick={() => { localStorage.removeItem(campaign); setSent(new Set()) }}>
                      Start again
                    </button>
                  )}
                </div>
                <Progress value={selected.length ? (sentCount / selected.length) * 100 : 0} barClassName="bg-[#25D366]" />
                {nextUp ? (
                  <Button className="w-full bg-[#25D366] text-white hover:bg-[#1ebe5b]" size="lg" onClick={() => send(nextUp)} disabled={needsPick}>
                    <WhatsAppIcon className="h-5 w-5" /> Send to {nextUp.name}
                  </Button>
                ) : (
                  <p className="flex items-center justify-center gap-2 py-2 text-sm font-semibold text-success">
                    <CheckCircle2 className="h-5 w-5" /> All done
                  </p>
                )}
                <p className="text-center text-xs text-muted-foreground">After sending in WhatsApp, come back here and tap again for the next person.</p>
              </div>
            )}
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name or phone" className="pl-9" aria-label="Search people" />
              </div>
              <Button variant="ghost" size="sm" onClick={() => setUnselected(new Set())}>Select all</Button>
              <Button variant="ghost" size="sm" onClick={() => setUnselected(new Set(reachable.map((r) => r.key)))}>None</Button>
            </div>
            {loading ? (
              <div className="space-y-2">{[0, 1, 2, 3].map((i) => <div key={i} className="h-14 animate-pulse rounded-xl bg-muted" />)}</div>
            ) : !reachable.length ? (
              <EmptyState
                icon={UsersRound}
                title="Nobody to send to"
                description={
                  kind === 'pending' ? 'No pending Chandha right now.' : kind === 'auction_won' ? 'No auction winner is waiting to pay.' : kind === 'thank_you' ? 'No Chandha collected yet.' : 'Add phone numbers to donors to message them.'
                }
              />
            ) : (
              <ul className="max-h-[32rem] divide-y overflow-y-auto rounded-xl border">
                {shown.map((r) => {
                  const on = !unselected.has(r.key)
                  const done = sent.has(r.key)
                  return (
                    <li key={r.key} className={cn('flex items-center gap-3 px-3 py-2.5', !on && 'opacity-50')}>
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={() =>
                          setUnselected((prev) => {
                            const next = new Set(prev)
                            if (on) next.add(r.key)
                            else next.delete(r.key)
                            return next
                          })
                        }
                        className="h-5 w-5 shrink-0 accent-[#25D366]"
                        aria-label={`Include ${r.name}`}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{r.name}</p>
                        <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                          <Phone className="h-3 w-3 shrink-0" /> {r.phone}
                          {r.note && <span className="truncate"> · {r.note}</span>}
                        </p>
                      </div>
                      {results.get(r.key) && !results.get(r.key)!.ok && !done && (
                        <Badge variant="destructive" title={results.get(r.key)!.error ?? ''} className="max-w-[9rem] truncate sm:max-w-[14rem]">
                          <AlertTriangle /> {results.get(r.key)!.error ?? 'Failed'}
                        </Badge>
                      )}
                      {done ? (
                        <button type="button" onClick={() => markSent(r.key, false)} title="Mark as not sent">
                          <Badge variant="success">{results.get(r.key)?.ok ? <Zap /> : <Check />} Sent</Badge>
                        </button>
                      ) : (
                        <Button size="sm" variant="outline" onClick={() => send(r)} disabled={!on || needsPick} aria-label={`Send to ${r.name}`}>
                          <Send /> <span className="hidden sm:inline">Send</span>
                        </Button>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {api.ready && <AutoLog messages={log.data ?? []} loading={log.loading} />}

      <Dialog
        open={autoOpen}
        onOpenChange={(o) => !auto?.running && setAutoOpen(o)}
        title={auto ? (auto.running ? 'Sending on WhatsApp…' : 'Done') : `Send automatically to ${toSend.length}?`}
        description={
          auto
            ? `${auto.sent} sent${auto.failed ? ` · ${auto.failed} failed` : ''} of ${auto.total}`
            : `WhatsApp sends the approved template "${mapped?.name}" (${mapped?.language}) to each person. Meta charges for every message.`
        }
        footer={
          auto ? (
            <Button onClick={() => setAutoOpen(false)} disabled={auto.running}>
              {auto.running ? <Loader2 className="animate-spin" /> : <Check />} {auto.running ? 'Please wait' : 'Close'}
            </Button>
          ) : (
            <>
              <Button variant="outline" onClick={() => setAutoOpen(false)}>Cancel</Button>
              <Button className="bg-emerald-700 text-white hover:bg-emerald-800" onClick={runAuto}>
                <Zap /> Send {toSend.length} message{toSend.length === 1 ? '' : 's'}
              </Button>
            </>
          )
        }
      >
        {auto ? (
          <div className="space-y-3">
            <Progress value={auto.total ? (auto.done / auto.total) * 100 : 0} barClassName="bg-emerald-600" />
            {!auto.running && failedHere.length > 0 && (
              <ul className="max-h-48 space-y-1 overflow-y-auto text-sm">
                {failedHere.map((r) => (
                  <li key={r.key} className="flex gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                    <span><b>{r.name}</b>: {results.get(r.key)?.error}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          mapped && toSend[0] && (
            <div className="space-y-2 text-sm">
              <p className="text-muted-foreground">Values for {toSend[0].name}:</p>
              <ul className="space-y-1 rounded-xl bg-muted/50 p-3 font-mono text-xs">
                {mapped.params.map((p, i) => (
                  <li key={i}>
                    {`{{${i + 1}}}`} = {apiVars({ ...shared, name: toSend[0].name, ...toSend[0].vars })[p] ?? '-'}
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground">Changes in box 2 are not used here: WhatsApp only sends the words Meta approved.</p>
            </div>
          )
        )}
      </Dialog>
    </Page>
  )
}

const STATUS_BADGE: Record<WhatsAppMessage['status'], { variant: 'muted' | 'info' | 'success' | 'destructive'; label: string }> = {
  sent: { variant: 'muted', label: 'Sent' },
  delivered: { variant: 'info', label: 'Delivered' },
  read: { variant: 'success', label: 'Read' },
  failed: { variant: 'destructive', label: 'Failed' },
}

function AutoLog({ messages, loading }: { messages: WhatsAppMessage[]; loading: boolean }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CheckCheck className="h-5 w-5 text-emerald-600" /> Sent automatically
        </CardTitle>
        <CardDescription>The latest messages sent by the app, with what WhatsApp reports back.</CardDescription>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="h-14 animate-pulse rounded-xl bg-muted" />
        ) : !messages.length ? (
          <p className="text-sm text-muted-foreground">Nothing sent automatically yet.</p>
        ) : (
          <ul className="max-h-96 divide-y overflow-y-auto rounded-xl border">
            {messages.map((m) => {
              const b = STATUS_BADGE[m.status]
              return (
                <li key={m.id} className="flex items-center gap-3 px-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {m.recipient_name || `+${m.to_phone}`}{' '}
                      <span className="font-normal text-muted-foreground">· {m.kind === 'test' ? 'Test' : TEMPLATE_INFO[m.kind].label}</span>
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      +{m.to_phone} · {formatDateTime(m.created_at)}
                      {m.error ? ` · ${m.error}` : ''}
                    </p>
                  </div>
                  <Badge variant={b.variant}>{b.label}</Badge>
                </li>
              )
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
