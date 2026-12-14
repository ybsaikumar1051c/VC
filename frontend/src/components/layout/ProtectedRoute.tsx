import type { ReactNode } from 'react'
import { ShieldAlert } from 'lucide-react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { Loader } from '@/components/common/Loader'
import { EmptyState } from '@/components/common/EmptyState'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/hooks/useAuth'
import type { Permission } from '@/types/user'

/** Requires a signed-in user; optionally a festival and a permission. */
export function ProtectedRoute({ children, permission }: { children: ReactNode; permission?: Permission }) {
  const { status, membership, can } = useAuth()
  const location = useLocation()

  if (status === 'loading') return <Loader fullScreen label="Opening your festival accounts…" />
  if (status === 'signedOut') return <Navigate to="/login" replace state={{ from: location.pathname }} />
  if (!membership && !location.pathname.startsWith('/settings')) return <Navigate to="/settings/festival" replace />
  if (permission && !can(permission)) {
    return (
      <EmptyState
        icon={ShieldAlert}
        title="You don't have access to this page"
        description={`Your role (${membership?.role_name ?? 'none'}) can't use this feature. Ask a committee admin if you need it.`}
        action={
          <Button asChild variant="outline">
            <Link to="/">Back to dashboard</Link>
          </Button>
        }
      />
    )
  }
  return <>{children}</>
}
