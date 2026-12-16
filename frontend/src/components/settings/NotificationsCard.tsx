import { useEffect, useState } from 'react'
import { Bell, BellOff, BellRing, Send } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Switch } from '@/components/ui/misc'
import { disablePush, enablePush, getPushState, sendTestPush, type PushState } from '@/lib/push'
import { errorMessage } from '@/services/api'

const NOTE: Record<PushState, string> = {
  unsupported: "This browser can't show notifications. Use Chrome, Edge or Firefox, or install the app.",
  'ios-install': 'On iPhone and iPad (iOS 16.4 or newer), first add Chanda Book to your Home Screen: Share → Add to Home Screen. Then open it from there and turn notifications on.',
  unavailable: 'Notifications are not set up on the server yet.',
  blocked: 'Notifications are blocked for this site. Allow them in your browser or phone settings (site settings → Notifications), then come back here.',
  off: 'Get a notification on this phone or computer when a bill needs your approval, is approved, rejected or paid.',
  on: 'This device gets notifications about bills. Turn on notifications on each phone or computer you use.',
}

export function NotificationsCard() {
  const [state, setState] = useState<PushState | null>(null)
  const [busy, setBusy] = useState(false)
  const [testing, setTesting] = useState(false)

  useEffect(() => {
    let live = true
    getPushState().then((s) => live && setState(s), () => live && setState('unavailable'))
    return () => {
      live = false
    }
  }, [])

  async function toggle(on: boolean) {
    setBusy(true)
    try {
      const next = on ? await enablePush() : await disablePush()
      setState(next)
      if (on && next === 'on') toast.success('Notifications are on for this device')
      else if (on && next === 'blocked') toast.error('Notifications were blocked')
      else if (!on) toast.success('Notifications are off for this device')
    } catch (e) {
      toast.error(errorMessage(e))
      setState(await getPushState().catch(() => 'off' as PushState))
    } finally {
      setBusy(false)
    }
  }

  async function test() {
    setTesting(true)
    try {
      const r = await sendTestPush()
      if (r.sent > 0) toast.success(r.sent === 1 ? 'Test sent: check your notifications' : `Test sent to ${r.sent} devices`)
      else toast.error('No device got it. Turn notifications off and on again.')
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setTesting(false)
    }
  }

  const can = state === 'on' || state === 'off'
  const Icon = state === 'on' ? BellRing : state === 'blocked' || state === 'unsupported' ? BellOff : Bell

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Icon className="h-5 w-5 text-primary" /> Notifications
        </CardTitle>
        <CardDescription>{state ? NOTE[state] : 'Checking this device…'}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <label className="flex items-center justify-between gap-4 rounded-xl border p-3">
          <span>
            <span className="block text-sm font-medium">Notifications on this device</span>
            <span className="block text-xs text-muted-foreground">{state === 'on' ? 'On' : 'Off'}</span>
          </span>
          <Switch checked={state === 'on'} disabled={!can || busy} onCheckedChange={toggle} aria-label="Notifications on this device" />
        </label>
        {state === 'on' && (
          <Button type="button" variant="outline" size="sm" onClick={test} loading={testing}>
            <Send /> Send a test notification
          </Button>
        )}
      </CardContent>
    </Card>
  )
}
