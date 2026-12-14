import { Suspense } from 'react'
import { useLocation, useOutlet } from 'react-router-dom'
import { Loader } from '@/components/common/Loader'
import { Header } from './Header'
import { MobileNavigation } from './MobileNavigation'
import { Sidebar } from './Sidebar'

export function AppLayout() {
  const location = useLocation()
  const outlet = useOutlet()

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
          <Suspense fallback={<Loader className="py-24" />}>
            <div key={location.pathname}>{outlet}</div>
          </Suspense>
        </main>
      </div>
      <MobileNavigation />
    </div>
  )
}
