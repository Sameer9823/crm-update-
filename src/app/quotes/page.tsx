import { MainLayout } from '@/components/layout'
import { PageHeader } from '@/components/crm/page-header'
import { Button } from '@/components/ui/button'
import { Plus } from 'lucide-react'
import Link from 'next/link'
import { getQuotationsPageAction, getQuotationStatusCountsAction } from '@/app/quotes/actions'
import { requireApiSession } from '@/lib/session'
import { PERMISSIONS } from '@/lib/permissions-data'

export const metadata = { title: 'Quotations | Kawman ExAct' }

const STATUS_TABS: { id: 'REQUESTED' | 'REJECTED' | 'APPROVED' | 'DRAFT'; label: string }[] = [
  { id: 'REQUESTED', label: 'Requested' },
  { id: 'APPROVED', label: 'Approved' },
  { id: 'REJECTED', label: 'Rejected' },
  { id: 'DRAFT', label: 'Draft' },
]

export default async function QuotesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; owner?: string; period?: string; year?: string; month?: string; search?: string; page?: string }>
}) {
  const params = await searchParams
  const session = await requireApiSession()
  const canCreate = (session.user.permissions as string[]).includes(PERMISSIONS['quotes.create'].name)

  const status = (params.status ?? 'REQUESTED') as 'REQUESTED' | 'REJECTED' | 'APPROVED' | 'DRAFT'
  const owner = params.owner ?? ''
  const period = (params.period ?? 'all') as 'all' | 'monthly' | 'yearly'
  const year = params.year ? parseInt(params.year) : new Date().getFullYear()
  const month = params.month ? parseInt(params.month) : new Date().getMonth() + 1
  const search = params.search ?? ''
  const page = params.page ? parseInt(params.page) : 1

  const [result, counts] = await Promise.all([
    getQuotationsPageAction({
      status,
      owner: owner || undefined,
      period,
      year,
      month,
      search: search || undefined,
      page,
    }),
    getQuotationStatusCountsAction({
      status,
      owner: owner || undefined,
      period,
      year,
      month,
      search: search || undefined,
    }),
  ])

  const c: Record<string, number> = counts as any

  return (
    <MainLayout>
      <div className="space-y-6">
        <PageHeader
          title="Quotations"
          subtitle={`${result.total} quotation${result.total === 1 ? '' : 's'} • ${c.REQUESTED} requested • ${c.APPROVED} approved`}
          action={
            <div className="flex flex-wrap items-center gap-2">
              {canCreate && (
                <Button asChild className="gap-1.5">
                  <Link href="/quotes/new">
                    <Plus className="h-4 w-4" />
                    Create Quotation
                  </Link>
                </Button>
              )}
            </div>
          }
        />
        <div className="flex gap-1 overflow-x-auto pb-1">
          {STATUS_TABS.map((tab) => (
            <Button
              key={tab.id}
              asChild
              variant={status === tab.id ? 'default' : 'ghost'}
              size="sm"
              className="whitespace-nowrap"
            >
              <Link href={`/quotes?status=${tab.id}&search=${search || ''}`}>
                {tab.label} {c[tab.id] > 0 && (
                  <span className="ml-2 text-[10px] rounded-full bg-[var(--color-primary)] text-white px-1.5 py-0.5">
                    {c[tab.id]}
                  </span>
                )}
              </Link>
            </Button>
          ))}
        </div>
        <table className="w-full text-sm border border-[var(--color-border)]">
          <thead>
            <tr className="bg-[var(--color-muted)]">
              <th className="text-left p-2 border-b">ID</th>
              <th className="text-left p-2 border-b">Company</th>
              <th className="text-left p-2 border-b">Contact</th>
              <th className="text-left p-2 border-b">Salesperson</th>
              <th className="text-right p-2 border-b">Value</th>
              <th className="text-left p-2 border-b">Quote Date</th>
              <th className="text-left p-2 border-b">Owner</th>
              <th className="text-center p-2 border-b">Actions</th>
            </tr>
          </thead>
          <tbody>
            {result.quotations.map((q: any) => (
              <tr key={q.id} className="border-b hover:bg-[var(--color-muted)]/50">
                <td className="p-2 font-mono text-[var(--color-text-muted)]">{q.quotationNumber}</td>
                <td className="p-2">{q.customerName}</td>
                <td className="p-2 text-[var(--color-text-muted)]">{q.contactName ?? '—'}</td>
                <td className="p-2 text-[var(--color-text-muted)]">{q.salespersonName}</td>
                <td className="text-right p-2">{Number(q.totalAmount ?? 0).toLocaleString()}</td>
                <td className="p-2 text-[var(--color-text-muted)]">{new Date(q.quotationDate).toLocaleDateString()}</td>
                <td className="p-2 text-[var(--color-text-muted)]">{q.createdBy?.name ?? '—'}</td>
                <td className="p-2 text-center">
                  <Button asChild size="sm" className="gap-1">
                    <Link href={`/quotes/${q.id}`}>View</Link>
                  </Button>
                </td>
              </tr>
            ))}
            {result.quotations.length === 0 && (
              <tr>
                <td colSpan={8} className="p-4 text-center text-[var(--color-text-muted)]">
                  No quotations found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {result.pageCount > 1 && (
          <div className="flex items-center gap-2 text-sm">
            <span>Page {result.page} of {result.pageCount}</span>
            <Button asChild size="sm" variant="outline" disabled={result.page === 1}>
              <Link href={`/quotes?status=${status}&page=${result.page - 1}&search=${search || ''}`}>Prev</Link>
            </Button>
            <Button asChild size="sm" variant="outline" disabled={result.page === result.pageCount}>
              <Link href={`/quotes?status=${status}&page=${result.page + 1}&search=${search || ''}`}>Next</Link>
            </Button>
          </div>
        )}
      </div>
    </MainLayout>
  )
}
