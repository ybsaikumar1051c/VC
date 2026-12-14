import { AnimatePresence } from 'framer-motion'
import { useLocation, useOutlet } from 'react-router-dom'
import { cloneElement } from 'react'
import { Header } from './Header'
import { MobileNavigation } from './MobileNavigation'
import { Sidebar } from './Sidebar'

export function AppLayout() {
  const location = useLocation()
  const outlet = useOutlet()
  // Animate between top-level sections, not on every query-string change.
  const key = location.pathname

  return (
    <div className="flex min-h-dvh">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header />
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-28 pt-6 lg:px-8 lg:pb-12">
          <AnimatePresence mode="wait" initial={false}>
            {outlet && cloneElement(outlet, { key })}
          </AnimatePresence>
        </main>
      </div>
      <MobileNavigation />
    </div>
  )
}
