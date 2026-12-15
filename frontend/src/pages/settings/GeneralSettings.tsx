import { LanguageSwitch } from '@/components/common/LanguageSwitch'
import { useState } from 'react'
import { motion } from 'framer-motion'
import { Database, Info, Moon, RotateCcw, ShieldCheck, Sun } from 'lucide-react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { Page } from '@/components/common/Motion'
import { PageHeader } from '@/components/common/PageHeader'
import { useTheme } from '@/components/layout/Header'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Switch } from '@/components/ui/misc'
import { useAuth } from '@/hooks/useAuth'
import { DEMO_MODE } from '@/lib/config'
import { resetDemoData } from '@/mock/mockServer'
import { StorageCard } from '@/components/settings/StorageCard'
import { MessageTemplatesCard } from '@/components/settings/MessageTemplatesCard'
import { SettingsTabs } from './Profile'

export default function GeneralSettings() {
  const { dark, toggle } = useTheme()
  const { refresh, can } = useAuth()
  const [resetting, setResetting] = useState(false)

  return (
    <Page>
      <PageHeader title="Settings" />
      <SettingsTabs />
      <div className="grid max-w-3xl gap-5">
        <Card>
          <CardHeader>
            <CardTitle>Appearance</CardTitle>
          </CardHeader>
          <CardContent>
            <label className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-3">
                <motion.span key={String(dark)} initial={{ rotate: -90, scale: 0.5 }} animate={{ rotate: 0, scale: 1 }} className="flex h-10 w-10 items-center justify-center rounded-xl bg-muted">
                  {dark ? <Moon className="h-5 w-5" /> : <Sun className="h-5 w-5 text-primary" />}
                </motion.span>
                <span>
                  <span className="block font-medium">Dark mode</span>
                  <span className="text-sm text-muted-foreground">Easier on the eyes during late-night pandal duty.</span>
                </span>
              </span>
              <Switch checked={dark} onCheckedChange={toggle} />
            </label>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Language / భాష</CardTitle>
            <CardDescription>Show the whole app in English or Telugu. Names and notes stay as they were typed.</CardDescription>
          </CardHeader>
          <CardContent>
            <LanguageSwitch />
          </CardContent>
        </Card>

        {can('settings.manage') && <StorageCard />}
        {can('settings.manage') && <MessageTemplatesCard />}

        {DEMO_MODE && (
          <Card className="border-warning/40">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Database className="h-5 w-5 text-warning" /> Demo data
              </CardTitle>
              <CardDescription>
                You're in demo mode: everything is stored in this browser only. Connect Supabase and the API (see docs/DEPLOYMENT.md) to use real data.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button variant="outline" onClick={() => setResetting(true)}>
                <RotateCcw /> Reset demo data
              </Button>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-success" /> How your money is protected
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-muted-foreground">
            <p>• Amounts are stored as whole paise, so there are no rounding errors.</p>
            <p>• The balance is always credits minus debits from the ledger, never a number someone typed.</p>
            <p>• Confirmed ledger entries can't be edited or deleted. Mistakes are corrected with reversal entries.</p>
            <p>• Every entry has a unique reference, so a double tap or a retried request can't record it twice.</p>
            <p>• The person who submits an expense can't approve it, unless they're an admin.</p>
            <p>• The database records every change in an audit log that can't be altered.</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Info className="h-5 w-5" /> About
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            <p>
              <span className="font-semibold text-foreground">Vinayaka Finance</span> v1.0.0: transparent accounts for Vinayaka Chavithi committees.
            </p>
            <p className="mt-1">Mode: {DEMO_MODE ? 'Demo (browser only)' : 'Connected'}</p>
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog
        open={resetting}
        onOpenChange={setResetting}
        title="Reset demo data?"
        description="All changes you made in demo mode will be replaced with fresh sample data."
        confirmLabel="Reset"
        variant="destructive"
        onConfirm={async () => {
          resetDemoData()
          await refresh()
          toast.success('Demo data reset')
          setResetting(false)
          window.location.assign('/')
        }}
      />
    </Page>
  )
}
