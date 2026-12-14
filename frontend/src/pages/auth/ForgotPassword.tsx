import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowLeft, MailCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/misc'
import { authService } from '@/services/authService'
import { AuthShell } from './AuthShell'

const schema = z.object({ email: z.string().trim().email('Enter a valid email address') })

export default function ForgotPassword() {
  const [sentTo, setSentTo] = useState<string | null>(null)
  const { register, handleSubmit, formState } = useForm<{ email: string }>({ resolver: zodResolver(schema) })

  const onSubmit = handleSubmit(async ({ email }) => {
    try {
      await authService.sendPasswordReset(email)
      setSentTo(email)
    } catch (e) {
      toast.error((e as Error).message)
    }
  })

  return (
    <AuthShell title="Reset your password" subtitle="We'll email you a secure link to set a new password">
      <AnimatePresence mode="wait">
        {sentTo ? (
          <motion.div key="sent" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="space-y-4 text-center">
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ type: 'spring', stiffness: 300, damping: 14 }}
              className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-success/15 text-success"
            >
              <MailCheck className="h-7 w-7" />
            </motion.div>
            <p className="text-sm text-muted-foreground">
              If an account exists for <span className="font-semibold text-foreground">{sentTo}</span>, a reset link is on its way.
            </p>
            <Button asChild variant="outline" className="w-full">
              <Link to="/login">Back to sign in</Link>
            </Button>
          </motion.div>
        ) : (
          <motion.form key="form" exit={{ opacity: 0 }} onSubmit={onSubmit} className="space-y-4" noValidate>
            <Field label="Email" htmlFor="email" error={formState.errors.email?.message}>
              <Input id="email" type="email" autoComplete="email" placeholder="you@example.com" aria-invalid={!!formState.errors.email} {...register('email')} />
            </Field>
            <Button type="submit" size="lg" className="w-full" loading={formState.isSubmitting}>
              Send reset link
            </Button>
            <Link to="/login" className="flex items-center justify-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground">
              <ArrowLeft className="h-4 w-4" /> Back to sign in
            </Link>
          </motion.form>
        )}
      </AnimatePresence>
    </AuthShell>
  )
}
