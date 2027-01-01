import { notFound } from 'next/navigation'
import { MainLayout } from '@/components/layout'
import { PageHeader } from '@/components/crm/page-header'
import { getOrgUserById, getOrgUserOptions } from '@/services/user.service'
import { getDepartments, getTeams } from '@/services/org-structure.service'
import { requirePermission } from '@/lib/session'
import { UserDetailForm } from './user-detail-form'
import { MailLink } from '@/components/ui/mail-link'

export const metadata = { title: 'Edit User | Kawman ExAct Admin' }

export default async function AdminUserDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requirePermission('users.view')

  const { id } = await params
  const [userResult, departments, teams, users] = await Promise.all([getOrgUserById(id), getDepartments(), getTeams(), getOrgUserOptions()])
  if (!userResult.success || !userResult.data) notFound()
  const user = userResult.data

  // Active users only, plus the current manager if they're no longer active, so saving doesn't drop them.
  const managers = (users.success ? users.data : []).filter((m) => m.id !== id)
  if (user.managerId && !managers.some((m) => m.id === user.managerId)) {
    const current = await getOrgUserById(user.managerId)
    if (current.success && current.data) managers.push({ id: current.data.id, name: `${current.data.name} (inactive)` })
  }

  return (
    <MainLayout>
      <div className="space-y-6 max-w-3xl">
        <PageHeader title={user.name} subtitle={<MailLink email={user.email} className="text-[var(--color-text-muted)] text-sm hover:text-[var(--color-text-main)] transition-colors" />} />
        <UserDetailForm user={user} departments={departments} teams={teams} managers={managers} isSelf={session.user.id === id} />
      </div>
    </MainLayout>
  )
}
