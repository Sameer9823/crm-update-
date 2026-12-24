import { MainLayout } from '@/components/layout'
import { PageHeader } from '@/components/crm/page-header'
import { getSession } from '@/lib/session'
import { PERMISSIONS } from '@/lib/permissions-data'
import { prisma } from '@/lib/db'
import { BillingBranchesClient } from './BillingBranchesClient'

export const metadata = { title: 'Billing Branches | Kawman ExAct' }

async function getBillingBranches() {
  const session = await getSession()
  if (!session?.user?.organizationId) return []
  return prisma.billingBranch.findMany({
    where: { organizationId: session.user.organizationId },
    orderBy: { createdAt: 'desc' },
  })
}

export default async function BillingBranchesPage() {
  const session = await getSession()
  const branches = await getBillingBranches()
  const permissionList = (session?.user?.permissions as string[] | undefined) ?? []
  const canManage = permissionList.includes(PERMISSIONS['organizations.update'].name)

  return (
    <MainLayout>
      <div className="space-y-6">
        <PageHeader
          title="Billing Branches"
          subtitle="Manage billing branches for quotations"
        />
        <BillingBranchesClient branches={branches} canManage={canManage} />
      </div>
    </MainLayout>
  )
}