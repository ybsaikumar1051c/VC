import { useEffect, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { motion } from 'framer-motion'
import { Pencil, Plus, Tags } from 'lucide-react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { EmptyState, ErrorState } from '@/components/common/EmptyState'
import { CardsSkeleton } from '@/components/common/Loader'
import { AnimatedAmount, Page, riseIn, stagger } from '@/components/common/Motion'
import { PageHeader } from '@/components/common/PageHeader'
import { AmountInput } from '@/components/forms/AmountInput'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Field, Progress } from '@/components/ui/misc'
import { notifyDataChanged, useFetch } from '@/hooks/useFetch'
import { usePermissions } from '@/hooks/usePermissions'
import { cn } from '@/lib/utils'
import { errorMessage } from '@/services/api'
import { expenseService } from '@/services/expenseService'
import type { ExpenseCategory } from '@/types/expense'
import { percent } from '@/utils/calculations'
import { formatINR } from '@/utils/currency'

const COLORS = ['#f97316', '#eab308', '#16a34a', '#2563eb', '#9333ea', '#db2777', '#0891b2', '#64748b', '#dc2626', '#0d9488']

export default function Categories() {
  const { can } = usePermissions()
  const canManage = can('settings.manage') || can('expenses.approve')
  const { data, loading, error, reload } = useFetch(() => expenseService.categories(), [])
  const [editing, setEditing] = useState<ExpenseCategory | 'new' | null>(null)

  return (
    <Page>
      <PageHeader
        backTo="/expenses"
        title="Expense categories & budgets"
        description="Set a budget per category to see how spending is tracking."
        actions={canManage && <Button onClick={() => setEditing('new')}><Plus /> New category</Button>}
      />
      {error && !data ? (
        <ErrorState message={error} onRetry={reload} />
      ) : loading && !data ? (
        <CardsSkeleton />
      ) : !data?.length ? (
        <EmptyState icon={Tags} title="No categories" />
      ) : (
        <motion.div variants={stagger} initial="hidden" animate="show" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {data.map((c) => {
            const used = (c.paid_paise ?? 0) + (c.committed_paise ?? 0)
            const over = !!c.budget_paise && used > c.budget_paise
            return (
              <motion.div key={c.id} variants={riseIn} whileHover={{ y: -3 }} className="group relative overflow-hidden rounded-2xl border bg-card p-5 shadow-soft">
                <div className="absolute inset-x-0 top-0 h-1" style={{ background: c.color }} />
                <div className="flex items-start justify-between gap-3">
                  <Link to={`/expenses?category=${c.id}`} className="font-semibold hover:underline">
                    {c.name}
                  </Link>
                  {canManage && (
                    <button onClick={() => setEditing(c)} className="rounded-lg p-1.5 text-muted-foreground opacity-0 transition group-hover:opacity-100 hover:bg-muted" aria-label={`Edit ${c.name}`}>
                      <Pencil className="h-4 w-4" />
                    </button>
                  )}
                </div>
                <p className="mt-3 text-2xl font-bold">
                  <AnimatedAmount paise={c.paid_paise ?? 0} />
                </p>
                <p className="text-xs text-muted-foreground">
                  paid · {formatINR(c.committed_paise ?? 0)} awaiting · {c.expense_count ?? 0} bills
                </p>
                <div className="mt-4 space-y-1.5">
                  {c.budget_paise ? (
                    <>
                      <Progress value={percent(used, c.budget_paise)} color={over ? 'hsl(var(--destructive))' : c.color} />
                      <p className={cn('text-xs', over ? 'font-semibold text-destructive' : 'text-muted-foreground')}>
                        {over ? `Over budget by ${formatINR(used - c.budget_paise)}` : `${percent(used, c.budget_paise)}% of ${formatINR(c.budget_paise)} budget`}
                      </p>
                    </>
                  ) : (
                    <p className="text-xs text-muted-foreground">No budget set</p>
                  )}
                </div>
              </motion.div>
            )
          })}
        </motion.div>
      )}
      <CategoryDialog category={editing} onClose={() => setEditing(null)} />
    </Page>
  )
}

const schema = z.object({ name: z.string().trim().min(2, 'Name is required').max(60), color: z.string(), budget_paise: z.number().int().min(0).nullable() })
type Values = z.infer<typeof schema>

function CategoryDialog({ category, onClose }: { category: ExpenseCategory | 'new' | null; onClose: () => void }) {
  const isNew = category === 'new'
  const { register, control, handleSubmit, reset, formState } = useForm<Values>({ resolver: zodResolver(schema) })
  useEffect(() => {
    if (category) reset(isNew ? { name: '', color: COLORS[0], budget_paise: null } : { name: category.name, color: category.color, budget_paise: category.budget_paise })
  }, [category, isNew, reset])

  const onSubmit = handleSubmit(async (v) => {
    try {
      if (isNew) await expenseService.createCategory(v)
      else await expenseService.updateCategory((category as ExpenseCategory).id, v)
      toast.success('Category saved')
      notifyDataChanged()
      onClose()
    } catch (e) {
      toast.error(errorMessage(e))
    }
  })

  return (
    <Dialog
      open={!!category}
      onOpenChange={(o) => !o && onClose()}
      title={isNew ? 'New category' : 'Edit category'}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={onSubmit} loading={formState.isSubmitting}>
            Save
          </Button>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <Field label="Name" required error={formState.errors.name?.message}>
          <Input {...register('name')} />
        </Field>
        <Field label="Colour">
          <Controller
            control={control}
            name="color"
            render={({ field }) => (
              <div className="flex flex-wrap gap-2">
                {COLORS.map((c) => (
                  <motion.button
                    key={c}
                    type="button"
                    whileTap={{ scale: 0.85 }}
                    onClick={() => field.onChange(c)}
                    className={cn('h-8 w-8 rounded-full ring-offset-2 ring-offset-card transition', field.value === c && 'ring-2')}
                    style={{ background: c, '--tw-ring-color': c } as Record<string, string>}
                    aria-label={c}
                  />
                ))}
              </div>
            )}
          />
        </Field>
        <Field label="Budget" hint="Optional">
          <Controller control={control} name="budget_paise" render={({ field }) => <AmountInput value={field.value} onChange={field.onChange} showWords={false} />} />
        </Field>
      </form>
    </Dialog>
  )
}
