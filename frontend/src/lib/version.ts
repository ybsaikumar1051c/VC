/**
 * Keeps open tabs on the current deploy.
 *
 * Each build gets an id (vite.config.ts writes it into the bundle and into
 * /version.json). An open tab checks /version.json every few minutes and
 * when it comes back into view; if a newer build is live, the next page
 * change does a full reload, so no typing is lost. A page file that fails
 * to load (it was replaced by a deploy) also triggers one reload.
 */
declare const __BUILD_ID__: string

const BUILD = typeof __BUILD_ID__ === 'string' ? __BUILD_ID__ : 'dev'
const RELOAD_FLAG = 'vf-chunk-reload'
let stale = false

export const isStale = () => stale

async function check() {
  if (import.meta.env.DEV || stale) return
  try {
    const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' })
    if (!res.ok) return
    const { build } = (await res.json()) as { build?: string }
    if (build && build !== BUILD) stale = true
  } catch {
    // offline: try again later
  }
}

/** Reload once to fetch the new build; a second failure in a row is shown as an error instead. */
export function reloadForNewVersion() {
  if (sessionStorage.getItem(RELOAD_FLAG)) return false
  sessionStorage.setItem(RELOAD_FLAG, '1')
  window.location.reload()
  return true
}

export function startVersionWatch() {
  // A page file from an old deploy no longer exists: reload to get the new one.
  window.addEventListener('vite:preloadError', (event) => {
    if (reloadForNewVersion()) event.preventDefault()
  })
  window.setTimeout(() => sessionStorage.removeItem(RELOAD_FLAG), 10_000)
  window.setInterval(check, 5 * 60_000)
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void check())
  void check()
}
