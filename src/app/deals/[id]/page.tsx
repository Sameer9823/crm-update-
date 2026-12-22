import { notFound } from 'next/navigation'
import Link from 'next/link'
import { Plus, MapPin } from 'lucide-react'
import { MainLayout } from '@/components/layout'
import { PageHeader } from '@/components/crm/page-header'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { getDealById } from '@/services/deal.service'
import { getOrgUserOptions } from '@/services/user.service'
import { getCompanyOptions } from '@/services/company.service'
import { prisma } from '@/lib/db'
import { requireApiSession } from '@/lib/session'
import { PERMISSIONS } from '@/lib/permissions-data'
import { canManageAssignments } from '@/lib/record-scope'
import { formatCurrency } from '@/lib/utils'
import { DealDetailForm } from './deal-detail-form'
import type { UserOption } from '@/services/user.service'
import { isOk } from '@/lib/result'

export const metadata = { title: 'Deal Detail | Kawman ExAct' }

export default async function DealDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const [deal, ownersResult, companiesResult] = await Promise.all([
    getDealById(id),
    getOrgUserOptions(),
    getCompanyOptions(),
  ])
  if (!deal) notFound()
  const owners = isOk(ownersResult) ? ownersResult.data : []
  const companies = isOk(companiesResult) ? companiesResult.data : []

  const session = await requireApiSession()
  const canAssign = canManageAssignments(session.user)
  const currentUser: UserOption = { id: session.user.id, name: session.user.name ?? 'Me' }
  const permissionList = (session.user.permissions as string[] | undefined) ?? []
  const canCreateFieldVisit = permissionList.includes(PERMISSIONS['field_visits.create'].name)
  const [activities, followUps] = await Promise.all([
    prisma.activity.findMany({
      where: { dealId: id, organizationId: session.user.organizationId },
      orderBy: { createdAt: 'desc' },
      take: 10,
      include: { actor: { select: { name: true } } },
    }),
    prisma.followUp.findMany({
      where: { dealId: id, organizationId: session.user.organizationId },
      orderBy: { dueDate: 'asc' },
    }),
  ])

  return (
    <MainLayout>
      <div className="space-y-6 max-w-4xl">
        <PageHeader
          title={deal.name}
          subtitle={`${deal.company} · ${formatCurrency(deal.value)}`}
          action={
            canCreateFieldVisit && (
              <Button asChild variant="outline" size="sm" className="gap-1.5 border-white/10">
                <Link href={`/field-sales/new?deal=${deal.id}`}>
                  <MapPin className="h-4 w-4" />
                  Field visit
                </Link>
              </Button>
            )
          }
        />
        <DealDetailForm deal={deal} companies={companies} owners={owners} canAssign={canAssign} currentUser={currentUser} />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-medium text-[var(--color-text-main)]">Follow-ups</h3>
              <a href={`/follow-ups?dealId=${id}`} className="text-xs text-[var(--color-primary)] hover:underline flex items-center gap-1">
                <Plus className="h-3.5 w-3.5" /> New follow-up
              </a>
            </div>
            {followUps.length === 0 && <p className="text-sm text-[var(--color-text-muted)]">No follow-ups scheduled.</p>}
            <ul className="space-y-2">
              {followUps.map((f) => (
                <li key={f.id} className="flex justify-between text-sm">
                  <span className="text-[var(--color-text-muted)]">{f.title}</span>
                  <span className="flex items-center gap-2 text-[var(--color-text-muted)]">
                    <Badge
                      variant={
                        f.status === 'COMPLETED'
                          ? 'success'
                          : f.status === 'CANCELLED'
                            ? 'neutral'
                            : f.status === 'OVERDUE'
                              ? 'danger'
                              : 'info'
                      }
                    >
                      {f.status}
                    </Badge>
                    {new Date(f.dueDate).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-4">
            <h3 className="text-sm font-medium text-[var(--color-text-main)] mb-3">Activity</h3>
            {activities.length === 0 && <p className="text-sm text-[var(--color-text-muted)]">No activity yet.</p>}
            <ul className="space-y-2">
              {activities.map((a) => (
                <li key={a.id} className="text-sm text-[var(--color-text-muted)]">
                  <span className="text-[var(--color-text-muted)]">{a.createdAt.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</span> — {a.description}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </MainLayout>
  )
}
