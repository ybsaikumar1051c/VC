import { useState } from 'react'
import { officialName } from '@/lib/whatsapp'
import { motion } from 'framer-motion'
import { CalendarHeart, Gavel, Gift, HandCoins, Handshake, MailPlus, MapPin, Pencil, Phone, Plus, ShieldCheck, Trophy } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { ErrorState } from '@/components/common/EmptyState'
import { CardsSkeleton } from '@/components/common/Loader'
import { AnimatedAmount, AnimatedCount, Page, riseIn, stagger } from '@/components/common/Motion'
import { PageHeader } from '@/components/common/PageHeader'
import { StatusBadge } from '@/components/common/StatusBadge'
import { YEAR_RAMP } from '@/components/dashboard/chartTheme'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Avatar } from '@/components/ui/misc'
import { useAuth } from '@/hooks/useAuth'
import { useFetch } from '@/hooks/useFetch'
import { cn } from '@/lib/utils'
import { donorService } from '@/services/donorService'
import { memberService } from '@/services/memberService'
import { InviteDialog } from '@/pages/committee/Members'
import type { DonorYear } from '@/types/event'
import { formatINR, PAYMENT_MODE_LABELS } from '@/utils/currency'
import { formatDate } from '@/utils/date'
import { DonorFormDialog } from './Donors'
import { ContactButtons } from '@/components/messages/ContactButtons'

