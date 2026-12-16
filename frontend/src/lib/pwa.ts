/**
 * Installing Chanda Book as an app: registers the service worker, keeps the
 * browser's install prompt for an "Install app" button, and keeps the phone's
 * status bar the colour of the app's light/dark theme.
 */
import { useSyncExternalStore } from 'react'

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let deferred: InstallPromptEvent | null = null
let installed = false
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export function isStandalone(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true ||
    document.referrer.startsWith('android-app://')
  )
}

/** iPhone / iPad Safari: no install prompt, only Share → Add to Home Screen. */
export function isIOS(): boolean {
  const ua = navigator.userAgent
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1)
}

function syncThemeColor() {
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta && document.body) meta.setAttribute('content', getComputedStyle(document.body).backgroundColor)
}

export function startPwa() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault() // show our own button instead of the browser's mini bar
    deferred = e as InstallPromptEvent
    emit()
  })
  window.addEventListener('appinstalled', () => {
    installed = true
    deferred = null
    emit()
  })

  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        /* the site works without it */
      })
    })
  }

  // Status bar follows the app's theme (the class on <html> changes when the theme does).
  syncThemeColor()
  new MutationObserver(syncThemeColor).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
}

export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false
  const e = deferred
  try {
    await e.prompt()
    // A prompt can be shown once; Chrome offers a new one later if it was dismissed.
    deferred = null
    emit()
    const { outcome } = await e.userChoice
    return outcome === 'accepted'
  } catch {
    return false // e.g. not started by a tap; the button stays
  }
}

const snapshot = () => `${!!deferred}|${installed}`
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** What install option to offer: the browser prompt (Android/desktop Chrome), iPhone steps, or nothing. */
export function useInstallApp(): { mode: 'prompt' | 'ios' | null; install: () => Promise<boolean> } {
  const state = useSyncExternalStore(subscribe, snapshot, snapshot)
  const [canPrompt, done] = state.split('|').map((v) => v === 'true')
  if (done || isStandalone()) return { mode: null, install: promptInstall }
  if (canPrompt) return { mode: 'prompt', install: promptInstall }
  if (isIOS()) return { mode: 'ios', install: promptInstall }
  return { mode: null, install: promptInstall }
}
