import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { Lock, Save, Undo2 } from 'lucide-react'
import { toast } from 'sonner'
import { ErrorState } from '@/components/common/EmptyState'
import { TableSkeleton } from '@/components/common/Loader'
import { Page } from '@/components/common/Motion'
import { PageHeader } from '@/components/common/PageHeader'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Switch } from '@/components/ui/misc'
import { useAuth } from '@/hooks/useAuth'
import { notifyDataChanged, useFetch } from '@/hooks/useFetch'
import { errorMessage } from '@/services/api'
import { memberService } from '@/services/memberService'
import type { Permission, RoleCode } from '@/types/user'
import { ALL_PERMISSIONS, PERMISSION_INFO } from '@/utils/permissions'
import { CommitteeTabs } from './Members'

const EDITABLE: RoleCode[] = ['treasurer', 'member']

export default function Permissions() {
  const { can, refresh } = useAuth()
  const canEdit = can('settings.manage')
  const { data, loading, error, reload } = useFetch(() => memberService.roles(), [])
  const [draft, setDraft] = useState<Record<string, Set<string>>>({})
  const [saving, setSaving] = useState(false)

  const original = useMemo(() => Object.fromEntries((data?.roles ?? []).map((r) => [r.code, new Set(r.permissions)])), [data])
  useEffect(() => setDraft(Object.fromEntries(Object.entries(original).map(([k, v]) => [k, new Set(v)]))), [original])

  const dirty = EDITABLE.filter((code) => {
    const a = original[code]
    const b = draft[code]
    return a && b && (a.size !== b.size || [...a].some((p) => !b.has(p)))
  })

  const groups = useMemo(() => {
    const map = new Map<string, Permission[]>()
    ALL_PERMISSIONS.forEach((p) => map.set(PERMISSION_INFO[p].group, [...(map.get(PERMISSION_INFO[p].group) ?? []), p]))
    return [...map.entries()]
  }, [])

  function toggle(code: RoleCode, p: Permission, on: boolean) {
    setDraft((d) => {
      const next = new Set(d[code])
      if (on) next.add(p)
      else next.delete(p)
      return { ...d, [code]: next }
    })
  }

  async function save() {
    setSaving(true)
    try {
      for (const code of dirty) await memberService.updateRole(code, [...draft[code]])
      toast.success('Permissions updated')
      await refresh()
      notifyDataChanged()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Page>
      <PageHeader
        title="Committee"
        description="Choose what treasurers and members can do. Admins always have every permission."
        actions={
          canEdit && (
            <>
              <Button variant="ghost" disabled={!dirty.length || saving} onClick={() => setDraft(Object.fromEntries(Object.entries(original).map(([k, v]) => [k, new Set(v)])))}>
                <Undo2 /> Discard
              </Button>
              <Button disabled={!dirty.length} loading={saving} onClick={save}>
                <Save /> Save changes
              </Button>
            </>
          )
        }
      />
      <CommitteeTabs />
      {error && !data ? (
        <ErrorState message={error} onRetry={reload} />
      ) : loading && !data ? (
        <TableSkeleton />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b bg-muted/40 text-left text-xs uppercase tracking-wider text-muted-foreground">
                <th className="px-4 py-3 font-semibold">Permission</th>
                <th className="w-28 px-4 py-3 text-center font-semibold">Admin</th>
                <th className="w-28 px-4 py-3 text-center font-semibold">Treasurer</th>
                <th className="w-28 px-4 py-3 text-center font-semibold">Member</th>
              </tr>
            </thead>
            <tbody>
              {groups.map(([group, perms]) => (
                <GroupRows key={group} group={group} perms={perms} draft={draft} canEdit={canEdit} onToggle={toggle} />
              ))}
            </tbody>
          </table>
        </Card>
      )}
      {dirty.length > 0 && (
        <motion.p initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="text-sm text-warning">
          Unsaved changes for {dirty.join(' and ')}.
        </motion.p>
      )}
    </Page>
  )
}

function GroupRows({
  group,
  perms,
  draft,
  canEdit,
  onToggle,
}: {
  group: string
  perms: Permission[]
  draft: Record<string, Set<string>>
  canEdit: boolean
  onToggle: (code: RoleCode, p: Permission, on: boolean) => void
}) {
  return (
    <>
      <tr>
        <td colSpan={4} className="bg-muted/20 px-4 pb-1 pt-4 text-xs font-semibold uppercase tracking-wider text-primary">
          {group}
        </td>
      </tr>
      {perms.map((p) => (
        <tr key={p} className="border-b transition-colors last:border-0 hover:bg-muted/30">
          <td className="px-4 py-3">
            <p className="font-medium">{PERMISSION_INFO[p].label}</p>
            <p className="text-xs text-muted-foreground">{PERMISSION_INFO[p].description}</p>
          </td>
          <td className="px-4 py-3 text-center">
            <Lock className="mx-auto h-4 w-4 text-muted-foreground" aria-label="Always granted" />
          </td>
          {EDITABLE.map((code) => {
            const set = draft[code]
            const on = !!set && (set.has('*') || set.has(p))
            return (
              <td key={code} className="px-4 py-3 text-center">
                <Switch checked={on} disabled={!canEdit} onCheckedChange={(v) => onToggle(code, p, v)} aria-label={`${PERMISSION_INFO[p].label} for ${code}`} />
              </td>
            )
          })}
        </tr>
      ))}
    </>
  )
}
