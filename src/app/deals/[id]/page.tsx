import { notFound } from 'next/navigation'
import { getActiveProductOptions } from '@/services/product.service'
import { productOptionLabel } from '@/types/sales'
import Link from 'next/link'
import { Plus, MapPin, Send } from 'lucide-react'
import { MainLayout } from '@/components/layout'
import { PageHeader } from '@/components/crm/page-header'
import { Button } from '@/components/ui/button'
import { getDealById } from '@/services/deal.service'
import { getQuotationsForDealAction } from '@/app/quotes/actions'
import { getOrgUserOptions } from '@/services/user.service'
import { getCompanyOptions } from '@/services/company.service'
import { requireApiSession } from '@/lib/session'
import { PERMISSIONS } from '@/lib/permissions-data'
import { canManageAssignments } from '@/lib/record-scope'
import { formatCurrency, formatProjectId } from '@/lib/utils'
import { DealDetailForm } from './deal-detail-form'
import type { UserOption } from '@/services/user.service'
import { isOk } from '@/lib/result'

export const metadata = { title: 'Project Detail | Kawman ExAct' }

export default async function DealDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const [deal, ownersResult, companies, quotations] = await Promise.all([
    getDealById(id),
    getOrgUserOptions(),
    getCompanyOptions(),
    getQuotationsForDealAction(id).catch(() => [] as any[]),
  ])
  if (!deal) notFound()
  const owners = isOk(ownersResult) ? ownersResult.data : []

  const session = await requireApiSession()
  const canAssign = canManageAssignments(session.user)
  const currentUser: UserOption = { id: session.user.id, name: session.user.name ?? 'Me' }
  const permissionList = (session.user.permissions as string[] | undefined) ?? []
  const canCreateFieldVisit = permissionList.includes(PERMISSIONS['field_visits.create'].name)

  const catalog = await getActiveProductOptions()
  const productNames = catalog.map((p) => productOptionLabel(p))
  const genericNames = Object.fromEntries(catalog.map((p) => [productOptionLabel(p), p.genericName ?? '']))
  return (
    <MainLayout>
      <div className="space-y-3 max-w-5xl">
        <PageHeader
          title={deal.name}
          subtitle={`${deal.company} · ${formatProjectId(deal.projectId)} · ${formatCurrency(deal.value)}`}
          action={
            <>
              {canCreateFieldVisit && (
                <Button asChild variant="outline" size="sm" className="gap-1.5 border-[var(--color-border)]">
                  <Link href={`/field-sales/new?deal=${deal.id}`}>
                    <MapPin className="h-4 w-4" />
                    Field visit
                  </Link>
                </Button>
              )}
              {!['WON', 'LOST', 'REJECTED'].includes(deal.stage) && (
                <Button asChild variant="outline" size="sm" className="gap-1.5 border-[var(--color-border)]">
                  <Link href={`/deals/${deal.id}/introduction`}>
                    <Send className="h-4 w-4" />
                    Introduction Mail
                  </Link>
                </Button>
              )}
            </>
          }
        />
        <DealDetailForm productNames={productNames} genericNames={genericNames} deal={deal as any} companies={companies} owners={owners} canAssign={canAssign} currentUser={currentUser} />

        {(quotations as any[]).length > 0 && (
          <div className="border border-[var(--color-border)] rounded-lg p-4">
            <h3 className="text-sm font-semibold mb-3">Quotations</h3>
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[var(--color-muted)]">
                  <th className="text-left p-1 border-b">Quotation</th>
                  <th className="text-right p-1 border-b">Value</th>
                  <th className="text-left p-1 border-b">Status</th>
                  <th className="text-left p-1 border-b">Date</th>
                  <th className="text-center p-1 border-b">Actions</th>
                </tr>
              </thead>
              <tbody>
                {(quotations as any[]).map((q) => (
                  <tr key={q.id} className="border-b">
                    <td className="p-1 font-mono text-[var(--color-text-muted)]">{q.quotationNumber}</td>
                    <td className="text-right p-1">{Number(q.totalAmount ?? 0).toLocaleString()}</td>
                    <td className="p-1 text-[var(--color-text-muted)]">{q.status}</td>
                    <td className="p-1 text-[var(--color-text-muted)]">{new Date(q.quotationDate).toLocaleDateString()}</td>
                    <td className="p-1 text-center">
                      <Button asChild size="sm" className="gap-1"><a href={`/quotes/${q.id}`}>View</a></Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </MainLayout>
  )
}
