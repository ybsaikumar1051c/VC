import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Download, MoreHorizontal, X } from 'lucide-react'
import { useInstallAction } from './InstallApp'
import { NavLink, useLocation } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { cn } from '@/lib/utils'
import { MOBILE_PRIMARY, NAV_ITEMS } from './navigation'

/** Bottom tab bar for phones (and the future APK), with a "More" sheet. */
export function MobileNavigation() {
  const { can } = useAuth()
  const [open, setOpen] = useState(false)
  const installApp = useInstallAction()
  const location = useLocation()
  const items = NAV_ITEMS.filter((i) => !i.permission || can(i.permission))
  const primary = items.filter((i) => MOBILE_PRIMARY.includes(i.to))
  const rest = items.filter((i) => !MOBILE_PRIMARY.includes(i.to))
  const moreActive = rest.some((i) => location.pathname.startsWith(i.to))

  return (
    <>
      <nav
        className="fixed inset-x-0 bottom-0 z-40 border-t bg-card/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden"
        aria-label="Primary"
      >
        <div className="grid grid-cols-5">
          {primary.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className="relative">
              {({ isActive }) => (
                <span className={cn('flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium transition-colors', isActive ? 'text-primary' : 'text-muted-foreground')}>
                  {isActive && <motion.span layoutId="mobile-active" className="absolute top-0 h-0.5 w-10 rounded-full bg-primary" />}
                  <motion.span animate={isActive ? { y: -2, scale: 1.1 } : { y: 0, scale: 1 }}>
                    <item.icon className="h-5 w-5" />
                  </motion.span>
                  {item.label.replace('Laddu ', '')}
                </span>
              )}
            </NavLink>
          ))}
          <button
            onClick={() => setOpen(true)}
            className={cn('relative flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium', moreActive ? 'text-primary' : 'text-muted-foreground')}
          >
            {moreActive && <motion.span layoutId="mobile-active" className="absolute top-0 h-0.5 w-10 rounded-full bg-primary" />}
            <MoreHorizontal className="h-5 w-5" />
            More
          </button>
        </div>
      </nav>

      <AnimatePresence>
        {open && (
          <>
            <motion.div
              className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm lg:hidden"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setOpen(false)}
            />
            <motion.div
              className="fixed inset-x-0 bottom-0 z-50 rounded-t-3xl border bg-card p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-lift lg:hidden"
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 30, stiffness: 320 }}
              drag="y"
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={{ top: 0, bottom: 0.6 }}
              onDragEnd={(_, info) => info.offset.y > 80 && setOpen(false)}
            >
              <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-border" />
              <div className="mb-2 flex items-center justify-between">
                <p className="font-semibold">More</p>
                <button onClick={() => setOpen(false)} className="rounded-full p-1.5 hover:bg-muted" aria-label="Close">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <motion.div className="grid grid-cols-3 gap-2" initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: 0.04 } } }}>
                {rest.map((item) => (
                  <motion.div key={item.to} variants={{ hidden: { opacity: 0, y: 12 }, show: { opacity: 1, y: 0 } }}>
                    <NavLink
                      to={item.to}
                      onClick={() => setOpen(false)}
                      className={({ isActive }) =>
                        cn('flex flex-col items-center gap-2 rounded-2xl p-3 text-xs font-medium transition', isActive ? 'bg-primary/10 text-primary' : 'bg-muted/60 hover:bg-muted')
                      }
                    >
                      <item.icon className="h-5 w-5" />
                      {item.label}
                    </NavLink>
                  </motion.div>
                ))}
                {installApp.available && (
                  <motion.div variants={{ hidden: { opacity: 0, y: 12 }, show: { opacity: 1, y: 0 } }}>
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false)
                        void installApp.run()
                      }}
                      className="flex w-full flex-col items-center gap-2 rounded-2xl bg-primary/10 p-3 text-xs font-medium text-primary transition hover:bg-primary/15"
                    >
                      <Download className="h-5 w-5" />
                      Install app
                    </button>
                  </motion.div>
                )}
              </motion.div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
      {installApp.dialog}
    </>
  )
}
