import { MainLayout } from '@/components/layout'
import { PageHeader } from '@/components/crm/page-header'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { Search, Plus, ChevronLeft, ChevronRight, Download, FileText } from 'lucide-react'
import { prisma } from '@/lib/db'
import { requirePermission } from '@/lib/session'
import { PERMISSIONS } from '@/lib/permissions-data'
import { ownerScopeWhere } from '@/lib/record-scope-helpers'
import { formatCurrency } from '@/lib/utils'

const ITEMS_PER_PAGE = 25

export const metadata = { title: 'Project Specifications | Kawman ExAct' }

interface SpecItem {
  id: string
  dealId: string
  dealName: string
  companyName: string
  name: string
  sizeBytes: number
  mimeType: string
  uploadedByName: string
  createdAt: Date
}

export default async function SpecificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string }>
}) {
  const params = await searchParams
  const search = params.q?.trim() || ''
  const page = Math.max(1, parseInt(params.page || '1', 10))

  const session = await requirePermission(PERMISSIONS['deals.view'].name)
  const organizationId = session.user.organizationId

  const scopeWhere = ownerScopeWhere<Record<string, unknown>>(session.user)

  const deals = await prisma.deal.findMany({
    where: {
      organizationId,
      ...scopeWhere,
    },
    select: { id: true, name: true, company: { select: { name: true } } },
  })

  const dealIds = deals.map((d) => d.id)
  const dealMap = new Map(deals.map((d) => [d.id, { name: d.name, company: d.company?.name ?? '' }]))

  const where: Record<string, unknown> = {
    dealId: { in: dealIds },
    organizationId,
    kind: 'SPECIFICATION',
    deletedAt: null,
  }

  if (search) {
    where.name = { contains: search, mode: 'insensitive' }
  }

  const [total, items] = await Promise.all([
    prisma.dealDocument.count({ where }),
    prisma.dealDocument.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * ITEMS_PER_PAGE,
      take: ITEMS_PER_PAGE,
      select: {
        id: true,
        dealId: true,
        name: true,
        sizeBytes: true,
        mimeType: true,
        uploadedByName: true,
        createdAt: true,
      },
    }),
  ])

  const totalPages = Math.ceil(total / ITEMS_PER_PAGE)
  const specs: SpecItem[] = items.map((item) => ({
    ...item,
    dealName: dealMap.get(item.dealId)?.name ?? '',
    companyName: dealMap.get(item.dealId)?.company ?? '',
  }))

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  }

  const formatDate = (date: Date) =>
    new Date(date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })

  const handleDownload = async (docId: string, fileName: string) => {
    try {
      const res = await fetch(`/api/deals/${dealMap.get(specs.find(s => s.id === docId)?.dealId ?? '')}/documents/${docId}/download`)
      if (res.ok) {
        window.open(res.url, '_blank')
      } else {
        alert('Download failed')
      }
    } catch {
      alert('Download failed')
    }
  }

  return (
    <MainLayout>
      <div className="space-y-6">
        <PageHeader
          title="Project Specifications"
          subtitle={`${total} specification${total === 1 ? '' : 's'} across your projects`}
          action={
            <Button asChild className="gap-1.5">
              <a href="/deals/new">
                <Plus className="h-4 w-4" />
                New Project
              </a>
            </Button>
          }
        />

        <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)]">
          <div className="p-4 border-b border-[var(--color-border)]">
            <div className="flex flex-col sm:flex-row gap-4">
              <div className="relative flex-1 max-w-md">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--color-text-muted)]" />
                <Input
                  placeholder="Search specifications..."
                  value={search}
                  onChange={(e) => {
                    const url = new URL(window.location.href)
                    if (e.target.value) url.searchParams.set('q', e.target.value)
                    else url.searchParams.delete('q')
                    url.searchParams.delete('page')
                    window.location.href = url.toString()
                  }}
                  className="pl-9"
                />
              </div>
              <Button asChild className="gap-1.5 ml-auto">
                <a href="/deals/new">
                  <Plus className="h-4 w-4" />
                  Add New
                </a>
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">ID</TableHead>
                  <TableHead>Project</TableHead>
                  <TableHead>Specification</TableHead>
                  <TableHead className="w-48">Upload Date</TableHead>
                  <TableHead className="w-64">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {specs.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center py-8 text-[var(--color-text-muted)]">
                      {search ? 'No specifications match your search.' : 'No specifications uploaded yet.'}
                    </TableCell>
                  </TableRow>
                ) : (
                  specs.map((spec) => (
                    <TableRow key={spec.id}>
                      <TableCell className="font-mono text-xs text-[var(--color-text-muted)]">{spec.id.slice(0, 8)}</TableCell>
                      <TableCell>
                        <div className="font-medium text-[var(--color-text-main)]">{spec.dealName}</div>
                        <div className="text-xs text-[var(--color-text-muted)]">{spec.companyName}</div>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <FileText className="h-4 w-4 text-[var(--color-text-muted)]" />
                          <span className="text-sm text-[var(--color-text-main)] truncate max-w-[200px]">{spec.name}</span>
                          <Badge variant="secondary" className="text-[10px] ml-auto">
                            {formatFileSize(spec.sizeBytes)}
                          </Badge>
                        </div>
                        <div className="text-xs text-[var(--color-text-muted)] mt-0.5">
                          Uploaded by {spec.uploadedByName}
                        </div>
                      </TableCell>
                      <TableCell className="text-sm text-[var(--color-text-muted)]">{formatDate(spec.createdAt)}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            onClick={() => handleDownload(spec.id, spec.name)}
                            aria-label={`Download ${spec.name}`}
                          >
                            <Download className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between px-4 py-3 border-t border-[var(--color-border)]">
              <p className="text-sm text-[var(--color-text-muted)]">
                Page {page} of {totalPages} • {total} total
              </p>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page === 1}
                  onClick={() => {
                    const url = new URL(window.location.href)
                    url.searchParams.set('page', String(page - 1))
                    window.location.href = url.toString()
                  }}
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page === totalPages}
                  onClick={() => {
                    const url = new URL(window.location.href)
                    url.searchParams.set('page', String(page + 1))
                    window.location.href = url.toString()
                  }}
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </MainLayout>
  )
}