import { useEffect, useRef, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { AnimatePresence, motion } from 'framer-motion'
import { Banknote, Building2, CheckCircle2, Clock, FileCheck2, History, Plus, Smartphone, UserRound } from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { celebrate } from '@/components/common/Celebration'
import { Page } from '@/components/common/Motion'
import { PageHeader } from '@/components/common/PageHeader'
import { AmountInput } from '@/components/forms/AmountInput'
import { DateInput } from '@/components/forms/DateInput'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input, Textarea } from '@/components/ui/input'
import { Field } from '@/components/ui/misc'
import { useAuth } from '@/hooks/useAuth'
import { notifyDataChanged } from '@/hooks/useFetch'
import { downloadReceipt } from '@/lib/pdf'
import { cn } from '@/lib/utils'
import { errorMessage } from '@/services/api'
import { collectionService } from '@/services/collectionService'
import { donorService } from '@/services/donorService'
import type { Collection, Donor } from '@/types/collection'
import type { PaymentMode } from '@/types/user'
import { newIdempotencyKey } from '@/utils/calculations'
import { formatINR } from '@/utils/currency'
import { todayISO } from '@/utils/date'
import { DonorPicker } from './DonorPicker'

export const PAYMENT_MODES: { value: PaymentMode; label: string; icon: typeof Banknote }[] = [
  { value: 'cash', label: 'Cash', icon: Banknote },
  { value: 'upi', label: 'UPI', icon: Smartphone },
  { value: 'bank_transfer', label: 'Bank', icon: Building2 },
  { value: 'cheque', label: 'Cheque', icon: FileCheck2 },
]

const schema = z
  .object({
    donor: z.custom<Donor | null>().nullable(),
    newDonor: z
      .object({
        full_name: z.string().trim().max(120),
        phone: z.string().trim().regex(/^([0-9+ -]{6,20})?$/, 'Enter a valid phone number').optional(),
        area: z.string().trim().max(80).optional(),
      })
      .nullable(),
    amount_paise: z.number({ invalid_type_error: 'Enter the amount' }).int().positive('Amount must be more than zero').max(100_000_000_000, 'Amount is too large'),
    payment_mode: z.enum(['cash', 'upi', 'bank_transfer', 'cheque']),
    payment_reference: z.string().trim().max(80).optional(),
    collected_on: z.string().refine((d) => d <= todayISO(), 'Date cannot be in the future'),
    notes: z.string().trim().max(500).optional(),
    verify_now: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (!v.donor && !v.newDonor) ctx.addIssue({ code: 'custom', path: ['donor'], message: 'Choose a donor or add a new one' })
    if (v.newDonor && !v.newDonor.full_name) ctx.addIssue({ code: 'custom', path: ['newDonor', 'full_name'], message: 'Donor name is required' })
    if (['upi', 'cheque'].includes(v.payment_mode) && !v.payment_reference)
      ctx.addIssue({ code: 'custom', path: ['payment_reference'], message: v.payment_mode === 'upi' ? 'Enter the UPI transaction ID' : 'Enter the cheque number' })
  })
type Values = z.infer<typeof schema>

const STATUSES = [
  { value: true, label: 'Collected', icon: CheckCircle2 },
  { value: false, label: 'Pending', icon: Clock },
] as const

const DEFAULTS: Values = {
  donor: null,
  newDonor: null,
  amount_paise: undefined as unknown as number,
  payment_mode: 'cash',
  payment_reference: '',
  collected_on: todayISO(),
  notes: '',
  verify_now: false,
}

