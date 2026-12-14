import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field, Progress } from '@/components/ui/misc'
import { authService } from '@/services/authService'
import { AuthShell } from './AuthShell'

const schema = z
  .object({
    password: z
      .string()
      .min(8, 'Use at least 8 characters')
      .regex(/[A-Za-z]/, 'Include at least one letter')
      .regex(/\d/, 'Include at least one number'),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'Passwords do not match' })
type Values = z.infer<typeof schema>

function strength(pw: string) {
  let s = 0
  if (pw.length >= 8) s += 25
  if (pw.length >= 12) s += 25
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s += 25
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) s += 25
  return s
}

/** Reached from the reset / invitation email (Supabase puts the session in the URL). */
export default function ResetPassword() {
  const navigate = useNavigate()
  const { register, handleSubmit, formState, watch } = useForm<Values>({ resolver: zodResolver(schema) })
  const score = strength(watch('password') ?? '')

  const onSubmit = handleSubmit(async ({ password }) => {
    try {
      await authService.updatePassword(password)
      toast.success('Password updated. You are signed in.')
      navigate('/', { replace: true })
    } catch (e) {
      toast.error((e as Error).message)
    }
  })

  return (
    <AuthShell title="Set a new password" subtitle="Choose a strong password you don't use elsewhere">
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <Field label="New password" htmlFor="password" error={formState.errors.password?.message}>
          <Input id="password" type="password" autoComplete="new-password" aria-invalid={!!formState.errors.password} {...register('password')} />
          <Progress
            value={score}
            className="mt-2 h-1.5"
            barClassName={score < 50 ? 'bg-destructive' : score < 75 ? 'bg-warning' : 'bg-success'}
          />
        </Field>
        <Field label="Confirm password" htmlFor="confirm" error={formState.errors.confirm?.message}>
          <Input id="confirm" type="password" autoComplete="new-password" aria-invalid={!!formState.errors.confirm} {...register('confirm')} />
        </Field>
        <Button type="submit" size="lg" className="w-full" loading={formState.isSubmitting}>
          Update password
        </Button>
      </form>
    </AuthShell>
  )
}
