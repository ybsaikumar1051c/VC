import { useEffect, useMemo, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { AnimatePresence, motion } from 'framer-motion'
import { HandCoins, KeyRound, MailPlus, MoreVertical, Send, ShieldCheck, UserCheck, UserPlus, UserX, Users } from 'lucide-react'
import { Link, NavLink } from 'react-router-dom'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { EmptyState, ErrorState } from '@/components/common/EmptyState'
import { TableSkeleton } from '@/components/common/Loader'
import { Page, listItem, stagger } from '@/components/common/Motion'
import { PageHeader } from '@/components/common/PageHeader'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog } from '@/components/ui/dialog'
import { Dropdown, DropdownContent, DropdownItem, DropdownLabel, DropdownSeparator, DropdownTrigger } from '@/components/ui/dropdown'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Avatar, Field } from '@/components/ui/misc'
import { useAuth } from '@/hooks/useAuth'
import { notifyDataChanged, useFetch } from '@/hooks/useFetch'
import { cn } from '@/lib/utils'
import { errorMessage } from '@/services/api'
import { donorService } from '@/services/donorService'
import { memberService } from '@/services/memberService'
import { DonorPicker } from '@/pages/collections/DonorPicker'
import type { Donor } from '@/types/collection'
import type { FestivalMember, RoleCode } from '@/types/user'
import { formatDate } from '@/utils/date'
import { ROLE_STYLES } from '@/utils/permissions'

const ROLE_LABEL: Record<RoleCode, string> = { admin: 'Admin', treasurer: 'Treasurer', member: 'Member' }

export function CommitteeTabs() {
  const tabs = [
    { to: '/committee', label: 'Members', end: true },
    { to: '/committee/roles', label: 'Roles' },
    { to: '/committee/permissions', label: 'Permissions' },
  ]
  return (
    <nav className="flex w-fit gap-1 rounded-xl bg-muted p-1">
      {tabs.map((t) => (
        <NavLink key={t.to} to={t.to} end={t.end} className="relative rounded-lg px-3 py-1.5 text-sm font-medium">
          {({ isActive }) => (
            <>
              {isActive && <motion.span layoutId="committee-tab" className="absolute inset-0 rounded-lg bg-card shadow-sm" transition={{ type: 'spring', stiffness: 400, damping: 32 }} />}
              <span className={cn('relative', isActive ? 'text-foreground' : 'text-muted-foreground')}>{t.label}</span>
            </>
          )}
        </NavLink>
      ))}
    </nav>
  )
}

