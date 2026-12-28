'use client'

import { useCallback, useEffect, useRef, useState, useTransition } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Search, ArrowUpDown, ChevronLeft, ChevronRight, Trash2, X, MapPin, FileText, FileCode } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Badge, type BadgeVariant } from '@/components/ui/badge'
import type { Deal, DealStage } from '@/types/crm'
import type { DealPage, DealSortKey } from '@/services/deal.service'
import type { UserOption } from '@/services/user.service'
import { bulkDeleteDealsAction, bulkUpdateDealStageAction, bulkReassignDealsAction } from '@/app/deals/actions'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { SavedViewsMenu } from '@/components/crm/saved-views-menu'
import { MailLink } from '@/components/ui/mail-link'
import { DEAL_PIPELINE_STAGES, getStageLabel } from '@/lib/deal-pipeline'

import { DealRowActions } from '@/components/crm/deal-row-actions'
import { QuotationViewDialog } from '@/components/quotes/quotation-view-dialog'
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '@/components/ui/table'

const STAGE_VARIANT: Record<DealStage, BadgeVariant> = {
  NEW: 'info',
  INTRODUCTION: 'neutral',
  PROJECT_OPPORTUNITY: 'warning',
  REQUESTED: 'warning',
  IN_PROCESS: 'success',
  APPROVED: 'info',
  WON: 'success',
  LOST: 'danger',
  REJECTED: 'danger',
}

/**
 * Table view of the same deals the kanban shows. All filtering happens in the
 * DB query (see services/deal.service.ts#getDealsPage) — this component only
 * reads/writes the URL's query string and renders the page it is sent, plus
 * row selection and the bulk-action bar.
 */
