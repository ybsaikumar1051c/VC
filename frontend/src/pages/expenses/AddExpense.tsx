import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { AnimatePresence, motion } from 'framer-motion'
import { FileText, X } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Page } from '@/components/common/Motion'
import { PageHeader } from '@/components/common/PageHeader'
import { AmountInput } from '@/components/forms/AmountInput'
import { DatePicker } from '@/components/forms/DatePicker'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input, Textarea } from '@/components/ui/input'
import { Field, Progress } from '@/components/ui/misc'
import { notifyDataChanged, useFetch } from '@/hooks/useFetch'
import { cn } from '@/lib/utils'
import { errorMessage } from '@/services/api'
import { expenseService } from '@/services/expenseService'
import { ACCEPTED_TYPES, MAX_UPLOAD_BYTES, uploadService } from '@/services/uploadService'
import { newIdempotencyKey, percent } from '@/utils/calculations'
import { formatINR } from '@/utils/currency'
import { todayISO } from '@/utils/date'

const schema = z.object({
  category_id: z.string().min(1, 'Choose a category'),
  title: z.string().trim().min(2, 'What was this for?').max(160),
  vendor: z.string().trim().max(120),
  amount_paise: z.number({ invalid_type_error: 'Enter the amount' }).int().positive('Amount must be more than zero').max(100_000_000_000),
  expense_date: z.string().refine((d) => d <= todayISO(), 'Date cannot be in the future'),
  description: z.string().trim().max(1000),
})
type Values = z.infer<typeof schema>

