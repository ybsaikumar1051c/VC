import { motion } from 'framer-motion'
import { NavLink } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { cn } from '@/lib/utils'
import { formatDate, daysUntil } from '@/utils/date'
import { Logo } from './Logo'
import { NAV_ITEMS } from './navigation'

export function Sidebar() {
  const { can, festival } = useAuth()
  const items = NAV_ITEMS.filter((i) => !i.permission || can(i.permission))
  const days = daysUntil(festival?.festival_date)

  return (
    <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r bg-card/60 backdrop-blur-xl lg:flex">
      <div className="px-5 pb-4 pt-5">
        <Logo />
      </div>

      <nav className="scrollbar-thin flex-1 space-y-6 overflow-y-auto px-3 pb-4" aria-label="Main">
        {(['main', 'manage'] as const).map((section) => (
          <div key={section} className="space-y-1">
            <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/80">
              {section === 'main' ? 'Finance' : 'Manage'}
            </p>
            {items
              .filter((i) => i.section === section)
              .map((item) => (
                <NavLink key={item.to} to={item.to} end={item.end} className="block">
                  {({ isActive }) => (
                    <span
                      className={cn(
                        'group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
                        isActive ? 'text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                      )}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="sidebar-active"
                          className="absolute inset-0 rounded-xl bg-primary/10 ring-1 ring-primary/15"
                          transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                        />
                      )}
                      {isActive && (
                        <motion.span layoutId="sidebar-bar" className="absolute -left-3 top-2 bottom-2 w-1 rounded-r-full bg-primary" />
                      )}
                      <item.icon className="relative h-[18px] w-[18px] transition-transform duration-200 group-hover:scale-110" />
                      <span className="relative">{item.label}</span>
                    </span>
                  )}
                </NavLink>
              ))}
          </div>
        ))}
      </nav>

      {festival && (
        <div className="m-3 overflow-hidden rounded-2xl border bg-gradient-to-br from-accent to-secondary p-4">
          <p className="text-xs font-semibold text-accent-foreground/80">{festival.name}</p>
          {festival.committee_name && <p className="truncate text-[11px] text-accent-foreground/70" data-no-translate>{festival.committee_name}</p>}
          {days !== null && days >= 0 ? (
            <p className="mt-1 text-sm font-semibold">
              {days === 0 ? 'Festival day is today! 🪔' : `${days} day${days === 1 ? '' : 's'} to go`}
            </p>
          ) : (
            <p className="mt-1 text-sm font-semibold">Accounts open till {formatDate(festival.end_date)}</p>
          )}
          <p className="mt-0.5 text-xs text-muted-foreground">
            {formatDate(festival.start_date)} – {formatDate(festival.end_date)}
          </p>
        </div>
      )}
    </aside>
  )
}
