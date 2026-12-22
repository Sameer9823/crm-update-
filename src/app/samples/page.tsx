import { MainLayout } from '@/components/layout'
import { PageHeader } from '@/components/crm/page-header'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Badge, type BadgeVariant } from '@/components/ui/badge'
import { Search, ChevronDown, ChevronUp, Download, Filter, Package } from 'lucide-react'
import { Label } from '@/components/ui/label'
import { getSampleRequestsPageAction, getSampleStatusCountsAction } from '@/app/samples/actions'
import { getOrgUserOptions } from '@/services/user.service'
import { getSession } from '@/lib/session'
import { PERMISSIONS } from '@/lib/permissions-data'
import { formatCurrency } from '@/lib/utils'
import { isOk } from '@/lib/result'
import { getSampleRequestDisplayId } from '@/lib/sample-request'
import { format } from 'date-fns'

const STATUS_OPTIONS = [
  { value: '', label: 'All Statuses' },
  { value: 'REQUESTED', label: 'Requested' },
  { value: 'TEAM_IN_PROCESS', label: 'Team In-Process' },
  { value: 'DISPATCHED', label: 'Dispatched' },
  { value: 'REACHED', label: 'Reached' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'CANCELLED', label: 'Cancelled' },
]

const PERIOD_OPTIONS = [
  { value: 'all', label: 'All Time' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'Yearly' },
]

