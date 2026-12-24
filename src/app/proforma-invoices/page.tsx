import { MainLayout } from '@/components/layout'
import { PageHeader } from '@/components/crm/page-header'
import { SalesDocumentsTable } from '@/components/crm/sales-documents-table'
import { Button } from '@/components/ui/button'
import { Plus } from 'lucide-react'
import Link from 'next/link'
import { getSalesDocumentsPage, getSalesDocumentStatusCounts } from '@/services/sales-document.service'
import { requireApiSession } from '@/lib/session'
import { PERMISSIONS } from '@/lib/permissions-data'
import { formatCurrency } from '@/lib/utils'

export const metadata = { title: 'Proforma Invoices | Kawman ExAct' }

export default async function ProformaInvoicesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; owner?: string; period?: string; year?: string; month?: string; search?: string; page?: string }>
}) {
  const params = await searchParams
  const session = await requireApiSession()

  const status = params.status ?? 'ISSUED'
  const owner = params.owner ?? ''
  const period = params.period ?? 'all'
  const year = params.year ? parseInt(params.year) : new Date().getFullYear()
  const month = params.month ? parseInt(params.month) : new Date().getMonth() + 1
  const search = params.search ?? ''
  const page = params.page ? parseInt(params.page) : 1

  const [result, counts] = await Promise.all([
    getSalesDocumentsPage(
      'PROFORMA_INVOICE',
      { status: status as any, createdById: owner || undefined, period: period as any, year, month, search: search || undefined },
      page,
      25,
      { id: session.user.id, name: session.user.name ?? '', organizationId: session.user.organizationId, roles: (session.user.roles as string[]) ?? [] }
    ),
    getSalesDocumentStatusCounts('PROFORMA_INVOICE', { id: session.user.id, name: session.user.name ?? '', organizationId: session.user.organizationId, roles: (session.user.roles as string[]) ?? [] }),
  ])

  const canCreate = (session.user.permissions as string[]).includes(PERMISSIONS['orders.create'].name)

  return (
    <MainLayout>
      <div className="space-y-6">
        <PageHeader
          title="Proforma Invoices"
          subtitle={`${result.total} invoice${result.total === 1 ? '' : 's'} • ${counts.issued} issued • ${counts.cancelled} cancelled`}
          action={
            canCreate && (
              <Button asChild className="gap-1.5">
                <Link href="/quotes/new">
                  <Plus className="h-4 w-4" />
                  Create Quote First
                </Link>
              </Button>
            )
          }
        />

        <SalesDocumentsTable
          type="PROFORMA_INVOICE"
          result={result}
          counts={counts}
          filters={{ 
            status: status as 'ISSUED' | 'CANCELLED' | 'ALL', 
            createdById: owner || undefined, 
            period: period as 'monthly' | 'yearly' | 'all', 
            year, 
            month, 
            search: search || undefined 
          }}
          canCreate={false}
        />
      </div>
    </MainLayout>
  )
}