export default function AddExpense() {
  const navigate = useNavigate()
  const [key] = useState(newIdempotencyKey)
  const [files, setFiles] = useState<File[]>([])
  const [uploading, setUploading] = useState<string | null>(null)
  const { data: categories } = useFetch(() => expenseService.categories(), [])
  const { register, control, handleSubmit, watch, formState } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { category_id: '', title: '', vendor: '', amount_paise: undefined as unknown as number, expense_date: todayISO(), description: '' },
  })
  const selected = categories?.find((c) => c.id === watch('category_id'))
  const amount = watch('amount_paise') ?? 0
  const errors = formState.errors

  const onSubmit = handleSubmit(async (v) => {
    try {
      const expense = await expenseService.create(
        { category_id: v.category_id, title: v.title, vendor: v.vendor || null, amount_paise: v.amount_paise, expense_date: v.expense_date, description: v.description || null },
        key,
      )
      for (const f of files) {
        setUploading(f.name)
        try {
          await uploadService.upload(f, 'expense', expense.id)
        } catch (e) {
          toast.error(`${f.name}: ${errorMessage(e)}`)
        }
      }
      setUploading(null)
      toast.success('Expense submitted for approval')
      notifyDataChanged()
      navigate(`/expenses/${expense.id}`, { replace: true })
    } catch (e) {
      toast.error(errorMessage(e))
    }
  })

  function addFiles(list: FileList | null) {
    if (!list) return
    const ok = Array.from(list).filter((f) => {
      if (!ACCEPTED_TYPES.includes(f.type)) return toast.error(`${f.name}: unsupported file type`), false
      if (f.size > MAX_UPLOAD_BYTES) return toast.error(`${f.name} is over 10 MB`), false
      return true
    })
    setFiles((prev) => [...prev, ...ok])
  }

  return (
    <Page>
      <PageHeader backTo="/expenses" title="Add expense" description="Attach the bill. An approver reviews it, then the treasurer records payment." />
      <form onSubmit={onSubmit} noValidate className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle>What was it for?</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <Field label="Category" required error={errors.category_id?.message}>
                <Controller
                  control={control}
                  name="category_id"
                  render={({ field }) => (
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {categories?.map((c) => (
                        <motion.button
                          key={c.id}
                          type="button"
                          whileTap={{ scale: 0.96 }}
                          onClick={() => field.onChange(c.id)}
                          className={cn(
                            'flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition',
                            field.value === c.id ? 'border-transparent ring-2' : 'hover:bg-accent/50',
                          )}
                          style={field.value === c.id ? ({ background: `${c.color}1a`, '--tw-ring-color': c.color } as Record<string, string>) : undefined}
                        >
                          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: c.color }} />
                          <span className="leading-tight">{c.name}</span>
                        </motion.button>
                      )) ?? <p className="text-sm text-muted-foreground">Loading categories…</p>}
                    </div>
                  )}
                />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Title" required error={errors.title?.message}>
                  <Input placeholder="e.g. Flowers for day 3 pooja" {...register('title')} aria-invalid={!!errors.title} />
                </Field>
                <Field label="Vendor / shop">
                  <Input placeholder="e.g. Gandhi Market" {...register('vendor')} />
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Amount" required error={errors.amount_paise?.message}>
                  <Controller
                    control={control}
                    name="amount_paise"
                    render={({ field }) => <AmountInput value={field.value} onChange={(v) => field.onChange(v ?? undefined)} invalid={!!errors.amount_paise} />}
                  />
                </Field>
                <Field label="Bill date" required error={errors.expense_date?.message}>
                  <Controller control={control} name="expense_date" render={({ field }) => <DatePicker max={todayISO()} value={field.value} onChange={field.onChange} onBlur={field.onBlur} />} />
                </Field>
              </div>
              <Field label="Details">
                <Textarea placeholder="Quantity, purpose, who approved verbally…" {...register('description')} />
              </Field>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Bills & photos</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <label className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed px-6 py-7 text-center transition hover:border-primary/50 hover:bg-accent/40">
                <FileText className="h-6 w-6 text-primary" />
                <span className="text-sm font-medium">Add bill photos or PDF</span>
                <span className="text-xs text-muted-foreground">Uploaded to Google Drive when you submit</span>
                <input type="file" multiple hidden accept={ACCEPTED_TYPES.join(',')} onChange={(e) => addFiles(e.target.files)} />
              </label>
              <AnimatePresence initial={false}>
                {files.map((f, i) => (
                  <motion.div
                    key={f.name + i}
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className="flex items-center gap-3 overflow-hidden rounded-xl border bg-card px-3 py-2 text-sm"
                  >
                    <FileText className="h-4 w-4 text-muted-foreground" />
                    <span className="min-w-0 flex-1 truncate">{f.name}</span>
                    {uploading === f.name ? (
                      <span className="text-xs text-primary">Uploading…</span>
                    ) : (
                      <button type="button" onClick={() => setFiles((p) => p.filter((_, j) => j !== i))} className="rounded-full p-1 hover:bg-muted" aria-label="Remove">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </motion.div>
                ))}
              </AnimatePresence>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <AnimatePresence>
            {selected && (
              <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                <Card>
                  <CardContent className="space-y-3 pt-5">
                    <p className="text-sm font-semibold">{selected.name} budget</p>
                    {selected.budget_paise ? (
                      <>
                        <Progress
                          value={percent((selected.paid_paise ?? 0) + (selected.committed_paise ?? 0) + amount, selected.budget_paise)}
                          color={(selected.paid_paise ?? 0) + (selected.committed_paise ?? 0) + amount > selected.budget_paise ? 'hsl(var(--destructive))' : selected.color}
                        />
                        <p className="text-xs text-muted-foreground">
                          {formatINR((selected.paid_paise ?? 0) + (selected.committed_paise ?? 0) + amount)} of {formatINR(selected.budget_paise)} after this expense
                        </p>
                      </>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        Spent so far: {formatINR(selected.paid_paise ?? 0)} · No budget set
                      </p>
                    )}
                  </CardContent>
                </Card>
              </motion.div>
            )}
          </AnimatePresence>
          <Card>
            <CardContent className="space-y-2 pt-5">
              <Button type="submit" size="lg" className="w-full" loading={formState.isSubmitting}>
                Submit for approval
              </Button>
              <Button asChild variant="ghost" className="w-full">
                <Link to="/expenses">Cancel</Link>
              </Button>
            </CardContent>
          </Card>
        </div>
      </form>
    </Page>
  )
}
