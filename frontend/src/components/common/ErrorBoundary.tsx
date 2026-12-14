import { Component, type ErrorInfo, type ReactNode } from 'react'
import { AlertTriangle, Home, RotateCw } from 'lucide-react'
import { Button } from '@/components/ui/button'

const CHUNK_ERROR = /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading chunk \d+ failed/i
const RELOAD_FLAG = 'vf-chunk-reload'

/**
 * Catches render errors so one broken page shows a message instead of a blank
 * screen. If a page's code file failed to download (a new deploy, or the dev
 * server rebuilding), it reloads once to fetch the current version.
 */
export class ErrorBoundary extends Component<{ children: ReactNode; fullScreen?: boolean }, { error: Error | null }> {
  state: { error: Error | null } = { error: null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Page crashed:', error, info.componentStack)
    if (CHUNK_ERROR.test(error.message) && !sessionStorage.getItem(RELOAD_FLAG)) {
      sessionStorage.setItem(RELOAD_FLAG, '1')
      window.location.reload()
    }
  }

  componentDidMount() {
    // A successful render after the one-off reload clears the guard.
    window.setTimeout(() => sessionStorage.removeItem(RELOAD_FLAG), 5000)
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    const chunk = CHUNK_ERROR.test(error.message)
    return (
      <div className={this.props.fullScreen ? 'flex min-h-dvh items-center justify-center p-6' : 'py-16'}>
        <div className="mx-auto flex max-w-md flex-col items-center gap-3 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h2 className="text-lg font-semibold">{chunk ? 'A newer version is available' : 'This page ran into a problem'}</h2>
          <p className="text-sm text-muted-foreground">
            {chunk ? 'Reload to get the latest version of the app.' : 'Your data is safe. Reload the page, or go back to the dashboard.'}
          </p>
          {!chunk && <p className="max-w-full break-words rounded-lg bg-muted px-3 py-2 font-mono text-xs text-muted-foreground">{error.message}</p>}
          <div className="mt-2 flex gap-2">
            <Button onClick={() => window.location.reload()}>
              <RotateCw /> Reload
            </Button>
            <Button variant="outline" onClick={() => window.location.assign('/')}>
              <Home /> Dashboard
            </Button>
          </div>
        </div>
      </div>
    )
  }
}
