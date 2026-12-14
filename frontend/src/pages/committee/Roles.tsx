import { motion } from 'framer-motion'
import { Check, Crown, Landmark, UserRound } from 'lucide-react'
import { ErrorState } from '@/components/common/EmptyState'
import { CardsSkeleton } from '@/components/common/Loader'
import { Page, riseIn, stagger } from '@/components/common/Motion'
import { PageHeader } from '@/components/common/PageHeader'
import { Card } from '@/components/ui/card'
import { useFetch } from '@/hooks/useFetch'
import { cn } from '@/lib/utils'
import { memberService } from '@/services/memberService'
import type { Permission, RoleCode } from '@/types/user'
import { ALL_PERMISSIONS, PERMISSION_INFO, ROLE_STYLES } from '@/utils/permissions'
import { CommitteeTabs } from './Members'

const ROLE_ICON: Record<RoleCode, typeof Crown> = { admin: Crown, treasurer: Landmark, member: UserRound }

export default function Roles() {
  const { data, loading, error, reload } = useFetch(async () => {
    const [roles, members] = await Promise.all([memberService.roles(), memberService.list()])
    return { roles: roles.roles, members }
  }, [])

  return (
    <Page>
      <PageHeader title="Committee" description="Three roles keep duties separate: whoever records money is not the only one who confirms it." />
      <CommitteeTabs />
      {error && !data ? (
        <ErrorState message={error} onRetry={reload} />
      ) : loading && !data ? (
        <CardsSkeleton count={3} />
      ) : data ? (
        <motion.div variants={stagger} initial="hidden" animate="show" className="grid gap-4 lg:grid-cols-3">
          {data.roles.map((role) => {
            const Icon = ROLE_ICON[role.code]
            const granted = role.permissions.includes('*') ? ALL_PERMISSIONS : (role.permissions as Permission[])
            const count = data.members.filter((m) => m.is_active && m.role_code === role.code).length
            return (
              <motion.div key={role.code} variants={riseIn} whileHover={{ y: -4 }}>
                <Card className="flex h-full flex-col p-6">
                  <div className="flex items-center gap-3">
                    <div className={cn('flex h-11 w-11 items-center justify-center rounded-2xl', ROLE_STYLES[role.code])}>
                      <Icon className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="text-lg font-semibold">{role.name}</h3>
                      <p className="text-xs text-muted-foreground">
                        {count} active member{count === 1 ? '' : 's'}
                      </p>
                    </div>
                  </div>
                  <p className="mt-3 text-sm text-muted-foreground">{role.description}</p>
                  <ul className="mt-4 space-y-1.5 text-sm">
                    {granted.map((p) => (
                      <li key={p} className="flex items-start gap-2">
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                        <span>{PERMISSION_INFO[p]?.label ?? p}</span>
                      </li>
                    ))}
                    {!granted.length && <li className="text-muted-foreground">View only</li>}
                  </ul>
                </Card>
              </motion.div>
            )
          })}
        </motion.div>
      ) : null}
    </Page>
  )
}
