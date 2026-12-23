import { notFound } from 'next/navigation'
import Link from 'next/link'
import { Plus, MapPin } from 'lucide-react'
import { MainLayout } from '@/components/layout'
import { PageHeader } from '@/components/crm/page-header'
import { Button } from '@/components/ui/button'
import { getDealById } from '@/services/deal.service'
import { getOrgUserOptions } from '@/services/user.service'
import { getCompanyOptions } from '@/services/company.service'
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
      </div>
    </MainLayout>
  )
}
