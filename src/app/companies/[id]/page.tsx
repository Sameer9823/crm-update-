import { notFound } from 'next/navigation'
import Link from 'next/link'
import { MainLayout } from '@/components/layout'
import { PageHeader } from '@/components/crm/page-header'
import { Badge } from '@/components/ui/badge'
import { getCompanyById } from '@/services/company.service'
import { getOrgUserOptions } from '@/services/user.service'
import { prisma } from '@/lib/db'
import { requireApiSession } from '@/lib/session'
import { canManageAssignments } from '@/lib/record-scope'
import { contactOwnerScopeWhere } from '@/lib/record-scope-helpers'
import type { Prisma } from '@/generated/prisma'
import { formatCurrency } from '@/lib/utils'
import { CompanyDetailForm } from './company-detail-form'
import type { UserOption } from '@/services/user.service'
import { isOk } from '@/lib/result'

export const metadata = { title: 'Company Detail | Kawman ExAct' }

export default async function CompanyDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const [company, ownersResult] = await Promise.all([getCompanyById(id), getOrgUserOptions()])
  if (!company) notFound()
  const owners = isOk(ownersResult) ? ownersResult.data : []

  const session = await requireApiSession()
  const canAssign = canManageAssignments(session.user)
  const currentUser: UserOption = { id: session.user.id, name: session.user.name ?? 'Me' }
  const [contacts, deals, activities] = await Promise.all([
    prisma.contact.findMany({
      where: {
        companyId: id,
        organizationId: session.user.organizationId,
        ...contactOwnerScopeWhere<Prisma.ContactWhereInput>(session.user),
      },
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: { id: true, name: true, designation: true, email: true, isPrimary: true },
    }),
    prisma.deal.findMany({
      where: { companyId: id, organizationId: session.user.organizationId },
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: { id: true, name: true, value: true, stage: true },
    }),
    prisma.activity.findMany({
      where: { companyId: id, organizationId: session.user.organizationId },
      orderBy: { createdAt: 'desc' },
      take: 10,
      include: { actor: { select: { name: true } } },
    }),
  ])

  return (
    <MainLayout>
      <div className="space-y-6 max-w-4xl">
        <PageHeader title={company.name} subtitle={company.industry} />
        <CompanyDetailForm company={company} owners={owners} canAssign={canAssign} currentUser={currentUser} />

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-6">
          <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-4">
            <h3 className="text-sm font-medium text-[var(--color-text-main)] mb-3">Contacts</h3>
            {contacts.length === 0 && <p className="text-sm text-[var(--color-text-muted)]">No contacts yet.</p>}
            <ul className="space-y-2">
              {contacts.map((c) => (
                <li key={c.id}>
                  <Link href={`/contacts/${c.id}`} className="text-sm text-[var(--color-text-muted)] hover:text-[var(--color-primary)]">
                    {c.name}
                    {c.designation && <span className="text-[var(--color-text-muted)]"> — {c.designation}</span>}
                    {c.isPrimary && <Badge variant="success" className="ml-1">Primary</Badge>}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-4">
            <h3 className="text-sm font-medium text-[var(--color-text-main)] mb-3">Deals</h3>
            {deals.length === 0 && <p className="text-sm text-[var(--color-text-muted)]">No deals yet.</p>}
            <ul className="space-y-2">
              {deals.map((d) => (
                <li key={d.id} className="flex justify-between text-sm">
                  <Link href={`/deals/${d.id}`} className="text-[var(--color-text-muted)] hover:text-[var(--color-primary)] truncate pr-2">
                    {d.name}
                  </Link>
                  <span className="text-[var(--color-text-muted)] shrink-0">{formatCurrency(Number(d.value))}</span>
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
