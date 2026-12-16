import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { motion } from 'framer-motion'
import { KeyRound, Save } from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { toast } from 'sonner'
import { Page } from '@/components/common/Motion'
import { NotificationsCard } from '@/components/settings/NotificationsCard'
import { PageHeader } from '@/components/common/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Avatar, Field } from '@/components/ui/misc'
import { useAuth } from '@/hooks/useAuth'
import { DEMO_MODE } from '@/lib/config'
import { cn } from '@/lib/utils'
import { errorMessage } from '@/services/api'
import { authService } from '@/services/authService'
import { ROLE_STYLES } from '@/utils/permissions'

export function SettingsTabs() {
  const tabs = [
    { to: '/settings/profile', label: 'Profile' },
    { to: '/settings/festival', label: 'Festival' },
    { to: '/settings/general', label: 'General' },
  ]
  return (
    <nav className="flex w-fit gap-1 rounded-xl bg-muted p-1">
      {tabs.map((t) => (
        <NavLink key={t.to} to={t.to} className="relative rounded-lg px-3 py-1.5 text-sm font-medium">
          {({ isActive }) => (
            <>
              {isActive && <motion.span layoutId="settings-tab" className="absolute inset-0 rounded-lg bg-card shadow-sm" transition={{ type: 'spring', stiffness: 400, damping: 32 }} />}
              <span className={cn('relative', isActive ? 'text-foreground' : 'text-muted-foreground')}>{t.label}</span>
            </>
          )}
        </NavLink>
      ))}
    </nav>
  )
}

const profileSchema = z.object({
  full_name: z.string().trim().min(2, 'Enter your name').max(120),
  phone: z
    .string()
    .trim()
    .regex(/^(\+?\d[\d\s-]{7,14})?$/, 'Enter a valid phone number')
    .optional(),
})
type ProfileForm = z.infer<typeof profileSchema>

const passwordSchema = z
  .object({ password: z.string().min(8, 'At least 8 characters'), confirm: z.string() })
  .refine((v) => v.password === v.confirm, { message: 'Passwords do not match', path: ['confirm'] })
type PasswordForm = z.infer<typeof passwordSchema>

export default function Profile() {
  const { me, membership, refresh } = useAuth()
  const form = useForm<ProfileForm>({ resolver: zodResolver(profileSchema), defaultValues: { full_name: '', phone: '' } })
  const pw = useForm<PasswordForm>({ resolver: zodResolver(passwordSchema), defaultValues: { password: '', confirm: '' } })

  useEffect(() => {
    if (me) form.reset({ full_name: me.user.full_name, phone: me.user.phone ?? '' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me])

  async function save(values: ProfileForm) {
    try {
      await authService.updateProfile({ full_name: values.full_name, phone: values.phone || null })
      await refresh()
      toast.success('Profile saved')
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  async function changePassword(values: PasswordForm) {
    try {
      await authService.updatePassword(values.password)
      pw.reset()
      toast.success(DEMO_MODE ? 'Demo mode: password changes are not stored' : 'Password updated')
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  return (
    <Page>
      <PageHeader title="Settings" />
      <SettingsTabs />
      <div className="grid gap-5 lg:grid-cols-[320px_1fr]">
        <Card className="flex flex-col items-center p-6 text-center">
          <motion.div initial={{ scale: 0.6, rotate: -10 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 18 }}>
            <Avatar name={me?.user.full_name} className="h-20 w-20 text-2xl" />
          </motion.div>
          <p className="mt-3 text-lg font-semibold">{me?.user.full_name}</p>
          <p className="text-sm text-muted-foreground">{me?.user.email}</p>
          {membership && <span className={cn('mt-3 rounded-full px-3 py-1 text-xs font-semibold', ROLE_STYLES[membership.role_code])}>{membership.role_name}</span>}
          <p className="mt-4 text-xs text-muted-foreground">Member of {me?.memberships.length ?? 0} festival{me?.memberships.length === 1 ? '' : 's'}</p>
        </Card>

        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle>Your details</CardTitle>
              <CardDescription>Shown on receipts you issue and in the audit log.</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={form.handleSubmit(save)} className="grid gap-4 sm:grid-cols-2">
                <Field label="Full name" htmlFor="p-name" error={form.formState.errors.full_name?.message} required>
                  <Input id="p-name" {...form.register('full_name')} />
                </Field>
                <Field label="Phone" htmlFor="p-phone" error={form.formState.errors.phone?.message}>
                  <Input id="p-phone" inputMode="tel" placeholder="+91 98765 43210" {...form.register('phone')} />
                </Field>
                <Field label="Email" htmlFor="p-email" hint="Your sign-in email can't be changed here." className="sm:col-span-2">
                  <Input id="p-email" value={me?.user.email ?? ''} disabled readOnly />
                </Field>
                <div className="sm:col-span-2">
                  <Button type="submit" loading={form.formState.isSubmitting} disabled={!form.formState.isDirty}>
                    <Save /> Save profile
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <NotificationsCard />

          <Card>
            <CardHeader>
              <CardTitle>Change password</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={pw.handleSubmit(changePassword)} className="grid gap-4 sm:grid-cols-2">
                <Field label="New password" htmlFor="pw-new" error={pw.formState.errors.password?.message}>
                  <Input id="pw-new" type="password" autoComplete="new-password" {...pw.register('password')} />
                </Field>
                <Field label="Confirm password" htmlFor="pw-confirm" error={pw.formState.errors.confirm?.message}>
                  <Input id="pw-confirm" type="password" autoComplete="new-password" {...pw.register('confirm')} />
                </Field>
                <div className="sm:col-span-2">
                  <Button type="submit" variant="outline" loading={pw.formState.isSubmitting}>
                    <KeyRound /> Update password
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
    </Page>
  )
}
