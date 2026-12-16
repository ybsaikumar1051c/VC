import { Suspense, useEffect } from 'react'
import { useLocation, useOutlet } from 'react-router-dom'
import { ErrorBoundary } from '@/components/common/ErrorBoundary'
import { Loader } from '@/components/common/Loader'
import { Header } from './Header'
import { MobileNavigation } from './MobileNavigation'
import { Sidebar } from './Sidebar'
import { YearBanner } from './YearSwitcher'
import { InstallBanner } from './InstallApp'
import { useAuth } from '@/hooks/useAuth'
import { syncPush } from '@/lib/push'

export function AppLayout() {
  const location = useLocation()
  const outlet = useOutlet()
  const userId = useAuth().me?.user.id

  // A device that has notifications on is registered again for whoever is signed in.
  useEffect(() => {
    if (userId) void syncPush()
  }, [userId])

  // Keying by pathname remounts the page, so its <Page> enter animation plays on
  // every navigation. (An exit-then-enter AnimatePresence could stall and leave an
  // invisible page on screen, so pages only animate in.) The Suspense boundary keeps
  // the sidebar and header in place while a lazily loaded page downloads.
  return (
    <div className="flex min-h-dvh">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header />
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-28 pt-6 lg:px-8 lg:pb-12">
          <InstallBanner />
          <YearBanner />
          {/* Keyed so a crashed page recovers as soon as you navigate elsewhere. */}
          <ErrorBoundary key={location.pathname}>
            <Suspense fallback={<Loader className="py-24" />}>
              <div>{outlet}</div>
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>
      <MobileNavigation />
    </div>
  )
}
