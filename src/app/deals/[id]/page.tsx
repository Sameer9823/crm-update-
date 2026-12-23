import { notFound } from 'next/navigation'
import Link from 'next/link'
import { Plus, MapPin, Mail, Paperclip, FileText } from 'lucide-react'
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
import { getSalesDocumentsForDeal } from '@/services/sales-document.service'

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
  const [activities, followUps, emails, salesDocuments] = await Promise.all([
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
    prisma.dealEmail.findMany({
      where: { dealId: id, organizationId: session.user.organizationId },
      orderBy: { sentAt: 'desc' },
      take: 20,
      select: {
        id: true,
        type: true,
        to: true,
        cc: true,
        subject: true,
        sentByName: true,
        sentAt: true,
        attachmentIds: true,
      },
    }),
    getSalesDocumentsForDeal(id, { id: session.user.id, name: session.user.name ?? '', organizationId: session.user.organizationId, roles: (session.user.roles as string[]) ?? [] }),
  ])

  const formatDate = (date: Date | string) =>
    new Date(date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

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

        <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-medium text-[var(--color-text-main)] flex items-center gap-2">
              <Mail className="h-4 w-4" /> Mail History
            </h3>
          </div>
          {emails.length === 0 && <p className="text-sm text-[var(--color-text-muted)]">No emails sent yet.</p>}
          <ul className="space-y-2">
            {emails.map((email) => (
              <li key={email.id} className="border border-[var(--color-border)] rounded-lg p-3 bg-[var(--color-bg-hover)]/50">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge variant="secondary" className="text-[10px]">
                        {email.type}
                      </Badge>
                      <span className="text-sm font-medium text-[var(--color-text-main)] truncate">{email.subject}</span>
                      {email.attachmentIds.length > 0 && (
                        <Badge variant="outline" className="text-[10px] gap-1">
                          <Paperclip className="h-3 w-3" /> {email.attachmentIds.length}
                        </Badge>
                      )}
                    </div>
                    <div className="text-xs text-[var(--color-text-muted)] mt-1 flex flex-wrap gap-4">
                      <span>To: {email.to}</span>
                      {email.cc && <span>CC: {email.cc}</span>}
                      <span>By: {email.sentByName}</span>
                      <span>{formatDate(email.sentAt)}</span>
                    </div>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-medium text-[var(--color-text-main)] flex items-center gap-2">
            <FileText className="h-4 w-4" /> Orders and Invoices
          </h3>
        </div>
        {salesDocuments.length === 0 && <p className="text-sm text-[var(--color-text-muted)]">No sales orders or proforma invoices yet.</p>}
        <ul className="space-y-2">
          {salesDocuments.map((doc) => (
            <li key={doc.id} className="border border-[var(--color-border)] rounded-lg p-3 bg-[var(--color-bg-hover)]/50">
              <div className="flex items-center justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge variant="secondary" className="text-[10px]">
                      {doc.type === 'SALES_ORDER' ? 'SO' : 'PI'}
                    </Badge>
                    <Badge variant={doc.status === 'ISSUED' ? 'success' : 'danger'} className="text-[10px]">
                      {doc.status}
                    </Badge>
                    <span className="text-sm font-medium text-[var(--color-text-main)] truncate">{doc.number}</span>
                    {doc.quotation?.quotationNumber && (
                      <span className="text-xs text-[var(--color-text-muted)]">from {doc.quotation.quotationNumber}</span>
                    )}
                  </div>
                  <div className="text-xs text-[var(--color-text-muted)] mt-1 flex flex-wrap gap-4">
                    <span>{formatCurrency(doc.grandTotal)}</span>
                    <span>{formatDate(doc.docDate)}</span>
                    <span>By: {doc.createdBy?.name ?? '—'}</span>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <a href={`/api/sales-documents/${doc.id}/pdf`} target="_blank" rel="noopener noreferrer" className="text-[var(--color-primary)] hover:underline text-xs">PDF</a>
                  <Link href={`/sales-documents/${doc.id}`} className="text-[var(--color-primary)] hover:underline text-xs">View</Link>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </MainLayout>
  )
}
