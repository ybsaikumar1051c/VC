import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { motion } from 'framer-motion'
import { ArrowRight, Eye, EyeOff, Lock, Mail } from 'lucide-react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Avatar, Field } from '@/components/ui/misc'
import { useAuth } from '@/hooks/useAuth'
import { DEMO_MODE } from '@/lib/config'
import { demoUsers } from '@/mock/mockServer'
import { AuthShell } from './AuthShell'

const schema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(4, 'Password is too short'),
})
type FormValues = z.infer<typeof schema>

export default function Login() {
  const { status, signIn, signInDemo } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from ?? '/'
  const [showPassword, setShowPassword] = useState(false)
  const [demoBusy, setDemoBusy] = useState<string | null>(null)
  const { register, handleSubmit, formState } = useForm<FormValues>({ resolver: zodResolver(schema) })

  // Set by index.html when an email link (invite / reset) was expired or already used.
  const [linkError] = useState(() => {
    const code = sessionStorage.getItem('vf-link-error')
    sessionStorage.removeItem('vf-link-error')
    return code
  })

  if (status === 'signedIn') return <Navigate to={from} replace />

  const onSubmit = handleSubmit(async (values) => {
    try {
      await signIn(values.email, values.password)
      toast.success('Welcome back! 🙏')
      navigate(from, { replace: true })
    } catch (e) {
      toast.error((e as Error).message)
    }
  })

  return (
    <AuthShell title="Chanda Book" subtitle="Transparent festival accounts for your committee">
      {linkError && (
        <div role="alert" className="mb-4 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          <p className="font-semibold">{linkError === 'otp_expired' ? 'This email link has expired or was already used' : 'This email link did not work'}</p>
          <p className="mt-1 text-muted-foreground">Each link works only once. Ask your committee admin to resend the invite, or use “Forgot password?” below to get a new link.</p>
        </div>
      )}
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <Field label="Email" htmlFor="email" error={formState.errors.email?.message}>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input id="email" type="email" autoComplete="email" placeholder="you@example.com" className="pl-9" aria-invalid={!!formState.errors.email} {...register('email')} />
          </div>
        </Field>
        <Field label="Password" htmlFor="password" error={formState.errors.password?.message}>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="••••••••"
              className="pl-9 pr-10"
              aria-invalid={!!formState.errors.password}
              {...register('password')}
            />
            <button
              type="button"
              onClick={() => setShowPassword((s) => !s)}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted-foreground hover:text-foreground"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </Field>
        <div className="flex justify-end">
          <Link to="/forgot-password" className="text-sm font-medium text-primary hover:underline">
            Forgot password?
          </Link>
        </div>
        <Button type="submit" size="lg" className="group w-full" loading={formState.isSubmitting}>
          Sign in <ArrowRight className="transition-transform group-hover:translate-x-1" />
        </Button>
      </form>

      {DEMO_MODE && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.45 }} className="mt-7">
          <div className="relative mb-4 text-center text-xs font-medium text-muted-foreground">
            <span className="relative z-10 bg-card px-3">or explore the demo as</span>
            <span className="absolute inset-x-0 top-1/2 h-px bg-border" />
          </div>
          <div className="grid grid-cols-3 gap-2">
            {demoUsers()
              .slice(0, 3)
              .map((u, i) => (
                <motion.button
                  key={u.id}
                  type="button"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.55 + i * 0.08 }}
                  whileHover={{ y: -3 }}
                  whileTap={{ scale: 0.96 }}
                  disabled={!!demoBusy}
                  onClick={async () => {
                    setDemoBusy(u.id)
                    await signInDemo(u.id)
                    toast.success(`Signed in as ${u.full_name}`)
                    navigate(from, { replace: true })
                  }}
                  className="flex flex-col items-center gap-1.5 rounded-2xl border bg-card p-3 text-center transition-shadow hover:shadow-soft disabled:opacity-60"
                >
                  <Avatar name={u.full_name} />
                  <span className="text-xs font-semibold capitalize">{u.role_code}</span>
                </motion.button>
              ))}
          </div>
          <p className="mt-3 text-center text-[11px] text-muted-foreground">Demo data stays in this browser. Password for any demo email: “demo”.</p>
        </motion.div>
      )}
    </AuthShell>
  )
}