function formatDealDate(value: unknown): string {
  if (!value) return '—'
  const d = value instanceof Date ? value : new Date(String(value))
  if (Number.isNaN(d.getTime())) return String(value)
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

export function DealsTable({
  result,
  owners,
  canAssign,
  canCreate = false,
}: {
  result: DealPage
  owners: UserOption[]
  canAssign: boolean
  canCreate?: boolean
}) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [, startTransition] = useTransition()

  const [query, setQuery] = useState(searchParams.get('q') ?? '')
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [quoteViewDialog, setQuoteViewDialog] = useState<string | null>(null)
  // A new page of results (new filters, new page number) invalidates any
  // selection made against the previous set of rows.
  const [prevResult, setPrevResult] = useState(result)
  if (prevResult !== result) {
    setPrevResult(result)
    if (selected.size > 0) setSelected(new Set())
  }

  const stageFilter = searchParams.get('stage') ?? 'ALL'
  const sortKey = (searchParams.get('sort') as DealSortKey | null) ?? 'lastActivityAt'
  const sortDir = (searchParams.get('dir') as 'asc' | 'desc' | null) ?? 'desc'

  const updateParams = useCallback(
    (updates: Record<string, string | null>) => {
      const next = new URLSearchParams(searchParams.toString())
      for (const [key, value] of Object.entries(updates)) {
        if (value === null || value === '') next.delete(key)
        else next.set(key, value)
      }
      // Any filter/sort/search change resets pagination back to page 1.
      if (!('page' in updates)) next.delete('page')
      startTransition(() => {
        router.push(`${pathname}?${next.toString()}`)
      })
    },
    [pathname, router, searchParams]
  )

  // Debounce free-text search so we're not round-tripping on every keystroke.
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => {
      if (query !== (searchParams.get('q') ?? '')) {
        updateParams({ q: query || null })
      }
    }, 350)
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query])

  function toggleSort(key: DealSortKey) {
    if (sortKey === key) {
      updateParams({ sort: key, dir: sortDir === 'asc' ? 'desc' : 'asc' })
    } else {
      updateParams({ sort: key, dir: 'desc' })
    }
  }

  function goToPage(page: number) {
    updateParams({ page: String(page) })
  }

  function toggleRow(id: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleAll() {
    setSelected((prev) => (prev.size === deals.length ? new Set() : new Set(deals.map((d) => d.id))))
  }

  const { deals, total, page, pageCount } = result
  const rangeStart = total === 0 ? 0 : (page - 1) * result.pageSize + 1
  const rangeEnd = Math.min(page * result.pageSize, total)
  const allSelected = deals.length > 0 && selected.size === deals.length
  const hasActiveFilters = Boolean(searchParams.get('q')?.trim() || (searchParams.get('stage') && searchParams.get('stage') !== 'ALL'))

  return (
    <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)] min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 p-4 border-b border-[var(--color-border)]">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-2 h-4 w-4 text-[var(--color-text-muted)]" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search projects by name, company, contact..."
            className="pl-9"
          />
        </div>
        <select
          value={stageFilter}
          onChange={(event) => updateParams({ stage: event.target.value === 'ALL' ? null : event.target.value })}
          className="h-9 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-input)] px-3 text-sm text-[var(--color-text-main)] focus:outline-none focus:ring-2 focus:ring-[var(--color-ring)]"
        >
          <option value="ALL">All stages</option>
          {DEAL_PIPELINE_STAGES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
        <span className="text-xs text-[var(--color-text-muted)] sm:ml-auto">
          {total === 0 ? '0 projects' : `${rangeStart}–${rangeEnd} of ${total} projects`}
        </span>
        {/* `view` is part of the filter state: this table lives at
            /deals?view=list, so re-applying a view has to keep the tab. */}
        <SavedViewsMenu page="deals" paramKeys={['view', 'q', 'stage', 'sort', 'dir']} />
      </div>

      {selected.size > 0 && (
        <BulkActionBar
          selectedIds={Array.from(selected)}
          owners={owners}
          canAssign={canAssign}
          onClear={() => setSelected(new Set())}
          onDone={() => {
            setSelected(new Set())
            router.refresh()
          }}
        />
      )}

      <Table className="min-w-[1100px] w-full">
        <TableHeader>
          <TableRow className="border-b border-[var(--color-border)]">
            <TableHead className="min-w-[48px] whitespace-nowrap">
              <input
                type="checkbox"
                checked={allSelected}
                onChange={toggleAll}
                className="h-4 w-4 rounded border-[var(--color-border)] bg-[var(--color-bg-input)] accent-[var(--color-primary)] shrink-0"
                aria-label="Select all projects on this page"
              />
            </TableHead>
            <SortableHeader label="Project ID" sortKey="projectId" activeKey={sortKey} dir={sortDir} onClick={toggleSort} className="min-w-[120px] whitespace-nowrap" />
            <SortableHeader label="Project" sortKey="name" activeKey={sortKey} dir={sortDir} onClick={toggleSort} className="min-w-[180px] whitespace-nowrap" />
            <TableHead className="min-w-[170px] whitespace-nowrap">Company</TableHead>
            <TableHead className="min-w-[120px] whitespace-nowrap">Location</TableHead>
            <TableHead className="min-w-[200px] whitespace-nowrap">Products</TableHead>
            <SortableHeader label="Stage" sortKey="value" activeKey={sortKey} dir={sortDir} onClick={toggleSort} className="min-w-[130px] whitespace-nowrap" />
            <SortableHeader
              label="Last Activity"
              sortKey="lastActivityAt"
              activeKey={sortKey}
              dir={sortDir}
              onClick={toggleSort}
              className="min-w-[130px] whitespace-nowrap"
            />
            <TableHead className="sticky right-0 z-20 min-w-[220px] text-right whitespace-nowrap">Action</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {deals.map((deal: Deal) => (
            <TableRow
              key={deal.id}
              className={`hover:bg-[var(--color-bg-hover)] transition-colors ${
                selected.has(deal.id) ? 'bg-[var(--color-primary)]/[0.06]' : ''
              }`}
            >
              <TableCell className="min-w-[48px]">
                <input
                  type="checkbox"
                  checked={selected.has(deal.id)}
                  onChange={() => toggleRow(deal.id)}
                  className="h-4 w-4 rounded border-[var(--color-border)] bg-[var(--color-bg-input)] accent-[var(--color-primary)]"
                  aria-label={`Select ${deal.name}`}
                />
              </TableCell>
              <TableCell className="min-w-[120px] font-mono text-xs text-[var(--color-text-muted)]">
                {deal.projectId != null ? `PRJ-${String(deal.projectId).padStart(6, '0')}` : '—'}
              </TableCell>
              <TableCell className="min-w-[180px]">
                <div className="min-w-[12rem]">
                  <span className="inline-flex items-center gap-1.5">
                    <Link href={`/deals/${deal.id}`} title={deal.name} className="font-medium text-[var(--color-text-main)] hover:text-[var(--color-primary)] transition-colors text-sm truncate max-w-[12rem] block">
                      {deal.name}
                    </Link>
                    {deal.quotationId && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        title="Open quotation"
                        aria-label="Open quotation"
                        onClick={() => setQuoteViewDialog(deal.quotationId!)}
                      >
                        <FileText className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </span>
                  {deal.genericName && (
                    <span className="block text-xs text-[var(--color-text-muted)] truncate max-w-[12rem]">{deal.genericName}</span>
                  )}
                </div>
              </TableCell>
              <TableCell className="min-w-[170px] text-sm text-[var(--color-text-muted)]">
                <span className="truncate max-w-[12rem] block" title={deal.company === '—' ? undefined : deal.company}>{deal.company === '—' ? '—' : deal.company}</span>
                {deal.source && deal.source !== '—' && (
                  <span className="block text-xs text-[var(--color-text-muted)] truncate max-w-[12rem]" title={deal.source}>{deal.source}</span>
                )}
              </TableCell>
              <TableCell className="min-w-[120px] text-sm text-[var(--color-text-muted)] truncate">
                {deal.city ? [deal.city, deal.country, deal.pinCode].filter(Boolean).join(', ') : '—'}
              </TableCell>
              <TableCell className="min-w-[200px] text-sm text-[var(--color-text-muted)] truncate" title={deal.productsDiscussed?.join(', ')}>
                {deal.productsDiscussed?.slice(0, 2).join(', ') || '—'}
                {deal.customProductNames && deal.customProductNames.length > 0 && (
                  <span className="ml-1 text-[var(--color-warning)]"> ({deal.customProductNames.slice(0, 2).join(', ')})</span>
                )}
              </TableCell>
              <TableCell className="min-w-[130px]">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <Badge variant={STAGE_VARIANT[deal.stage]} className="text-[10px] h-5 px-2">{getStageLabel(deal.stage)}</Badge>
                  {(deal.salesOrderCount ?? 0) > 0 && (
                    <Badge variant="neutral" className="text-[10px] h-5 px-1.5 gap-0.5">
                      <FileText className="h-2.5 w-2.5 shrink-0" /> {deal.salesOrderCount}
                    </Badge>
                  )}
                  {(deal.proformaInvoiceCount ?? 0) > 0 && (
                    <Badge variant="info" className="text-[10px] h-5 px-1.5 gap-0.5">
                      <FileCode className="h-2.5 w-2.5 shrink-0" /> {deal.proformaInvoiceCount}
                    </Badge>
                  )}
                </div>
              </TableCell>
              <TableCell className="min-w-[130px] text-sm text-[var(--color-text-muted)] whitespace-nowrap">
                {formatDealDate(deal.lastActivityAt)}
              </TableCell>
              <TableCell className="sticky right-0 z-10 min-w-[220px] bg-[var(--color-bg-card)] px-4 text-right">
                <div className="flex items-center justify-end">
                  <DealRowActions
                    deal={{
                      id: deal.id,
                      name: deal.name,
                      stage: deal.stage,
                      email: deal.email,
                      inProcessSubStatus: deal.inProcessSubStatus,
                    }}
                    canEdit={canCreate}
                    canDelete={canCreate}
                    canReassign={canAssign}
                    canCreateSample={canCreate}
                  />
                </div>
              </TableCell>
            </TableRow>
          ))}
            {deals.length === 0 && (
            <TableRow>
              <TableCell colSpan={9} className="px-4 py-10 text-center">
                {hasActiveFilters ? (
                  <span className="text-[var(--color-text-muted)]">No projects match your filters.</span>
                ) : (
                  <span className="flex flex-col items-center gap-3">
                    <span className="text-[var(--color-text-muted)]">No projects yet.</span>
                    <Link
                      href="/deals/new"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-3 py-1.5 text-xs font-medium text-[var(--color-text-on-primary)] hover:bg-[var(--color-primary-hover)] transition-colors"
                    >
                      Create your first project
                    </Link>
                  </span>
                )}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>

      {pageCount > 1 && (
        <div className="flex items-center justify-between gap-3 p-4 border-t border-[var(--color-border)]">
          <span className="text-xs text-[var(--color-text-muted)]">
            Page {page} of {pageCount}
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => goToPage(page - 1)}
              disabled={page <= 1}
              className="flex items-center gap-1 h-8 px-2.5 rounded-lg border border-[var(--color-border)] text-xs text-[var(--color-text-muted)] hover:bg-[var(--color-bg-hover)] disabled:opacity-30 disabled:pointer-events-none transition-colors"
            >
              <ChevronLeft className="h-3.5 w-3.5" /> Prev
            </button>
            <button
              onClick={() => goToPage(page + 1)}
              disabled={page >= pageCount}
              className="flex items-center gap-1 h-8 px-2.5 rounded-lg border border-[var(--color-border)] text-xs text-[var(--color-text-muted)] hover:bg-[var(--color-bg-hover)] disabled:opacity-30 disabled:pointer-events-none transition-colors"
            >
              Next <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    {quoteViewDialog && (
      <QuotationViewDialog
        open
        onOpenChange={(open) => { if (!open) setQuoteViewDialog(null) }}
        quotationId={quoteViewDialog}
      />
    )}
    </Card>
  )
}

function BulkActionBar({
  selectedIds,
  owners,
  canAssign,
  onClear,
  onDone,
}: {
  selectedIds: string[]
  owners: UserOption[]
  canAssign: boolean
  onClear: () => void
  onDone: () => void
}) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)

  function run(action: () => Promise<{ error?: string; updated?: number }>) {
    setError(null)
    startTransition(async () => {
      const result = await action()
      if (result.error) setError(result.error)
      else onDone()
    })
  }

  return (
    <div className="flex flex-wrap items-center gap-3 px-4 py-3 bg-[var(--color-primary)]/[0.08] border-b border-[var(--color-primary)]/20">
      <span className="text-sm text-[var(--color-text-main)] font-medium">{selectedIds.length} selected</span>

      <select
        defaultValue=""
        disabled={pending}
        onChange={(e) => {
          if (!e.target.value) return
          run(() => bulkUpdateDealStageAction(selectedIds, e.target.value))
          e.target.value = ''
        }}
        className="h-8 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-hover)] px-2 text-xs text-[var(--color-text-main)] focus:outline-none focus:ring-2 focus:ring-[var(--color-ring)]"
      >
        <option value="" disabled>
          Move to stage…
        </option>
        {DEAL_PIPELINE_STAGES.map((s) => (
          <option key={s.id} value={s.id}>
            {s.label}
          </option>
        ))}
      </select>

      {canAssign && (
        <select
          defaultValue=""
          disabled={pending}
          onChange={(e) => {
            if (!e.target.value) return
            run(() => bulkReassignDealsAction(selectedIds, e.target.value))
            e.target.value = ''
          }}
          className="h-8 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-hover)] px-2 text-xs text-[var(--color-text-main)] focus:outline-none focus:ring-2 focus:ring-[var(--color-ring)]"
        >
          <option value="" disabled>
            Reassign to…
          </option>
          {owners.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      )}

      <Button
        type="button"
        variant="destructive"
        size="sm"
        disabled={pending}
        className="gap-1.5"
        onClick={() => setConfirmOpen(true)}
      >
        <Trash2 className="h-3.5 w-3.5" />
        Delete
      </Button>

      {error && <span className="text-xs text-[var(--color-danger)]">{error}</span>}

      <button
        type="button"
        onClick={onClear}
        disabled={pending}
        className="ml-auto flex items-center gap-1 text-xs text-[var(--color-text-muted)] hover:text-[var(--color-text-main)] transition-colors"
      >
        <X className="h-3.5 w-3.5" /> Clear
      </button>
        <ConfirmDialog
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          title={`Delete ${selectedIds.length} project(s)?`}
          description="This cannot be undone."
          confirmLabel="Delete"
          variant="destructive"
          loading={pending}
          onConfirm={() => run(() => bulkDeleteDealsAction(selectedIds))}
        />
      </div>
  )
}

function SortableHeader({
  label,
  sortKey,
  activeKey,
  dir,
  onClick,
  className,
}: {
  label: string
  sortKey: DealSortKey
  activeKey: DealSortKey
  dir: 'asc' | 'desc'
  onClick: (key: DealSortKey) => void
  className?: string
}) {
  const isActive = sortKey === activeKey
  return (
    <TableHead className={`whitespace-nowrap ${className ?? ''}`}>
      <button onClick={() => onClick(sortKey)} className="flex items-center gap-1 hover:text-[var(--color-text-main)] transition-colors">
        {label}
        <ArrowUpDown className={`h-3 w-3 shrink-0 ${isActive ? 'text-[var(--color-primary)]' : 'text-[var(--color-text-muted)]'}`} />
        {isActive && <span className="sr-only">{dir === 'asc' ? 'ascending' : 'descending'}</span>}
      </button>
    </TableHead>
  )
}
