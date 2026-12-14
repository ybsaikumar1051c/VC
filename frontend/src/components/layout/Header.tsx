import { useEffect, useState } from 'react'
import { Check, ChevronDown, FlaskConical, LogOut, Moon, Plus, RotateCcw, Sun, User } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Avatar } from '@/components/ui/misc'
import { Dropdown, DropdownContent, DropdownItem, DropdownLabel, DropdownSeparator, DropdownTrigger } from '@/components/ui/dropdown'
import { useAuth } from '@/hooks/useAuth'
import { DEMO_MODE } from '@/lib/config'
import { cn } from '@/lib/utils'
import { demoUsers, resetDemoData } from '@/mock/mockServer'
import { formatShortDate } from '@/utils/date'
import { ROLE_STYLES } from '@/utils/permissions'
import { Logo } from './Logo'

export function useTheme() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))
  useEffect(() => {
    const sync = () => setDark(document.documentElement.classList.contains('dark'))
    window.addEventListener('vf:theme', sync)
    return () => window.removeEventListener('vf:theme', sync)
  }, [])
  const toggle = () => {
    const next = !document.documentElement.classList.contains('dark')
    document.documentElement.classList.toggle('dark', next)
    localStorage.setItem('vf-theme', next ? 'dark' : 'light')
    window.dispatchEvent(new Event('vf:theme'))
  }
  return { dark, toggle }
}

export function Header() {
  const { me, membership, festival, selectFestival, signOut, signInDemo } = useAuth()
  const { dark, toggle } = useTheme()
  const navigate = useNavigate()

  return (
    <header className="sticky top-0 z-30 border-b bg-background/75 backdrop-blur-xl">
      <div className="flex h-16 items-center gap-3 px-4 lg:px-8">
        <div className="lg:hidden">
          <Logo compact />
        </div>

        {/* Festival switcher */}
        <Dropdown>
          <DropdownTrigger asChild>
            <button className="flex min-w-0 items-center gap-2 rounded-xl px-2 py-1.5 text-left transition hover:bg-muted">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{festival?.name ?? 'No festival'}</p>
                <p className="truncate text-xs text-muted-foreground">{festival ? festival.location || `${formatShortDate(festival.start_date)} – ${formatShortDate(festival.end_date)}` : 'Create or pick a festival'}</p>
              </div>
              <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
            </button>
          </DropdownTrigger>
          <DropdownContent align="start" className="w-72">
            <DropdownLabel>Your festivals</DropdownLabel>
            {me?.memberships.map((m) => (
              <DropdownItem key={m.festival.id} onSelect={() => selectFestival(m.festival.id)}>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{m.festival.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {m.role_name}
                    {m.festival.is_active && ' · Active'}
                  </p>
                </div>
                {m.festival.id === festival?.id && <Check className="text-primary" />}
              </DropdownItem>
            ))}
            {membership?.permissions.includes('settings.manage') && (
              <>
                <DropdownSeparator />
                <DropdownItem onSelect={() => navigate('/settings/festival?new=1')}>
                  <Plus className="h-4 w-4" /> New festival
                </DropdownItem>
              </>
            )}
          </DropdownContent>
        </Dropdown>

        <div className="ml-auto flex items-center gap-1.5">
          {DEMO_MODE && (
            <Dropdown>
              <DropdownTrigger asChild>
                <button className="hidden items-center gap-1.5 rounded-full bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-700 transition hover:bg-amber-500/25 dark:text-amber-300 sm:flex">
                  <FlaskConical className="h-3.5 w-3.5" /> Demo
                </button>
              </DropdownTrigger>
              <DropdownContent className="w-64">
                <DropdownLabel>Switch demo user</DropdownLabel>
                {demoUsers().map((u) => (
                  <DropdownItem
                    key={u.id}
                    onSelect={async () => {
                      await signInDemo(u.id)
                      toast.success(`Now signed in as ${u.full_name} (${u.role_code})`)
                    }}
                  >
                    <Avatar name={u.full_name} className="h-7 w-7 text-[10px]" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{u.full_name}</p>
                      <p className="text-xs capitalize text-muted-foreground">{u.role_code}</p>
                    </div>
                    {me?.user.id === u.id && <Check className="text-primary" />}
                  </DropdownItem>
                ))}
                <DropdownSeparator />
                <DropdownItem
                  onSelect={() => {
                    resetDemoData()
                    window.location.reload()
                  }}
                >
                  <RotateCcw /> Reset sample data
                </DropdownItem>
              </DropdownContent>
            </Dropdown>
          )}

          <button
            onClick={toggle}
            className="relative flex h-10 w-10 items-center justify-center overflow-hidden rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground"
            aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
          >
            <Sun className={cn('absolute h-5 w-5 transition-all duration-500', dark ? 'rotate-90 scale-0' : 'rotate-0 scale-100')} />
            <Moon className={cn('absolute h-5 w-5 transition-all duration-500', dark ? 'rotate-0 scale-100' : '-rotate-90 scale-0')} />
          </button>

          <Dropdown>
            <DropdownTrigger asChild>
              <button className="flex items-center gap-2 rounded-full p-1 pr-2 transition hover:bg-muted" aria-label="Account menu">
                <Avatar name={me?.user.full_name} />
                <div className="hidden text-left md:block">
                  <p className="max-w-36 truncate text-sm font-semibold leading-tight">{me?.user.full_name}</p>
                  {membership && (
                    <span className={cn('rounded px-1 text-[10px] font-bold uppercase tracking-wide', ROLE_STYLES[membership.role_code])}>
                      {membership.role_name}
                    </span>
                  )}
                </div>
              </button>
            </DropdownTrigger>
            <DropdownContent>
              <DropdownLabel>{me?.user.email}</DropdownLabel>
              <DropdownItem onSelect={() => navigate('/settings/profile')}>
                <User /> Profile
              </DropdownItem>
              <DropdownSeparator />
              <DropdownItem
                className="text-destructive focus:text-destructive"
                onSelect={async () => {
                  await signOut()
                  navigate('/login')
                }}
              >
                <LogOut /> Sign out
              </DropdownItem>
            </DropdownContent>
          </Dropdown>
        </div>
      </div>
    </header>
  )
}
