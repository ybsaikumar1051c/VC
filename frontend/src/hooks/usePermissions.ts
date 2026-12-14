import type { Permission } from '@/types/user'
import { useAuth } from './useAuth'

/** Convenience flags for showing/hiding actions. The server enforces them too. */
export function usePermissions() {
  const { can, membership } = useAuth()
  return {
    role: membership?.role_code ?? null,
    can,
    canAny: (...perms: Permission[]) => perms.some(can),
    isAdmin: membership?.role_code === 'admin',
  }
}