export default function DonorProfile() {
  const { id = '' } = useParams()
  const { can } = useAuth()
  const [editing, setEditing] = useState(false)
  const [inviting, setInviting] = useState(false)
  const members = useFetch(() => memberService.list(), [])
  const { data: donor, error: donorError, reload: reloadDonor } = useFetch(() => donorService.get(id), [id])
  const { data: history, loading, error, reload } = useFetch(() => donorService.history(id), [id])
  const years = history?.years ?? []
  const current = years.find((y) => y.is_current)
  const totalChandha = years.reduce((s, y) => s + y.chandha_paise, 0)
  const wins = years.flatMap((y) => y.auctions_won.map((w) => ({ ...w, year: y.year })))
  const winPaise = wins.reduce((s, w) => s + w.amount_paise, 0)
  const sponsorships = years.flatMap((y) => y.sponsorships.map((sp) => ({ ...sp, year: y.year })))
  const yearsGiven = years.filter((y) => y.chandha_paise > 0).length

  const email = donor?.email?.trim().toLowerCase()
  const member = email ? members.data?.find((m) => m.user?.email?.toLowerCase() === email) : undefined
  const failed = (error && !history) || (donorError && !donor)
  return (
    <Page>
      <PageHeader
        backTo="/donors"
        eyebrow="Donor profile"
        title={
          <span className="flex items-center gap-3">
            <Avatar name={donor?.full_name ?? history?.donor.full_name} className="h-12 w-12 text-base" />
            <span className="min-w-0">
              <span className="block truncate">{donor?.full_name ?? history?.donor.full_name ?? 'Donor'}</span>
              {donor?.official_name?.trim() && donor.official_name.trim() !== donor.full_name && (
                <span className="block truncate text-sm font-normal text-muted-foreground" title="Official name: used on receipts and WhatsApp messages">
                  {donor.official_name}
                </span>
              )}
            </span>
          </span>
        }
        description={
          donor && (
            <span className="flex flex-wrap items-center gap-2 pt-1">
              {donor.phone && (
                <a href={`tel:${donor.phone}`} className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-sm hover:bg-accent">
                  <Phone className="h-3.5 w-3.5" /> {donor.phone}
                </a>
              )}
              {donor.phone && (
                <ContactButtons
                  phone={donor.phone}
                  name={officialName(donor)}
                  vars={{ amount: donor.total_paise ? formatINR(donor.total_paise) : '' }}
                  template={donor.total_paise ? 'thank_you' : 'festival'}
                  size="sm"
                />
              )}
              {donor.area && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-sm">
                  <MapPin className="h-3.5 w-3.5" /> {donor.area}
                </span>
              )}
              {member && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-sm font-semibold text-primary">
                  <ShieldCheck className="h-3.5 w-3.5" /> {`Committee ${member.role?.name?.toLowerCase() ?? member.role_code}${member.is_active ? '' : ' (inactive)'}`}
                </span>
              )}
              {donor.has_given === false && <span className="rounded-full bg-amber-500/15 px-3 py-1 text-sm font-semibold text-amber-700 dark:text-amber-400">Not given yet this year</span>}
            </span>
          )
        }
        actions={
          <div className="flex flex-wrap gap-2">
            {can('members.manage') && donor && members.data && !member && (
              <Button variant="outline" onClick={() => setInviting(true)}>
                <MailPlus /> Invite to committee
              </Button>
            )}
            {can('donors.manage') && donor && (
              <Button variant="outline" onClick={() => setEditing(true)}>
                <Pencil /> Edit
              </Button>
            )}
            {can('collections.create') && (
              <Button asChild>
                <Link to={`/collections/new?${new URLSearchParams({ donor: id, ...(donor?.previous_total_paise && { amount: String(donor.previous_total_paise) }) })}`}>
                  <Plus /> Record Chandha
                </Link>
              </Button>
            )}
          </div>
        }
      />

      {failed ? (
        <ErrorState
          message={(error || donorError)!}
          onRetry={() => {
            reload()
            reloadDonor()
          }}
        />
      ) : loading && !history ? (
        <CardsSkeleton count={4} />
      ) : (
        <>
          <motion.div variants={stagger} initial="hidden" animate="show" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat icon={HandCoins} label="Chandha, all years" value={<AnimatedAmount paise={totalChandha} />} hint={`This year ${formatINR(current?.chandha_paise ?? 0)}`} />
            <Stat icon={CalendarHeart} label="Years given" value={<><AnimatedCount value={yearsGiven} /> <span className="text-sm font-medium text-muted-foreground">of {years.length}</span></>} hint={years.length > 1 ? `Since ${years[years.length - 1].year}` : 'First year on the list'} />
            <Stat icon={Trophy} label="Laddu auction wins" value={<AnimatedCount value={wins.length} />} hint={wins.length ? `${formatINR(winPaise)} in winning bids` : `${years.reduce((s, y) => s + y.bid_count, 0)} bids placed`} />
            <Stat icon={Handshake} label="Sponsorships" value={<AnimatedCount value={sponsorships.length} />} hint={sponsorships.length ? sponsorships.slice(0, 2).map((s) => s.item).join(', ') : 'None yet'} />
          </motion.div>

          <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
            <motion.div variants={riseIn} initial="hidden" animate="show">
              <GivingByYear years={years} />
            </motion.div>
            <motion.div variants={riseIn} initial="hidden" animate="show">
              <Card className="h-full">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Trophy className="h-4 w-4 text-primary" /> Laddu auction wins
                  </CardTitle>
                  <CardDescription>Winning bids in every year, matched by donor, phone or name</CardDescription>
                </CardHeader>
                <CardContent>
                  {wins.length ? (
                    <ul className="space-y-2">
                      {wins.map((w) => (
                        <li key={w.auction_id} className="flex items-center gap-3 rounded-xl border p-3">
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-lg" aria-hidden>
                            🏆
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold">{w.item_name}</p>
                            <p className="text-xs text-muted-foreground">
                              {w.year} · {formatDate(w.auction_date)}
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="font-bold tabular">{formatINR(w.amount_paise)}</p>
                            <StatusBadge status={w.status} />
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="py-6 text-center text-sm text-muted-foreground">No laddu auction wins yet.</p>
                  )}
                </CardContent>
              </Card>
            </motion.div>
          </div>

          <div className="space-y-3">
            <h2 className="font-display text-lg font-semibold">Year by year</h2>
            <motion.div variants={stagger} initial="hidden" animate="show" className="space-y-3">
              {years.map((y) => (
                <YearCard key={y.festival_id} y={y} />
              ))}
            </motion.div>
          </div>
        </>
      )}

      {donor && <DonorFormDialog donor={editing ? donor : null} onClose={() => { setEditing(false); reloadDonor(); reload() }} />}
      {donor && <InviteDialog open={inviting} onOpenChange={setInviting} donor={donor} onInvited={() => { members.reload(); reloadDonor() }} />}
    </Page>
  )
}

function Stat({ icon: Icon, label, value, hint }: { icon: typeof Gift; label: string; value: React.ReactNode; hint?: string }) {
  return (
    <motion.div variants={riseIn}>
      <Card className="h-full">
        <CardContent className="space-y-1 p-4">
          <p className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <Icon className="h-4 w-4 text-primary" /> {label}
          </p>
          <p className="text-xl font-bold tabular sm:text-2xl">{value}</p>
          {hint && <p className="truncate text-xs text-muted-foreground">{hint}</p>}
        </CardContent>
      </Card>
    </motion.div>
  )
}

/** One bar per year (oldest at the bottom), labelled with the amount. */
function GivingByYear({ years }: { years: DonorYear[] }) {
  const max = Math.max(1, ...years.map((y) => y.chandha_paise))
  return (
    <Card className="h-full">
      <CardHeader>
        <CardTitle>Chandha by year</CardTitle>
        <CardDescription>Received amounts only</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="space-y-3">
          {years.map((y, i) => (
            <li key={y.festival_id} className="grid grid-cols-[3rem_1fr_auto] items-center gap-3 text-sm" title={`${y.year}: ${formatINR(y.chandha_paise)}`}>
              <span className={cn('font-semibold tabular', y.is_current && 'text-primary')}>{y.year}</span>
              <span className="h-3 overflow-hidden rounded-full bg-muted">
                <motion.span
                  className="block h-full rounded-full"
                  style={{ backgroundColor: y.is_current ? YEAR_RAMP[3] : YEAR_RAMP[Math.max(0, 2 - i)] }}
                  initial={{ width: 0 }}
                  animate={{ width: `${(y.chandha_paise / max) * 100}%` }}
                  transition={{ duration: 0.8, delay: 0.1 * i, ease: 'easeOut' }}
                />
              </span>
              <span className="w-24 text-right font-semibold tabular">{y.chandha_paise ? formatINR(y.chandha_paise) : <span className="font-normal text-muted-foreground">—</span>}</span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}

function YearCard({ y }: { y: DonorYear }) {
  return (
    <motion.div variants={riseIn}>
      <Card className={cn(y.is_current && 'border-primary/40')}>
        <CardContent className="space-y-3 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-display text-xl font-bold tabular">{y.year}</span>
            {y.is_current && <Badge>This year</Badge>}
            <span className="text-sm text-muted-foreground">{y.festival_name}</span>
            <span className="ml-auto text-right">
              <span className="block font-bold tabular">{formatINR(y.chandha_paise)}</span>
              <span className="text-xs text-muted-foreground">Chandha received</span>
            </span>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            {y.auctions_won.map((w) => (
              <span key={w.auction_id} className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-2.5 py-1 font-semibold text-amber-800 dark:text-amber-300">
                <Trophy className="h-3.5 w-3.5" /> Won {w.item_name} · {formatINR(w.amount_paise)}
              </span>
            ))}
            {y.bid_count > 0 && y.auctions_won.length === 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1">
                <Gavel className="h-3.5 w-3.5" /> {y.bid_count} bid{y.bid_count === 1 ? '' : 's'} in the auction
              </span>
            )}
            {y.sponsorships.map((s) => (
              <span key={s.id} className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 font-medium text-primary">
                <Handshake className="h-3.5 w-3.5" /> Sponsored {s.item}
                {s.value_paise ? ` · ${formatINR(s.value_paise)}` : ''}
                {s.status === 'pledged' ? ' (to confirm)' : ''}
              </span>
            ))}
          </div>
          {y.gifts.length ? (
            <ul className="divide-y rounded-xl border">
              {y.gifts.map((g) => (
                <li key={g.id}>
                  {y.is_current ? (
                    <Link to={`/collections/${g.id}`} className="flex items-center justify-between gap-3 px-3 py-2 text-sm hover:bg-accent/40">
                      <GiftLine g={g} />
                    </Link>
                  ) : (
                    <div className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                      <GiftLine g={g} />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">{y.is_current ? 'Nothing recorded yet this year.' : 'No Chandha that year.'}</p>
          )}
        </CardContent>
      </Card>
    </motion.div>
  )
}

function GiftLine({ g }: { g: DonorYear['gifts'][number] }) {
  return (
    <>
      <span className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{formatDate(g.collected_on)}</span>
        <span className="text-xs text-muted-foreground">{PAYMENT_MODE_LABELS[g.payment_mode] ?? g.payment_mode}</span>
        {g.status !== 'received' && <StatusBadge status={g.status} />}
      </span>
      <span className={cn('font-semibold tabular', ['rejected', 'reversed'].includes(g.status) && 'text-muted-foreground line-through decoration-1')}>{formatINR(g.amount_paise)}</span>
    </>
  )
}
