import { DEMO_MODE } from '@/lib/config'
import { supabase } from '@/lib/supabase'
import { demoCurrentUser, demoSignIn, demoSignOut, demoUsers } from '@/mock/mockServer'
import type { MeResponse, UserProfile } from '@/types/user'
import { forgetPushOnSignOut } from '@/lib/push'
import { http } from './api'

export const authService = {
  isDemo: DEMO_MODE,

  demoAccounts: () => demoUsers(),

  async hasSession(): Promise<boolean> {
    if (DEMO_MODE) return !!demoCurrentUser()
    const { data } = await supabase!.auth.getSession()
    return !!data.session
  },

  async signIn(email: string, password: string): Promise<void> {
    if (DEMO_MODE) {
      const user = demoUsers().find((u) => u.email.toLowerCase() === email.trim().toLowerCase())
      if (!user || password.length < 4) throw new Error('Invalid email or password. Try one of the demo accounts below.')
      demoSignIn(user.id)
      return
    }
    const { error } = await supabase!.auth.signInWithPassword({ email: email.trim(), password })
    if (error) throw new Error(error.message === 'Invalid login credentials' ? 'Invalid email or password.' : error.message)
  },

  async signInDemo(userId: string): Promise<void> {
    demoSignIn(userId)
  },

  async signOut(): Promise<void> {
    if (DEMO_MODE) return demoSignOut()
    // Needs the session, so before signing out; never holds sign-out up for long.
    await Promise.race([forgetPushOnSignOut(), new Promise((r) => setTimeout(r, 2500))])
    await supabase!.auth.signOut()
  },

  async sendPasswordReset(email: string): Promise<void> {
    if (DEMO_MODE) return
    const { error } = await supabase!.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/reset-password` })
    if (error) throw new Error(error.message)
  },

  async updatePassword(password: string): Promise<void> {
    if (DEMO_MODE) return
    const { error } = await supabase!.auth.updateUser({ password })
    if (error) throw new Error(error.message)
  },

  onAuthChange(callback: (signedIn: boolean) => void): () => void {
    if (DEMO_MODE) return () => undefined
    const { data } = supabase!.auth.onAuthStateChange((_event, session) => callback(!!session))
    return () => data.subscription.unsubscribe()
  },

  me: () => http.get<MeResponse>('/auth/me'),
  updateProfile: (body: Partial<Pick<UserProfile, 'full_name' | 'phone'>>) => http.patch<UserProfile>('/auth/profile', body),
}