const STATUS_BADGE_VARIANT: Record<string, BadgeVariant> = {
  REQUESTED: 'info',
  TEAM_IN_PROCESS: 'warning',
  DISPATCHED: 'info',
  REACHED: 'success',
  REJECTED: 'danger',
  CANCELLED: 'neutral',
}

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

  const [pageResult, ownersResult, statusCounts] = await Promise.all([
    getSampleRequestsPageAction({ status, owner, period, year, month, product, search, page, pageSize: 25 }),
    getOrgUserOptions(),
    getSampleStatusCountsAction({ status, owner, period, year, month, product, search }),
  ])

  const owners = isOk(ownersResult) ? ownersResult.data : []
  const permissionList = (session?.user?.permissions as string[] | undefined) ?? []
  const canCreate = permissionList.includes(PERMISSIONS['samples.create'].name)

  const buildUrl = (overrides: Record<string, string | number | undefined>) => {
    const next = new URLSearchParams(params as Record<string, string>)
    for (const [key, value] of Object.entries(overrides)) {
      if (value === undefined || value === '' || value === null) {
        next.delete(key)
      } else {
        next.set(key, String(value))
      }
    }
    return `/samples?${next.toString()}`
  }

  return (
    <MainLayout>
      <div className="space-y-6">
        <PageHeader
          title="Sample Requests"
          subtitle={`Manage and track sample requests across your pipeline`}
          action={
            <div className="flex items-center gap-2 flex-wrap">
              <Button asChild className="gap-1.5">
                <a href="/samples/new">
                  <Package className="h-4 w-4" />
                  New Request
                </a>
              </Button>
            </div>
          }
        />

        {/* Filter Bar */}
        <Card className="bg-[var(--color-bg-hover)] border-[var(--color-border)]">
          <CardContent className="p-4">
            <div className="flex flex-wrap gap-4 items-end">
              <div className="flex-1 min-w-[200px]">
                <Label htmlFor="search" className="sr-only">Search</Label>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--color-text-muted)]" />
                  <Input
                    id="search"
                    placeholder="Search customer, contact, instructions..."
                    value={search}
                    onChange={(e) => window.location.href = buildUrl({ search: e.target.value, page: undefined })}
                    className="pl-10"
                  />
                </div>
              </div>

              <Select value={status} onValueChange={(v) => window.location.href = buildUrl({ status: v, page: undefined })}>
                <SelectTrigger className="w-[180px]">
                  <SelectValue placeholder="All Statuses" />
                </SelectTrigger>
                <SelectContent>
                  {STATUS_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={period} onValueChange={(v) => window.location.href = buildUrl({ period: v, page: undefined })}>
                <SelectTrigger className="w-[140px]">
                  <SelectValue placeholder="Period" />
                </SelectTrigger>
                <SelectContent>
                  {PERIOD_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {(period === 'monthly' || period === 'yearly') && (
                <>
              <Select value={String(year)} onValueChange={(v) => window.location.href = buildUrl({ year: Number(v), page: undefined })}>
                <SelectTrigger className="w-[100px]">
                  <SelectValue placeholder="Year" />
                </SelectTrigger>
                <SelectContent>
                  {Array.from({ length: 10 }, (_, i) => new Date().getFullYear() - i).map((y) => (
                    <SelectItem key={y} value={String(y)}>{String(y)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {period === 'monthly' && (
                <Select value={String(month)} onValueChange={(v) => window.location.href = buildUrl({ month: Number(v), page: undefined })}>
                  <SelectTrigger className="w-[120px]">
                    <SelectValue placeholder="Month" />
                  </SelectTrigger>
                  <SelectContent>
                    {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                      <SelectItem key={m} value={String(m)}>{new Date(2000, m - 1).toLocaleString('default', { month: 'long' })}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
                </>
              )}

              <Select value={owner} onValueChange={(v) => window.location.href = buildUrl({ owner: v, page: undefined })}>
                <SelectTrigger className="w-[180px]">
                  <SelectValue placeholder="All Owners" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">All Owners</SelectItem>
                  {owners.map((o) => (
                    <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Input
                placeholder="Product name..."
                value={product}
                onChange={(e) => window.location.href = buildUrl({ product: e.target.value, page: undefined })}
                className="w-[180px]"
              />

              {canCreate && (
                <Button asChild className="gap-1.5 ml-auto">
                  <a href="/samples/new">
                    <Package className="h-4 w-4" />
                    New Request
                  </a>
                </Button>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Status Tabs with Counts */}
        <div className="flex flex-wrap gap-1 mb-4">
          {[
            { key: 'all', label: 'All', count: statusCounts.total },
            { key: 'REQUESTED', label: 'Requested', count: statusCounts.REQUESTED },
            { key: 'TEAM_IN_PROCESS', label: 'Team In-Process', count: statusCounts.TEAM_IN_PROCESS },
            { key: 'DISPATCHED', label: 'Dispatched', count: statusCounts.DISPATCHED },
            { key: 'REACHED', label: 'Reached', count: statusCounts.REACHED },
            { key: 'REJECTED', label: 'Rejected', count: statusCounts.REJECTED },
            { key: 'CANCELLED', label: 'Cancelled', count: statusCounts.CANCELLED },
          ].map((tab) => (
            <a
              key={tab.key}
              href={tab.key === 'all' ? '/samples' : buildUrl({ status: tab.key, page: undefined })}
              className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                status === tab.key || (status === '' && tab.key === 'all')
                  ? 'bg-[var(--color-primary)] text-[var(--color-text-on-primary)]'
                  : 'bg-[var(--color-bg-hover)] text-[var(--color-text-main)] hover:bg-[var(--color-bg-hover)]/80'
              }`}
            >
              {tab.label} <span className="ml-1.5 inline-flex items-center justify-center w-5 h-5 text-[11px] rounded-full bg-[var(--color-bg-input)] text-[var(--color-text-muted)]">{tab.count}</span>
            </a>
          ))}
        </div>

        {/* Table */}
        <Card>
          <CardHeader className="pb-0">
            <CardTitle>Sample Requests ({pageResult.total})</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="border-b border-[var(--color-border)]">
                    <TableHead className="w-36">SR Number</TableHead>
                    <TableHead>Customer</TableHead>
                    <TableHead>Contact</TableHead>
                    <TableHead className="w-32">Status</TableHead>
                    <TableHead>Requested</TableHead>
                    <TableHead>Validity</TableHead>
                    <TableHead className="text-right w-28">Project Value</TableHead>
                    <TableHead className="w-28">Owner</TableHead>
                    <TableHead className="w-40">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pageResult.requests.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={9} className="px-4 py-10 text-center">
                        {pageResult.total === 0 ? (
                          <span className="text-[var(--color-text-muted)]">No sample requests yet. Create your first request to get started.</span>
                        ) : (
                          <span className="text-[var(--color-text-muted)]">No requests match your filters.</span>
                        )}
                      </TableCell>
                    </TableRow>
                  ) : (
                    pageResult.requests.map((request) => (
                      <TableRow key={request.id} className="hover:bg-[var(--color-bg-hover)]">
                        <TableCell className="font-mono text-sm">
                          {getSampleRequestDisplayId(request.number)}
                        </TableCell>
                        <TableCell>
                          <p className="font-medium">{request.customerName}</p>
                          {request.customerLocation && (
                            <p className="text-xs text-[var(--color-text-muted)]">{request.customerLocation}</p>
                          )}
                        </TableCell>
                        <TableCell>
                          {request.contactName ? (
                            <p className="font-medium">{request.contactName}</p>
                          ) : (
                            <p className="text-xs text-[var(--color-text-muted)]">—</p>
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge variant={STATUS_BADGE_VARIANT[request.status] || 'default'}>
                            {request.status.replace('_', ' ')}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-sm">
                          {format(new Date(request.requestedDate), 'dd MMM yyyy')}
                        </TableCell>
                        <TableCell className="text-sm">
                          {format(new Date(request.validityDate), 'dd MMM yyyy')}
                        </TableCell>
                        <TableCell className="text-right font-mono text-sm">
                          {request.projectQuantity && request.projectPrice
                            ? formatCurrency(request.projectQuantity * request.projectPrice)
                            : '—'}
                        </TableCell>
                        <TableCell className="text-sm">
                          <span className="flex items-center gap-1">
                            <span className="h-5 w-5 rounded-full bg-[var(--color-primary)]/10 text-[var(--color-primary)] flex items-center justify-center text-[10px] font-medium">
                              {request.requestedById.slice(0, 2).toUpperCase()}
                            </span>
                          </span>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1">
                            <a href={`/samples/${request.id}`} className="text-[var(--color-primary)] hover:underline text-sm">View</a>
                            {request.status === 'REQUESTED' && (
                              <a href={`/samples/${request.id}/edit`} className="text-[var(--color-primary)] hover:underline text-sm ml-2">Edit</a>
                            )}
                            {['REQUESTED', 'TEAM_IN_PROCESS'].includes(request.status) && (
                              <button className="text-[var(--color-primary)] hover:underline text-sm ml-2">Take up</button>
                            )}
                            {request.status === 'TEAM_IN_PROCESS' && (
                              <button className="text-[var(--color-primary)] hover:underline text-sm ml-2">Dispatch</button>
                            )}
                            {request.status === 'DISPATCHED' && (
                              <button className="text-[var(--color-primary)] hover:underline text-sm ml-2">Mark Reached</button>
                            )}
                            {['REQUESTED', 'TEAM_IN_PROCESS', 'DISPATCHED'].includes(request.status) && (
                              <button className="text-[var(--color-danger)] hover:underline text-sm ml-2">Reject</button>
                            )}
                            <button className="text-[var(--color-danger)] hover:underline text-sm ml-2">Cancel</button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>

            {/* Pagination */}
            {pageResult.pageCount > 1 && (
              <div className="flex items-center justify-between mt-4">
                <p className="text-sm text-[var(--color-text-muted)]">
                  Page {pageResult.page} of {pageResult.pageCount} — {pageResult.total} requests
                </p>
                <div className="flex gap-2">
                  {pageResult.page > 1 && (
                    <a href={buildUrl({ page: pageResult.page - 1 })} className="px-3 py-1.5 rounded-md text-sm border border-[var(--color-border)] hover:bg-[var(--color-bg-hover)]">
                      Previous
                    </a>
                  )}
                  {pageResult.page < pageResult.pageCount && (
                    <a href={buildUrl({ page: pageResult.page + 1 })} className="px-3 py-1.5 rounded-md text-sm border border-[var(--color-border)] hover:bg-[var(--color-bg-hover)]">
                      Next
                    </a>
                  )}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </MainLayout>
  )
}