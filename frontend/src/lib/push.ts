/**
 * Push notifications on this device: turn on (ask permission, subscribe with
 * the server's key, register the device with the API), turn off, test, and
 * keep the server's copy of the subscription up to date.
 */
import { http } from '@/services/api'
import { DEMO_MODE } from '@/lib/config'
import { isIOS, isStandalone } from '@/lib/pwa'

export type PushState =
  | 'unsupported' // browser has no Web Push
  | 'ios-install' // iPhone/iPad: only works from the Home Screen app
  | 'unavailable' // server not set up (or demo)
  | 'blocked' // the person said "Block"; only browser settings can undo it
  | 'off'
  | 'on'

interface PushConfig {
  enabled: boolean
  public_key: string | null
}

let configCache: Promise<PushConfig> | null = null
function pushConfig(): Promise<PushConfig> {
  if (DEMO_MODE) return Promise.resolve({ enabled: false, public_key: null })
  configCache ??= http
    .get<PushConfig>('/push/config')
    .catch((e) => {
      configCache = null
      throw e
    })
  return configCache
}

export function pushSupported(): boolean {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}

function keyBytes(b64url: string): Uint8Array {
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64url.length % 4)) % 4)
  const raw = atob(b64)
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!pushSupported()) return null
  const existing = await navigator.serviceWorker.getRegistration()
  if (existing) return existing
  // Not registered yet (first visit): register now and wait for it to be ready.
  await navigator.serviceWorker.register('/sw.js')
  return navigator.serviceWorker.ready
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await registration()
  return reg ? reg.pushManager.getSubscription() : null
}

function sameKey(sub: PushSubscription, publicKey: string): boolean {
  const k = sub.options?.applicationServerKey
  if (!k) return true // older browsers don't expose it
  const a = new Uint8Array(k)
  const b = keyBytes(publicKey)
  return a.length === b.length && a.every((v, i) => v === b[i])
}

async function register(sub: PushSubscription) {
  const json = sub.toJSON()
  await http.post('/push/subscribe', {
    endpoint: json.endpoint,
    keys: { p256dh: json.keys?.p256dh, auth: json.keys?.auth },
    user_agent: navigator.userAgent.slice(0, 300),
  })
}

export async function getPushState(): Promise<PushState> {
  if (!pushSupported()) return isIOS() && !isStandalone() ? 'ios-install' : 'unsupported'
  const cfg = await pushConfig().catch(() => null)
  if (!cfg?.enabled || !cfg.public_key) return 'unavailable'
  if (Notification.permission === 'denied') return 'blocked'
  if (Notification.permission !== 'granted') return 'off'
  return (await currentSubscription()) ? 'on' : 'off'
}

/** Must be called from a tap (browsers only show the permission prompt then). */
export async function enablePush(): Promise<PushState> {
  const cfg = await pushConfig()
  if (!cfg.enabled || !cfg.public_key) return 'unavailable'
  const permission = await Notification.requestPermission()
  if (permission === 'denied') return 'blocked'
  if (permission !== 'granted') return 'off'
  const reg = await registration()
  if (!reg) return 'unsupported'
  let sub = await reg.pushManager.getSubscription()
  if (sub && !sameKey(sub, cfg.public_key)) {
    await sub.unsubscribe() // made with an old server key: start over
    sub = null
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(cfg.public_key) })
  await register(sub)
  return 'on'
}

export async function disablePush(): Promise<PushState> {
  const sub = await currentSubscription()
  if (sub) {
    await http.post('/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => undefined)
    await sub.unsubscribe().catch(() => undefined)
  }
  return 'off'
}

export async function sendTestPush(): Promise<{ devices: number; sent: number }> {
  return http.post<{ devices: number; sent: number }>('/push/test')
}

/**
 * After sign-in: tell the server about this device again, so a device keeps
 * working after a browser renews its subscription, and belongs to whoever is
 * signed in on it now. Does nothing unless notifications are already allowed.
 */
export async function syncPush(): Promise<void> {
  try {
    if (DEMO_MODE || !pushSupported() || Notification.permission !== 'granted') return
    const cfg = await pushConfig()
    if (!cfg.enabled || !cfg.public_key) return
    let sub = await currentSubscription()
    if (!sub) return
    if (!sameKey(sub, cfg.public_key)) {
      await sub.unsubscribe()
      const reg = await registration()
      if (!reg) return
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(cfg.public_key) })
    }
    await register(sub)
  } catch {
    /* best effort */
  }
}

/** Before signing out: this device stops getting notifications; whoever signs in next turns them on for themselves. */
export async function forgetPushOnSignOut(): Promise<void> {
  try {
    if (DEMO_MODE || !pushSupported()) return
    const sub = await currentSubscription()
    if (!sub) return
    await http.post('/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => undefined)
    await sub.unsubscribe()
  } catch {
    /* best effort */
  }
}
