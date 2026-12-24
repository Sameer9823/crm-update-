import { MainLayout } from '@/components/layout'
import { getSampleRequestsPageAction, getSampleStatusCountsAction } from '@/app/samples/actions'
import { getOrgUserOptions } from '@/services/user.service'
import { prisma } from '@/lib/db'
import { getSession } from '@/lib/session'
import { PERMISSIONS } from '@/lib/permissions-data'
import { isOk } from '@/lib/result'
import { SamplesClient } from './samples-client'

export const metadata = { title: 'Sample Requests | Kawman ExAct' }

export default async function SamplesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const params = await searchParams
  const session = await getSession()
  const sessionUser = session?.user as unknown as {
    name?: string
    email?: string
    organization?: { name?: string } | null
  } | undefined

  const status = params.status as string ?? ''
  const owner = params.owner as string ?? ''
  const period = (params.period as 'all' | 'monthly' | 'yearly') ?? 'all'
  const year = params.year ? Number(params.year) : new Date().getFullYear()
  const month = params.month ? Number(params.month) : new Date().getMonth() + 1
  const product = params.product as string ?? ''
  const search = params.search as string ?? ''
  const page = params.page ? Number(params.page) : 1
  const pageSize = params.pageSize ? Number(params.pageSize) : 25

  const [pageResult, ownersResult, statusCounts] = await Promise.all([
    getSampleRequestsPageAction({ status, owner, period, year, month, product, search, page, pageSize }),
    getOrgUserOptions(),
    getSampleStatusCountsAction({ status, owner, period, year, month, product, search }),
  ])

  const owners = isOk(ownersResult) ? ownersResult.data : []
  const permissionList = (session?.user?.permissions as string[] | undefined) ?? []
  const canCreate = permissionList.includes(PERMISSIONS['samples.create'].name)

  const products = await prisma.product.findMany({ where: { organizationId: session?.user.organizationId ?? '', isActive: true }, select: { id: true, name: true }, orderBy: { name: 'asc' } })
  const groups = Array.from(new Set((await prisma.product.findMany({ where: { organizationId: session?.user.organizationId ?? '', isActive: true }, select: { supplierGroup: true } })).map((p) => p.supplierGroup).filter(Boolean) as string[]))

  return (
    <MainLayout>
        <SamplesClient
          pageResult={pageResult}
          owners={owners}
          statusCounts={statusCounts as { total: number; REQUESTED: number; TEAM_IN_PROCESS: number; DISPATCHED: number; REACHED: number; REJECTED: number; CANCELLED: number }}
          canCreate={canCreate}
        status={status}
        owner={owner}
        period={period}
        year={year}
        month={month}
        product={product}
        search={search}
        page={page}
          pageSize={pageSize}
          products={products}
          groups={groups}
          permissions={permissionList}
          initialView={params.view as string ?? ''}
        />
    </MainLayout>
  )
}