export default function Members() {
  const { me, can } = useAuth()
  const canManage = can('members.manage')
  const { data, loading, error, reload, setData } = useFetch(() => memberService.list(), [], { cacheKey: 'members' })
  const [inviting, setInviting] = useState(false)
  const [toggling, setToggling] = useState<FestivalMember | null>(null)
  const canAddDonor = can('donors.manage')
  const donors = useFetch(() => donorService.list({ page_size: 1000, sort: 'name' }), [])
  const donorByEmail = useMemo(() => donorIndex(donors.data?.items ?? []), [donors.data])
  const donorFor = (m: FestivalMember) => (m.user?.email ? donorByEmail.get(m.user.email.toLowerCase()) : undefined)

  async function sendLink(m: FestivalMember, kind: 'invite' | 'reset') {
    try {
      const r = kind === 'invite' ? await memberService.resendInvite(m.id) : await memberService.sendPasswordReset(m.id)
      toast.success(r.sent === 'invite' ? `Invite sent again to ${r.email}` : `Password reset link sent to ${r.email}`, {
        description: kind === 'invite' && r.sent === 'reset' ? 'They already have an account, so they got a set-password link instead.' : 'The link works once.',
      })
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  async function addAsDonor(m: FestivalMember) {
    try {
      await donorService.create({ full_name: m.user?.full_name || m.user?.email || 'Member', email: m.user?.email ?? null, phone: m.user?.phone ?? null })
      toast.success(`${m.user?.full_name ?? 'Member'} added to the donor list`)
      donors.reload()
      notifyDataChanged()
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  async function changeRole(m: FestivalMember, role: RoleCode) {
    try {
      const updated = await memberService.update(m.id, { role_code: role })
      setData((rows) => rows?.map((r) => (r.id === m.id ? updated : r)) ?? rows)
      toast.success(`${m.user?.full_name ?? 'Member'} is now ${ROLE_LABEL[role]}`)
      notifyDataChanged()
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  const active = data?.filter((m) => m.is_active) ?? []
  const inactive = data?.filter((m) => !m.is_active) ?? []

  return (
    <Page>
      <PageHeader
        title="Committee"
        description="The people who manage this festival's money, and what each of them can do."
        actions={canManage && <Button onClick={() => setInviting(true)}><MailPlus /> Invite member</Button>}
      />
      <CommitteeTabs />

      {error && !data ? (
        <ErrorState message={error} onRetry={reload} />
      ) : loading && !data ? (
        <TableSkeleton rows={4} />
      ) : !data?.length ? (
        <EmptyState icon={Users} title="No members yet" description="Invite the treasurer and volunteers to get started." />
      ) : (
        <div className="space-y-6">
          <MemberList title={`Active · ${active.length}`} rows={active} meId={me?.user.id} canManage={canManage} onRole={changeRole} onToggle={setToggling} donorFor={donorFor} onSendLink={sendLink} onAddDonor={canAddDonor ? addAsDonor : undefined} />
          {inactive.length > 0 && <MemberList title={`Deactivated · ${inactive.length}`} rows={inactive} meId={me?.user.id} canManage={canManage} onRole={changeRole} onToggle={setToggling} donorFor={donorFor} onSendLink={sendLink} onAddDonor={canAddDonor ? addAsDonor : undefined} muted />}
        </div>
      )}

      <InviteDialog open={inviting} onOpenChange={setInviting} onInvited={donors.reload} />
      <ConfirmDialog
        open={!!toggling}
        onOpenChange={(o) => !o && setToggling(null)}
        title={toggling?.is_active ? 'Deactivate member?' : 'Reactivate member?'}
        description={
          toggling?.is_active
            ? `${toggling?.user?.full_name} will lose access to this festival immediately. Their past entries stay in the ledger and audit log.`
            : `${toggling?.user?.full_name} will get access again with the ${toggling ? ROLE_LABEL[toggling.role_code] : ''} role.`
        }
        confirmLabel={toggling?.is_active ? 'Deactivate' : 'Reactivate'}
        variant={toggling?.is_active ? 'destructive' : 'default'}
        onConfirm={async () => {
          if (!toggling) return
          const updated = await memberService.update(toggling.id, { is_active: !toggling.is_active })
          setData((rows) => rows?.map((r) => (r.id === updated.id ? updated : r)) ?? rows)
          toast.success(updated.is_active ? 'Member reactivated' : 'Member deactivated')
          setToggling(null)
        }}
      />
    </Page>
  )
}

function MemberList({
  title,
  rows,
  meId,
  canManage,
  onRole,
  onToggle,
  donorFor,
  onAddDonor,
  onSendLink,
  muted,
}: {
  title: string
  rows: FestivalMember[]
  meId?: string
  canManage: boolean
  onRole: (m: FestivalMember, role: RoleCode) => void
  onToggle: (m: FestivalMember) => void
  donorFor: (m: FestivalMember) => Donor | undefined
  onAddDonor?: (m: FestivalMember) => void
  onSendLink: (m: FestivalMember, kind: 'invite' | 'reset') => void
  muted?: boolean
}) {
  return (
    <section className="space-y-2">
      <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{title}</h2>
      <Card className="divide-y overflow-hidden">
        <motion.ul variants={stagger} initial="hidden" animate="show">
          <AnimatePresence initial={false}>
            {rows.map((m) => {
              const isMe = m.user_id === meId
              const donor = donorFor(m)
              return (
                <motion.li key={m.id} variants={listItem} layout exit={{ opacity: 0, x: -20 }} className={cn('flex items-center gap-3 border-b p-4 last:border-0', muted && 'opacity-60')}>
                  <Avatar name={m.user?.full_name} className="h-10 w-10" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">
                      {m.user?.full_name ?? 'Unknown'} {isMe && <span className="text-xs font-normal text-muted-foreground">(you)</span>}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {m.user?.email ?? '—'} · joined {formatDate(m.created_at)}
                    </p>
                    <span className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span className={cn('inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold sm:hidden', ROLE_STYLES[m.role_code])}>{ROLE_LABEL[m.role_code]}</span>
                      {donor ? (
                        <Link to={`/donors/${donor.id}`} className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 hover:underline dark:text-emerald-400">
                          <HandCoins className="h-3 w-3" /> Donor
                        </Link>
                      ) : (
                        onAddDonor && (
                          <button type="button" onClick={() => onAddDonor(m)} className="inline-flex items-center gap-1 rounded-full border border-dashed px-2 py-0.5 text-[11px] font-medium text-muted-foreground hover:border-primary hover:text-primary">
                            <UserPlus className="h-3 w-3" /> Add as donor
                          </button>
                        )
                      )}
                    </span>
                  </div>
                  <motion.span key={m.role_code} initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className={cn('hidden rounded-full px-2.5 py-1 text-xs font-semibold sm:inline-block', ROLE_STYLES[m.role_code])}>
                    {ROLE_LABEL[m.role_code]}
                  </motion.span>
                  {canManage && !isMe && (
                    <Dropdown>
                      <DropdownTrigger asChild>
                        <Button variant="ghost" size="icon" aria-label={`Manage ${m.user?.full_name}`}>
                          <MoreVertical />
                        </Button>
                      </DropdownTrigger>
                      <DropdownContent>
                        <DropdownLabel>Change role</DropdownLabel>
                        {(Object.keys(ROLE_LABEL) as RoleCode[]).map((r) => (
                          <DropdownItem key={r} disabled={r === m.role_code} onSelect={() => onRole(m, r)}>
                            <ShieldCheck className="h-4 w-4" /> {ROLE_LABEL[r]}
                          </DropdownItem>
                        ))}
                        <DropdownSeparator />
                        <DropdownLabel>Email a link</DropdownLabel>
                        <DropdownItem onSelect={() => onSendLink(m, 'invite')}>
                          <Send className="h-4 w-4" /> Resend invite
                        </DropdownItem>
                        <DropdownItem onSelect={() => onSendLink(m, 'reset')}>
                          <KeyRound className="h-4 w-4" /> Send password reset link
                        </DropdownItem>
                        <DropdownSeparator />
                        <DropdownItem onSelect={() => onToggle(m)} className={m.is_active ? 'text-destructive' : undefined}>
                          {m.is_active ? <UserX className="h-4 w-4" /> : <UserCheck className="h-4 w-4" />}
                          {m.is_active ? 'Deactivate' : 'Reactivate'}
                        </DropdownItem>
                      </DropdownContent>
                    </Dropdown>
                  )}
                </motion.li>
              )
            })}
          </AnimatePresence>
        </motion.ul>
      </Card>
    </section>
  )
}

const inviteSchema = z.object({
  full_name: z.string().trim().min(2, 'Enter their name'),
  email: z.string().trim().email('Enter a valid email address'),
  role_code: z.enum(['admin', 'treasurer', 'member']),
})
type InviteForm = z.infer<typeof inviteSchema>

/** Donors keyed by lower-case email: a donor and a member with the same email are linked. */
export function donorIndex(donors: Donor[]) {
  const map = new Map<string, Donor>()
  for (const d of donors) if (d.email) map.set(d.email.trim().toLowerCase(), d)
  return map
}

export function InviteDialog({
  open,
  onOpenChange,
  donor: initialDonor = null,
  onInvited,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  /** Start from this donor (the donor profile's "Invite to committee"). */
  donor?: Donor | null
  onInvited?: () => void
}) {
  const form = useForm<InviteForm>({ resolver: zodResolver(inviteSchema), defaultValues: { full_name: '', email: '', role_code: 'member' } })
  const { errors, isSubmitting } = form.formState
  const [donor, setDonor] = useState<Donor | null>(null)

  const pick = (d: Donor | null) => {
    setDonor(d)
    if (!d) return
    form.setValue('full_name', d.full_name, { shouldValidate: true })
    if (d.email) form.setValue('email', d.email, { shouldValidate: true })
  }
  // Opening from a donor's page: start with that donor filled in.
  useEffect(() => {
    if (open && initialDonor) pick(initialDonor)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialDonor?.id])

  async function submit(values: InviteForm) {
    try {
      await memberService.invite(values)
      // Link the donor to the new member by saving the email on the donor.
      if (donor && !donor.email) await donorService.update(donor.id, { email: values.email }).catch(() => undefined)
      toast.success(`Invitation sent to ${values.email}`)
      notifyDataChanged()
      onInvited?.()
      form.reset()
      setDonor(null)
      onOpenChange(false)
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Invite a committee member"
      description="They get an email to set a password. If they already have an account, they're added straight away."
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="submit" form="invite-form" loading={isSubmitting}>
            <MailPlus /> Send invite
          </Button>
        </>
      }
    >
      <form id="invite-form" onSubmit={form.handleSubmit(submit)} className="space-y-4">
        <Field label="From the donor list" htmlFor="inv-donor" hint={donor ? (donor.email ? 'Linked by email to this donor' : 'Their email will be saved on this donor, linking the two') : 'Optional: pick a donor to fill in their details'}>
          <DonorPicker value={donor} onSelect={pick} onCreateNew={(name) => form.setValue('full_name', name, { shouldValidate: true })} />
        </Field>
        <Field label="Full name" htmlFor="inv-name" error={errors.full_name?.message} required>
          <Input id="inv-name" autoComplete="off" {...form.register('full_name')} />
        </Field>
        <Field label="Email" htmlFor="inv-email" error={errors.email?.message} required>
          <Input id="inv-email" type="email" autoComplete="off" {...form.register('email')} />
        </Field>
        <Field label="Role" htmlFor="inv-role" hint="Treasurers verify money and pay bills. Members record collections, bids and expenses.">
          <Controller
            control={form.control}
            name="role_code"
            render={({ field }) => (
              <Select
                id="inv-role"
                value={field.value}
                onValueChange={field.onChange}
                onBlur={field.onBlur}
                options={[
                  { value: 'member', label: 'Member', hint: 'Records Chandha, bids and expenses' },
                  { value: 'treasurer', label: 'Treasurer', hint: 'Approves and pays bills' },
                  { value: 'admin', label: 'Admin', hint: 'Full control, members and settings' },
                ]}
              />
            )}
          />
        </Field>
      </form>
    </Dialog>
  )
}
