import { createContext, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { festivalStore } from '@/services/api'
import { authService } from '@/services/authService'
import type { Festival, MeResponse, Membership, Permission } from '@/types/user'
import { hasPermission } from '@/utils/permissions'

type Status = 'loading' | 'signedOut' | 'signedIn'

export interface AuthContextValue {
  status: Status
  me: MeResponse | null
  membership: Membership | null
  festival: Festival | null
  festivalId: string | null
  can: (permission: Permission) => boolean
  selectFestival: (id: string) => void
  refresh: () => Promise<void>
  signIn: (email: string, password: string) => Promise<void>
  signInDemo: (userId: string) => Promise<void>
  signOut: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading')
  const [me, setMe] = useState<MeResponse | null>(null)
  const [festivalId, setFestivalId] = useState<string | null>(festivalStore.get())

  const load = useCallback(async () => {
    if (!(await authService.hasSession())) {
      setMe(null)
      setStatus('signedOut')
      return
    }
    try {
      const data = await authService.me()
      setMe(data)
      const saved = festivalStore.get()
      const chosen = data.memberships.some((m) => m.festival.id === saved) ? saved : data.active_festival_id
      festivalStore.set(chosen)
      setFestivalId(chosen)
      setStatus('signedIn')
    } catch {
      setMe(null)
      setStatus('signedOut')
    }
  }, [])

  useEffect(() => {
    void load()
    const off = authService.onAuthChange(() => void load())
    const onUnauthorized = () => {
      setMe(null)
      setStatus('signedOut')
    }
    window.addEventListener('vf:unauthorized', onUnauthorized)
    return () => {
      off()
      window.removeEventListener('vf:unauthorized', onUnauthorized)
    }
  }, [load])

  const membership = useMemo(() => me?.memberships.find((m) => m.festival.id === festivalId) ?? null, [me, festivalId])

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      me,
      membership,
      festival: membership?.festival ?? null,
      festivalId,
      can: (p) => hasPermission(membership?.permissions, p),
      selectFestival: (id) => {
        festivalStore.set(id)
        setFestivalId(id)
      },
      refresh: load,
      signIn: async (email, password) => {
        await authService.signIn(email, password)
        await load()
      },
      signInDemo: async (userId) => {
        await authService.signInDemo(userId)
        await load()
      },
      signOut: async () => {
        await authService.signOut()
        festivalStore.set(null)
        setMe(null)
        setStatus('signedOut')
      },
    }),
    [status, me, membership, festivalId, load],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