export default function AddCollection() {
  const { can, festival } = useAuth()
  const navigate = useNavigate()
  // One idempotency key per form fill: retries and double-taps can't create duplicates.
  const [idemKey, setIdemKey] = useState(newIdempotencyKey)
  const [saved, setSaved] = useState<Collection | null>(null)
  const [savedCount, setSavedCount] = useState(0)
  const submitMode = useRef<'done' | 'another'>('done')
  const canVerify = can('collections.verify')

  const { control, register, handleSubmit, watch, setValue, reset, formState } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { ...DEFAULTS, verify_now: canVerify },
  })
  const mode = watch('payment_mode')
  const newDonor = watch('newDonor')
  const pickedDonor = watch('donor')
  const amount = watch('amount_paise')
  const lastYear = pickedDonor?.previous_total_paise ?? null
  const errors = formState.errors

  // Opened from a donor profile or a sponsor: /collections/new?donor=<id>&amount=<paise>
  const [search] = useSearchParams()
  useEffect(() => {
    const donorId = search.get('donor')
    const preset = Number(search.get('amount'))
    if (Number.isInteger(preset) && preset > 0) setValue('amount_paise', preset)
    if (!donorId) return
    let cancelled = false
    donorService
      .get(donorId)
      .then((d) => !cancelled && setValue('donor', d, { shouldValidate: true }))
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [search, setValue])

  const onSubmit = handleSubmit(async (v) => {
    try {
      const result = await collectionService.create(
        {
          donor_id: v.donor?.id ?? null,
          new_donor: v.donor ? null : { full_name: v.newDonor!.full_name, phone: v.newDonor!.phone || null, area: v.newDonor!.area || null },
          amount_paise: v.amount_paise,
          payment_mode: v.payment_mode,
          payment_reference: v.payment_reference || null,
          collected_on: v.collected_on,
          notes: v.notes || null,
          verify_now: v.verify_now && canVerify,
        },
        idemKey,
      )
      notifyDataChanged()
      if (submitMode.current === 'another') {
        // Ready for the next donor: keep mode, date and status; clear the rest.
        toast.success(`${formatINR(result.amount_paise)} from ${result.donor?.full_name ?? 'donor'} saved`, {
          description: result.status === 'received' ? `Collected · receipt ${result.receipt?.receipt_no ?? ''}` : 'Pending verification by the treasurer',
        })
        setSavedCount((n) => n + 1)
        reset({ ...DEFAULTS, payment_mode: v.payment_mode, collected_on: v.collected_on, verify_now: v.verify_now })
        setIdemKey(newIdempotencyKey())
        window.scrollTo({ top: 0, behavior: 'smooth' })
        return
      }
      setSaved(result)
      if (result.status === 'received') celebrate()
    } catch (e) {
      toast.error(errorMessage(e))
    }
  })

  function another() {
    reset({ ...DEFAULTS, verify_now: canVerify })
    setIdemKey(newIdempotencyKey())
    setSaved(null)
  }

  return (
    <Page>
      <PageHeader backTo="/collections" title="Record Chandha" description="Enter the donation exactly as collected. The treasurer confirms it before it reaches the ledger." />

      <AnimatePresence mode="wait">
        {saved ? (
          <motion.div key="done" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}>
            <Card className="mx-auto max-w-lg overflow-hidden text-center">
              <div className="hero-card px-6 py-10 text-white">
                <motion.div
                  initial={{ scale: 0, rotate: -45 }}
                  animate={{ scale: 1, rotate: 0 }}
                  transition={{ type: 'spring', stiffness: 260, damping: 14, delay: 0.1 }}
                  className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-white/20 ring-4 ring-white/30"
                >
                  <CheckCircle2 className="h-9 w-9" />
                </motion.div>
                <motion.p initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 }} className="text-4xl font-bold tabular">
                  {formatINR(saved.amount_paise)}
                </motion.p>
                <p className="mt-1 text-white/85">from {saved.donor?.full_name}</p>
              </div>
              <CardContent className="space-y-4 pt-6">
                <p className="text-sm text-muted-foreground">
                  {saved.status === 'received' ? (
                    <>Verified and posted to the ledger. Receipt <span className="font-semibold text-foreground">{saved.receipt?.receipt_no}</span> issued.</>
                  ) : (
                    <>Saved as <span className="font-semibold text-amber-600">pending</span>. It will reach the ledger once the treasurer verifies it.</>
                  )}
                </p>
                <p className="text-xs text-muted-foreground">Reference {saved.reference}</p>
                <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
                  {saved.receipt && festival && (
                    <Button variant="outline" onClick={() => downloadReceipt({ ...saved.receipt!, reference: saved.reference }, festival)}>
                      Download receipt
                    </Button>
                  )}
                  <Button variant="outline" onClick={() => navigate(`/collections/${saved.id}`)}>
                    View details
                  </Button>
                  <Button onClick={another}>
                    <Plus /> Record another
                  </Button>
                </div>
              </CardContent>
            </Card>
          </motion.div>
        ) : (
          <motion.form key="form" exit={{ opacity: 0, y: -10 }} onSubmit={onSubmit} noValidate className="grid gap-5 lg:grid-cols-[1fr_340px]">
            <div className="space-y-5">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <UserRound className="h-4 w-4 text-primary" /> Donor
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  {!newDonor ? (
                    <Controller
                      control={control}
                      name="donor"
                      render={({ field }) => (
                        <DonorPicker
                          value={field.value}
                          onSelect={field.onChange}
                          invalid={!!errors.donor}
                          onCreateNew={(name) => setValue('newDonor', { full_name: name, phone: '', area: '' }, { shouldValidate: false })}
                        />
                      )}
                    />
                  ) : (
                    <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="grid gap-4 sm:grid-cols-2">
                      <Field label="Donor name" required error={errors.newDonor?.full_name?.message} className="sm:col-span-2">
                        <Input autoFocus {...register('newDonor.full_name')} aria-invalid={!!errors.newDonor?.full_name} />
                      </Field>
                      <Field label="Phone" error={errors.newDonor?.phone?.message}>
                        <Input inputMode="tel" placeholder="98480 12345" {...register('newDonor.phone')} />
                      </Field>
                      <Field label="Area / street">
                        <Input placeholder="e.g. Temple Road" {...register('newDonor.area')} />
                      </Field>
                      <button type="button" onClick={() => setValue('newDonor', null)} className="text-left text-sm font-medium text-primary hover:underline sm:col-span-2">
                        ← Search existing donors instead
                      </button>
                    </motion.div>
                  )}
                  {errors.donor && <p className="text-xs font-medium text-destructive">{errors.donor.message as string}</p>}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Amount & payment</CardTitle>
                </CardHeader>
                <CardContent className="space-y-5">
                  <Field label="Amount" required error={errors.amount_paise?.message}>
                    <Controller
                      control={control}
                      name="amount_paise"
                      render={({ field }) => (
                        <AmountInput value={field.value} onChange={(v) => field.onChange(v ?? undefined)} invalid={!!errors.amount_paise} quickAmounts={[501, 1001, 1116, 2116, 5001, 10001]} size="lg" />
                      )}
                    />
                  </Field>
                  {!newDonor && lastYear != null && lastYear > 0 && (
                    <motion.button
                      type="button"
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      onClick={() => setValue('amount_paise', lastYear, { shouldValidate: true, shouldDirty: true })}
                      disabled={amount === lastYear}
                      className="-mt-2 inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/5 px-3 py-1.5 text-sm font-medium text-primary transition hover:bg-primary/10 disabled:cursor-default disabled:opacity-60"
                    >
                      <History className="h-4 w-4" aria-hidden />
                      {amount === lastYear ? 'Same as last year' : `Use last year's amount · ${formatINR(lastYear)}`}
                    </motion.button>
                  )}

                  <Field label="Payment mode" required>
                    <Controller
                      control={control}
                      name="payment_mode"
                      render={({ field }) => (
                        <div className="grid grid-cols-4 gap-2" role="radiogroup">
                          {PAYMENT_MODES.map((m) => {
                            const active = field.value === m.value
                            return (
                              <motion.button
                                key={m.value}
                                type="button"
                                role="radio"
                                aria-checked={active}
                                whileTap={{ scale: 0.95 }}
                                onClick={() => field.onChange(m.value)}
                                className={cn(
                                  'relative flex flex-col items-center gap-1.5 rounded-xl border p-3 text-xs font-semibold transition-colors',
                                  active ? 'border-primary text-primary' : 'hover:bg-accent/50',
                                )}
                              >
                                {active && <motion.span layoutId="pay-mode" className="absolute inset-0 rounded-xl bg-primary/8 ring-2 ring-primary" />}
                                <m.icon className="relative h-5 w-5" />
                                <span className="relative">{m.label}</span>
                              </motion.button>
                            )
                          })}
                        </div>
                      )}
                    />
                  </Field>

                  <AnimatePresence>
                    {mode !== 'cash' && (
                      <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                        <Field
                          label={mode === 'upi' ? 'UPI transaction ID' : mode === 'cheque' ? 'Cheque number' : 'Bank reference'}
                          required={mode !== 'bank_transfer'}
                          error={errors.payment_reference?.message}
                        >
                          <Input {...register('payment_reference')} aria-invalid={!!errors.payment_reference} placeholder={mode === 'upi' ? 'e.g. 4231 8890 1234' : ''} />
                        </Field>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Collected on" required error={errors.collected_on?.message}>
                      <DateInput max={todayISO()} {...register('collected_on')} invalid={!!errors.collected_on} />
                    </Field>
                  </div>
                  <Field label="Notes">
                    <Textarea placeholder="Optional — e.g. pledged ₹5,000, paid half" {...register('notes')} />
                  </Field>
                </CardContent>
              </Card>
            </div>

            <div className="space-y-4 lg:sticky lg:top-24 lg:self-start">
              <Card>
                <CardContent className="space-y-4 pt-5">
                  <Field label="Status" required>
                    <Controller
                      control={control}
                      name="verify_now"
                      render={({ field }) => (
                        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Status">
                          {STATUSES.map((st) => {
                            const active = field.value === st.value
                            const disabled = st.value && !canVerify
                            return (
                              <motion.button
                                key={st.label}
                                type="button"
                                role="radio"
                                aria-checked={active}
                                disabled={disabled}
                                whileTap={disabled ? undefined : { scale: 0.96 }}
                                onClick={() => field.onChange(st.value)}
                                className={cn(
                                  'relative flex flex-col items-center gap-1 rounded-xl border p-3 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                                  active ? (st.value ? 'border-success text-success' : 'border-amber-500 text-amber-600 dark:text-amber-400') : 'hover:bg-accent/50',
                                )}
                              >
                                {active && <motion.span layoutId="collection-status" className={cn('absolute inset-0 rounded-xl ring-2', st.value ? 'bg-success/8 ring-success' : 'bg-amber-500/8 ring-amber-500')} />}
                                <st.icon className="relative h-5 w-5" />
                                <span className="relative">{st.label}</span>
                              </motion.button>
                            )
                          })}
                        </div>
                      )}
                    />
                    <p className="mt-1.5 text-xs text-muted-foreground">
                      {!canVerify
                        ? 'Saved as pending. The treasurer marks it collected after checking the money.'
                        : watch('verify_now')
                          ? 'Money is in hand: posts to the ledger and issues a receipt now.'
                          : 'Not checked yet: the treasurer verifies it later from Chandha → Pending.'}
                    </p>
                  </Field>
                  <Button type="submit" size="lg" className="w-full" loading={formState.isSubmitting && submitMode.current === 'done'} disabled={formState.isSubmitting} onClick={() => (submitMode.current = 'done')}>
                    Save collection
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    className="w-full"
                    loading={formState.isSubmitting && submitMode.current === 'another'}
                    disabled={formState.isSubmitting}
                    onClick={() => {
                      submitMode.current = 'another'
                      void onSubmit()
                    }}
                  >
                    <Plus /> Save & add another
                  </Button>
                  {savedCount > 0 && (
                    <motion.p key={savedCount} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="text-center text-xs font-medium text-success">
                      {savedCount} saved in this session
                    </motion.p>
                  )}
                  <Button asChild variant="ghost" className="w-full">
                    <Link to="/collections">Cancel</Link>
                  </Button>
                </CardContent>
              </Card>
              <p className="px-1 text-xs text-muted-foreground">
                Tip: double-tapping Save is safe. Each form has a unique reference, so the same collection is never recorded twice.
              </p>
            </div>
          </motion.form>
        )}
      </AnimatePresence>
    </Page>
  )
}
