'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { PageHeader } from '@/components/crm/page-header'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Card, CardContent } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Badge, type BadgeVariant } from '@/components/ui/badge'
import { Search, Download, Columns, ChevronDown, Eye, Pencil, Truck, CheckCircle2, X, FileText, MoreHorizontal, Loader2 } from 'lucide-react'
import { getSampleRequestDisplayId } from '@/lib/sample-request'
import { format } from 'date-fns'
import { toast } from 'sonner'
import { getSampleRequestAction, getSampleRequestsForDealAction, exportSampleRequestsAction, takeUpSampleAction, dispatchSampleAction, markSampleReachedAction, rejectSampleAction, cancelSampleAction, approveSampleRequestAction } from '@/app/samples/actions'

const TABS = [
  { key: '', label: 'All' },
  { key: 'REQUESTED', label: 'Requested' },
  { key: 'PENDING_APPROVAL', label: 'Pending For Approval' },
  { key: 'TEAM_IN_PROCESS', label: 'Sample Team - In Process' },
  { key: 'DISPATCHED', label: 'Dispatched' },
  { key: 'REACHED', label: 'Reached' },
  { key: 'REJECTED', label: 'Rejected' },
  { key: 'CANCELLED', label: 'Cancelled' },
]

const STATUS_VARIANT: Record<string, BadgeVariant> = {
  REQUESTED: 'info',
  PENDING_APPROVAL: 'warning',
  TEAM_IN_PROCESS: 'warning',
  DISPATCHED: 'info',
  REACHED: 'success',
  REJECTED: 'danger',
  CANCELLED: 'neutral',
}

const PER_PAGE_OPTIONS = [10, 25, 50, 100]

const COLUMNS_BY_TAB: Record<string, string[]> = {
  ALL: ['ID', 'Action', 'Requested date', 'Customer', 'Item', 'Status', 'Quantity', 'Contact person'],
  REQUESTED: ['ID', 'Action', 'Requested date', 'Customer', 'Item', 'Quantity', 'Contact person'],
  PENDING_APPROVAL: ['ID', 'Action', 'Requested date', 'Customer', 'Item', 'Quantity', 'Contact person'],
  TEAM_IN_PROCESS: ['ID', 'Action', 'Requested date', 'Customer', 'Item', 'Quantity', 'Contact person'],
  DISPATCHED: ['ID', 'Action', 'Requested date', 'Customer', 'Item', 'Quantity', 'Contact person'],
  REACHED: ['ID', 'Action', 'Requested date', 'Customer', 'Item', 'Quantity', 'Contact person'],
  REJECTED: ['ID', 'Action', 'Project name', 'Customer', 'Sales person', 'Customer location', 'Rejected by', 'Reason'],
  CANCELLED: ['ID', 'Action', 'Requested date', 'Customer', 'Item', 'Quantity', 'Contact person'],
}

const ALL_COLUMNS = new Set(['ID', 'Action', 'Requested date', 'Customer', 'Item', 'Status', 'Quantity', 'Contact person', 'Project name', 'Sales person', 'Customer location', 'Rejected by', 'Reason'])

interface SamplesClientProps {
  pageResult: { requests: any[]; total: number; page: number; pageSize: number; pageCount: number }
  owners: { id: string; name: string }[]
  products: { id: string; name: string }[]
  groups: string[]
  statusCounts: any
  canCreate: boolean
  status: string
  owner: string
  period: 'all' | 'monthly' | 'yearly'
  year: number
  month: number
  product: string
  search: string
  page: number
  pageSize: number
  permissions: string[]
  initialView?: string
}

export function SamplesClient({
  pageResult, owners, products, groups, statusCounts, canCreate, status, owner, period, year, month, product, search, page, pageSize, permissions, initialView,
}: SamplesClientProps) {
  const router = useRouter()
  const [viewId, setViewId] = useState<string | null>(null)
  const [action, setAction] = useState<null | { id: string; type: string }>(null)
  const [actionData, setActionData] = useState<any>(null)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [columns, setColumns] = useState<string[]>(() => {
    if (typeof localStorage === 'undefined') return Array.from(ALL_COLUMNS)
    try { return JSON.parse(localStorage.getItem('samples-columns') || '[]') } catch { return Array.from(ALL_COLUMNS) }
  })
  const [rowsPerPage, setRowsPerPage] = useState(pageSize)
  const [busy, setBusy] = useState(false)
  const [detail, setDetail] = useState<any>(null)

  useEffect(() => {
    try { const stored = localStorage.getItem('samples-columns'); if (stored) setColumns(JSON.parse(stored)) } catch {}
  }, [])

  useEffect(() => {
    if (initialView) openView(initialView)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialView])

  const buildUrl = (overrides: Record<string, string | number | undefined>) => {
    const next = new URLSearchParams()
    const base = { status, owner, period, year, month, product, search, page, pageSize }
    for (const [k, v] of Object.entries({ ...base, ...overrides })) {
      if (v === undefined || v === '' || v === null) continue
      next.set(k, String(v))
    }
    const qs = next.toString()
    return `/samples${qs ? `?${qs}` : ''}`
  }

  const go = (overrides: Record<string, string | number | undefined>) => router.push(buildUrl(overrides))

  const visibleColumns = useMemo(() => {
    const tab = status === '' ? 'ALL' : status
    const def = COLUMNS_BY_TAB[tab] ?? COLUMNS_BY_TAB.ALL
    return def.filter((c) => columns.includes(c))
  }, [status, columns])

  const toggleColumn = (col: string) => {
    setColumns((prev) => {
      const next = prev.includes(col) ? prev.filter((c) => c !== col) : [...prev, col]
      localStorage.setItem('samples-columns', JSON.stringify(next))
      return next
    })
  }

  const openView = async (id: string) => {
    router.replace(buildUrl({ view: id }))
    setViewId(id)
    const res = await getSampleRequestAction(id)
    if (res.success) setDetail(res.data)
    else toast.error(res.error ?? 'Failed to load request')
  }

  const closeView = () => { setViewId(null); setDetail(null) }

  const runAction = async (fn: () => Promise<any>) => {
    setBusy(true)
    try {
      const res = await fn()
      if (!res.success) { toast.error(res.error ?? 'Action failed'); return }
      toast.success('Done')
      router.refresh()
      setAction(null)
      if (viewId) { const r = await getSampleRequestAction(viewId); if (r.success) setDetail(r.data) }
    } finally { setBusy(false) }
  }

  const deny = (msg: string) => toast.error(msg)

  const canManage = permissions.includes('samples.manage') || permissions.includes('samples.approve_product') || permissions.includes('samples.approve_branch')
  const canEdit = permissions.includes('samples.update') || canManage
  const isFinal = (s: string) => s === 'REACHED' || s === 'REJECTED' || s === 'CANCELLED'

  const actionFor = (req: any) => {
    const buttons: { type: string; label: string; icon: any; disabled?: string; cls?: string }[] = [{ type: 'view', label: 'View', icon: Eye }]
    if (!isFinal(req.status)) {
      if ((req.status === 'REQUESTED' || req.status === 'PENDING_APPROVAL') && canEdit) buttons.push({ type: 'edit', label: 'Edit', icon: Pencil })
      if (req.status === 'REQUESTED' && canManage) buttons.push({ type: 'takeup', label: 'Take up', icon: FileText })
      if (req.status === 'TEAM_IN_PROCESS' && canManage) buttons.push({ type: 'dispatch', label: 'Dispatch', icon: Truck })
      if (req.status === 'DISPATCHED' && canManage) buttons.push({ type: 'reached', label: 'Mark reached', icon: CheckCircle2 })
      if (req.status === 'PENDING_APPROVAL' && permissions.includes('samples.approve_product') && !req.productApprovedAt) buttons.push({ type: 'approveProduct', label: 'Approve product', icon: CheckCircle2 })
      if (req.status === 'PENDING_APPROVAL' && permissions.includes('samples.approve_branch') && req.productApprovedAt && !req.branchApprovedAt) buttons.push({ type: 'approveBranch', label: 'Approve branch', icon: CheckCircle2 })
      if ((req.status === 'REQUESTED' || req.status === 'PENDING_APPROVAL' || req.status === 'TEAM_IN_PROCESS') && canManage) buttons.push({ type: 'reject', label: 'Reject', icon: X, cls: 'text-red-600' })
      if ((req.status === 'PENDING_APPROVAL' || req.status === 'REQUESTED' || req.status === 'TEAM_IN_PROCESS') && canManage) buttons.push({ type: 'cancel', label: 'Cancel', icon: X, cls: 'text-red-600' })
    }
    return buttons
  }

  const renderRow = (req: any) => {
    const buttons = actionFor(req)
    return (
      <TableRow key={req.id} className="cursor-pointer" onClick={() => openView(req.id)}>
        <TableCell className="font-medium">{getSampleRequestDisplayId(req.number)}</TableCell>
        <TableCell onClick={(e) => e.stopPropagation()}>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="View" title="View" onClick={() => openView(req.id)}><Eye className="h-4 w-4" /></Button>
            {buttons.filter((b) => b.type === 'edit').map((b) => (
              <Button key={b.type} variant="ghost" size="icon" className="h-7 w-7" aria-label={b.label} title={b.label} onClick={() => setAction({ id: req.id, type: b.type })}><Pencil className="h-4 w-4" /></Button>
            ))}
            {buttons.filter((b) => ['takeup', 'dispatch', 'reached', 'reject', 'cancel', 'approveProduct', 'approveBranch'].includes(b.type)).map((b) => (
              <Button key={b.type} variant="ghost" size="icon" className="h-7 w-7" aria-label={b.label} title={b.label} onClick={() => setAction({ id: req.id, type: b.type })}><b.icon className="h-4 w-4" /></Button>
            ))}
          </div>
        </TableCell>
        <TableCell>{format(new Date(req.requestedDate), 'dd/MM/yyyy')}</TableCell>
        <TableCell>{req.customerName}</TableCell>
        <TableCell>{req.items?.[0]?.productName ?? '-'}</TableCell>
        <TableCell>{req.items ? req.items.reduce((s: number, i: any) => s + Number(i.quantity), 0) : 0}</TableCell>
        {!['REJECTED'].includes(req.status) && <TableCell><Badge variant={STATUS_VARIANT[req.status] ?? 'neutral'}>{req.status.replace(/_/g, ' ')}</Badge></TableCell>}
        {['REQUESTED', 'PENDING_APPROVAL', 'TEAM_IN_PROCESS', 'DISPATCHED', 'REACHED', 'CANCELLED'].includes(req.status) && <TableCell>{req.contactName ?? '-'}</TableCell>}
        {req.status === 'REJECTED' && <><TableCell>{req.deal?.name ?? '-'}</TableCell><TableCell>{req.requestedBy?.name ?? '-'}</TableCell><TableCell>{req.customerLocation ?? '-'}</TableCell><TableCell>{req.rejectedByName ? `${req.rejectedByName} (${req.rejectedByRole ?? ''})` : '-'}</TableCell><TableCell>{req.rejectedReason ?? '-'}</TableCell></>}
      </TableRow>
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Sample Request"
        subtitle="Manage sample requests through approval, dispatch and reach"
        action={canCreate ? (
          <Button asChild><a href="/samples/new"><FileText className="h-4 w-4 mr-2" />New sample request</a></Button>
        ) : undefined}
      />

      <div className="flex gap-2 overflow-x-auto pb-2">
        {TABS.map((t) => {
          const key = t.key === '' ? 'ALL' : t.key
          const count = t.key === '' ? statusCounts.total : statusCounts[t.key] ?? 0
          return (
            <button key={t.label} onClick={() => go({ status: t.key, page: 1 })}
              className={`whitespace-nowrap flex items-center gap-2 px-4 py-2 rounded-md text-sm ${status === t.key ? 'bg-[var(--color-primary)] text-white' : 'bg-[var(--color-bg-hover)] text-[var(--color-text-main)]'}`}>
              {t.label}<span className="text-xs opacity-80">({count})</span>
            </button>
          )
        })}
      </div>

      <Card>
        <CardContent className="p-4">
          <div className="flex flex-wrap gap-3 items-end">
            <div className="min-w-[180px] flex-1">
              <label className="text-xs text-muted-foreground">Search</label>
              <div className="relative">
                <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input value={search} onChange={(e) => go({ search: e.target.value, page: 1 })} placeholder="Search..." className="pl-8 mt-1" />
              </div>
            </div>
            <div className="min-w-[160px]">
              <label className="text-xs text-muted-foreground">Owner</label>
              <Select value={owner} onValueChange={(v) => go({ owner: v, page: 1 })}>
                <SelectTrigger className="mt-1"><SelectValue placeholder="All owners" /></SelectTrigger>
                <SelectContent><SelectItem value="">All owners</SelectItem>{owners.map((o) => <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="min-w-[180px]">
              <label className="text-xs text-muted-foreground">Group name</label>
              <Select value={product} onValueChange={(v) => go({ product: v, page: 1 })}>
                <SelectTrigger className="mt-1"><SelectValue placeholder="All groups" /></SelectTrigger>
                <SelectContent><SelectItem value="">All groups</SelectItem>{groups.map((g) => <SelectItem key={g} value={g}>{g}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="min-w-[160px]">
              <label className="text-xs text-muted-foreground">Product</label>
              <Select value={product} onValueChange={(v) => go({ product: v, page: 1 })}>
                <SelectTrigger className="mt-1"><SelectValue placeholder="All products" /></SelectTrigger>
                <SelectContent><SelectItem value="">All products</SelectItem>{products.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="min-w-[120px]">
              <label className="text-xs text-muted-foreground">Period</label>
              <Select value={period} onValueChange={(v: any) => go({ period: v, page: 1 })}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="all">All</SelectItem><SelectItem value="monthly">Monthly</SelectItem><SelectItem value="yearly">Yearly</SelectItem></SelectContent>
              </Select>
            </div>
            <div className="min-w-[90px]">
              <label className="text-xs text-muted-foreground">Year</label>
              <Input type="number" value={year} onChange={(e) => go({ year: Number(e.target.value), page: 1 })} className="mt-1" />
            </div>
            <div className="min-w-[90px]">
              <label className="text-xs text-muted-foreground">Month</label>
              <Input type="number" min={1} max={12} value={month} onChange={(e) => go({ month: Number(e.target.value), page: 1 })} className="mt-1" />
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => {
                const cols = ALL_COLUMNS
                setColumns(Array.from(cols)); localStorage.setItem('samples-columns', JSON.stringify(Array.from(cols)))
              }}><Columns className="h-4 w-4 mr-2" />Columns</Button>
              <Button variant="outline" onClick={async () => {
                const res = await exportSampleRequestsAction({ status, owner, period, year, month, product, search, page: 1, pageSize: rowsPerPage })
                if (!res.success || !res.csv) { toast.error(res.error ?? 'Export failed'); return }
                const blob = new Blob([res.csv], { type: 'text/csv' })
                const url = URL.createObjectURL(blob)
                const a = document.createElement('a'); a.href = url; a.download = 'samples.csv'; a.click(); URL.revokeObjectURL(url)
              }}><Download className="h-4 w-4 mr-2" />Export</Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>{((page - 1) * rowsPerPage) + 1}-{Math.min(page * rowsPerPage, pageResult.total)} of {pageResult.total}</span>
        <div className="flex items-center gap-2">
          Rows per page
          <Select value={String(rowsPerPage)} onValueChange={(v) => { setRowsPerPage(Number(v)); go({ pageSize: Number(v), page: 1 }) }}>
            <SelectTrigger className="w-20"><SelectValue /></SelectTrigger>
            <SelectContent>{PER_PAGE_OPTIONS.map((n) => <SelectItem key={n} value={String(n)}>{n}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                {visibleColumns.includes('ID') && <TableHead>ID</TableHead>}
                {visibleColumns.includes('Action') && <TableHead>Action</TableHead>}
                {visibleColumns.includes('Requested date') && <TableHead>Requested date</TableHead>}
                {visibleColumns.includes('Customer') && <TableHead>Customer</TableHead>}
                {visibleColumns.includes('Item') && <TableHead>Item</TableHead>}
                {visibleColumns.includes('Status') && <TableHead>Status</TableHead>}
                {visibleColumns.includes('Quantity') && <TableHead>Quantity</TableHead>}
                {visibleColumns.includes('Contact person') && <TableHead>Contact person</TableHead>}
                {visibleColumns.includes('Project name') && <TableHead>Project name</TableHead>}
                {visibleColumns.includes('Sales person') && <TableHead>Sales person</TableHead>}
                {visibleColumns.includes('Customer location') && <TableHead>Customer location</TableHead>}
                {visibleColumns.includes('Rejected by') && <TableHead>Rejected by</TableHead>}
                {visibleColumns.includes('Reason') && <TableHead>Reason</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {pageResult.requests.length === 0 && (
                <TableRow><TableCell colSpan={12} className="text-center py-8 text-muted-foreground">No matching records found</TableCell></TableRow>
              )}
              {pageResult.requests.map((req) => (
                <>{renderRow(req)}
                  <TableRow key={`exp-${req.id}`}>
                    <TableCell colSpan={12} className="bg-muted/30">
                      <div className="text-sm space-y-1">
                        <p><strong>Items:</strong> {req.items?.map((i: any) => `${i.productName} x${i.quantity} ${i.uom}`).join(', ') || 'None'}</p>
                        {req.instructions && <p><strong>Instructions:</strong> {req.instructions}</p>}
                        {req.docketNo && <p><strong>Dispatch:</strong> {req.docketNo} / {req.courierName} / {req.transportMode}</p>}
                        <p><strong>Timeline:</strong> {(req.events ?? []).map((e: any) => `${e.actorName}: ${e.toStatus}`).join(' → ') || 'None'}</p>
                      </div>
                    </TableCell>
                  </TableRow>
                </>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <div className="flex items-center justify-center gap-2">
        <Button variant="outline" disabled={page <= 1} onClick={() => go({ page: page - 1 })}>Previous</Button>
        {Array.from({ length: Math.min(5, pageResult.pageCount) }, (_, i) => {
          const p = Math.min(pageResult.pageCount, Math.max(1, page - 2 + i))
          return <Button key={p} variant={p === page ? 'default' : 'outline'} size="sm" onClick={() => go({ page: p })}>{p}</Button>
        })}
        <Button variant="outline" disabled={page >= pageResult.pageCount} onClick={() => go({ page: page + 1 })}>Next</Button>
      </div>

      {viewId && (
        <ViewModal id={viewId} detail={detail} onClose={closeView} onChanged={() => router.refresh()} permissions={permissions} onOpenAction={(a: { id: string; type: string }) => setAction(a)} />
      )}

      {action && (
        <ActionDialog
          requestId={action.id}
          type={action.type}
          onClose={() => setAction(null)}
          onDone={() => router.refresh()}
          permissions={permissions}
        />
      )}
    </div>
  )
}

function ViewModal({ id, detail, onClose, onChanged, permissions, onOpenAction }: any) {
  const router = useRouter()
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 bg-black/50 overflow-y-auto" onClick={onClose}>
      <div className="w-full max-w-4xl bg-[var(--color-bg-card)] rounded-xl border shadow-xl my-8" onClick={(e) => e.stopPropagation()}>
        <div className="p-6 border-b flex items-start justify-between">
          <div>
            <div className="text-xs text-muted-foreground">SAMPLE OUTWARD PROCESS</div>
            <h2 className="text-xl font-semibold">Sample Request #{detail ? getSampleRequestDisplayId(detail.number) : id}</h2>
            <Badge variant={STATUS_VARIANT[detail?.status] ?? 'neutral'} className="mt-1">{detail?.status ?? ''}</Badge>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => detail && router.push(`/deals/${detail.dealId}`)}>Open project</Button>
            <Button variant="outline" onClick={() => window.print()}>Print</Button>
            <Button variant="ghost" onClick={onClose}>Close</Button>
          </div>
        </div>
        <div className="p-6 space-y-6">
          {detail && (
            <>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
                <div><div className="text-xs text-muted-foreground">Request ID</div><div>{getSampleRequestDisplayId(detail.number)}</div></div>
                <div><div className="text-xs text-muted-foreground">Customer name</div><div>{detail.customerName}</div></div>
                <div><div className="text-xs text-muted-foreground">Location</div><div>{detail.customerLocation ?? '-'}</div></div>
                <div><div className="text-xs text-muted-foreground">Sales person</div><div>{detail.requestedBy?.name ?? '-'}</div></div>
                <div><div className="text-xs text-muted-foreground">Contact person</div><div>{detail.contactName ?? '-'}</div></div>
                <div><div className="text-xs text-muted-foreground">Created by</div><div>{detail.requestedBy?.name ?? '-'}</div></div>
                <div><div className="text-xs text-muted-foreground">Requested date</div><div>{detail.requestedDate ? format(new Date(detail.requestedDate), 'dd/MM/yyyy') : '-'}</div></div>
                <div><div className="text-xs text-muted-foreground">Expected delivery</div><div>{detail.expectedDeliveryDate ? format(new Date(detail.expectedDeliveryDate), 'dd/MM/yyyy') : '-'}</div></div>
                <div><div className="text-xs text-muted-foreground">Created at</div><div>{detail.createdAt ? format(new Date(detail.createdAt), 'dd/MM/yyyy HH:mm') : '-'}</div></div>
              </div>
              {detail.instructions && <div><div className="text-xs text-muted-foreground">Instructions</div><p>{detail.instructions}</p></div>}
              <table className="w-full text-sm border">
                <thead className="bg-muted"><tr><th className="p-2 text-left">SNo</th><th className="p-2 text-left">Product</th><th className="p-2 text-left">Supplier group</th><th className="p-2 text-left">Quantity</th><th className="p-2 text-left">UOM</th><th className="p-2 text-left">No. of batch</th><th className="p-2 text-left">Price</th><th className="p-2 text-left">Amount</th></tr></thead>
                <tbody>{detail.items?.map((i: any, idx: number) => (
                  <tr key={i.id}><td className="p-2">{idx + 1}</td><td className="p-2">{i.productName}</td><td className="p-2">{i.supplierGroup ?? '-'}</td><td className="p-2">{i.quantity}</td><td className="p-2">{i.uom}</td><td className="p-2">{i.batchCount}</td><td className="p-2">{i.price ?? '-'}</td><td className="p-2">{i.amount ?? '-'}</td></tr>
                ))}</tbody>
              </table>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                <div><div className="text-xs text-muted-foreground">Docket no</div><div>{detail.docketNo ?? '-'}</div></div>
                <div><div className="text-xs text-muted-foreground">Courier</div><div>{detail.courierName ?? '-'}</div></div>
                <div><div className="text-xs text-muted-foreground">Mode of transport</div><div>{detail.transportMode ?? '-'}</div></div>
                <div><div className="text-xs text-muted-foreground">Dispatched by</div><div>{detail.dispatchedBy?.name ?? '-'}</div></div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground mb-1">Timeline</div>
                <ul className="space-y-1 text-sm">{(detail.events ?? []).map((e: any, i: number) => (
                  <li key={e.id}>{format(new Date(e.createdAt), 'dd/MM/yyyy HH:mm')} — {e.actorName}: {e.fromStatus ?? '—'} → {e.toStatus} {e.note ? `(${e.note})` : ''}</li>
                ))}</ul>
              </div>
            </>
          )}
        </div>
        <div className="p-4 border-t flex justify-end gap-2">
          {detail && !['REACHED', 'REJECTED', 'CANCELLED'].includes(detail.status) && (
            <>
              {detail.status === 'REQUESTED' && permissions.includes('samples.manage') && <Button onClick={() => onOpenAction({ id: detail.id, type: 'takeup' })}>Take up</Button>}
              {detail.status === 'TEAM_IN_PROCESS' && permissions.includes('samples.manage') && <Button onClick={() => onOpenAction({ id: detail.id, type: 'dispatch' })}>Dispatch</Button>}
              {detail.status === 'DISPATCHED' && permissions.includes('samples.manage') && <Button onClick={() => onOpenAction({ id: detail.id, type: 'reached' })}>Mark reached</Button>}
              {detail.status === 'PENDING_APPROVAL' && permissions.includes('samples.approve_product') && !detail.productApprovedAt && <Button onClick={() => onOpenAction({ id: detail.id, type: 'approveProduct' })}>Approve (product)</Button>}
              {detail.status === 'PENDING_APPROVAL' && permissions.includes('samples.approve_branch') && detail.productApprovedAt && !detail.branchApprovedAt && <Button onClick={() => onOpenAction({ id: detail.id, type: 'approveBranch' })}>Approve (branch)</Button>}
              {['REQUESTED', 'PENDING_APPROVAL', 'TEAM_IN_PROCESS'].includes(detail.status) && permissions.includes('samples.manage') && <Button variant="destructive" onClick={() => onOpenAction({ id: detail.id, type: 'cancel' })}>Cancel</Button>}
            </>
          )}
        </div>
      </div>
    </div>
  )
}

function ActionDialog({ requestId, type, onClose, onDone, permissions }: any) {
  const [reason, setReason] = useState('')
  const [docket, setDocket] = useState('')
  const [courier, setCourier] = useState('')
  const [mode, setMode] = useState('ROAD')
  const [date, setDate] = useState(new Date().toISOString().split('T')[0])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    setError(null)
    setBusy(true)
    try {
      let res: any
      switch (type) {
        case 'takeup': res = await takeUpSampleAction(requestId); break
        case 'dispatch': res = await dispatchSampleAction(requestId, { docketNo: docket, courierName: courier, transportMode: mode, dispatchedAt: new Date(date) }); break
        case 'reached': res = await markSampleReachedAction(requestId); break
        case 'reject': res = await rejectSampleAction(requestId, reason); break
        case 'cancel': res = await cancelSampleAction(requestId, reason); break
        case 'approveProduct': res = await approveSampleRequestAction(requestId, 'product', reason); break
        case 'approveBranch': res = await approveSampleRequestAction(requestId, 'branch', reason); break
        default: res = { success: false, error: 'Unknown action' }
      }
      if (!res.success) { setError(res.error ?? 'Action failed'); toast.error(res.error ?? 'Action failed'); return }
      toast.success('Done'); onDone(); onClose()
    } catch (e) { setError(e instanceof Error ? e.message : 'Action failed') }
    finally { setBusy(false) }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50" onClick={onClose}>
      <div className="w-full max-w-md bg-[var(--color-bg-card)] rounded-xl border shadow-xl p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
        <h3 className="font-semibold">{type === 'takeup' ? 'Take up' : type === 'dispatch' ? 'Dispatch' : type === 'reached' ? 'Mark reached' : type === 'reject' ? 'Reject' : type === 'cancel' ? 'Cancel' : type === 'approveProduct' ? 'Approve (product)' : 'Approve (branch)'}</h3>
        {type === 'dispatch' && (
          <>
            <div><label className="text-xs">Docket number</label><Input value={docket} onChange={(e) => setDocket(e.target.value)} /></div>
            <div><label className="text-xs">Courier name</label><Input value={courier} onChange={(e) => setCourier(e.target.value)} /></div>
            <div><label className="text-xs">Transport mode</label><Select value={mode} onValueChange={setMode}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="ROAD">Road</SelectItem><SelectItem value="AIR">Air</SelectItem><SelectItem value="RAIL">Rail</SelectItem><SelectItem value="SELF">Self delivery</SelectItem></SelectContent></Select></div>
            <div><label className="text-xs">Dispatched date</label><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
          </>
        )}
        {(type === 'reject' || type === 'cancel' || type === 'approveProduct' || type === 'approveBranch') && (
          <div><label className="text-xs">{type.startsWith('approve') ? 'Comment (optional)' : 'Reason *'}</label><textarea value={reason} onChange={(e) => setReason(e.target.value)} className="w-full border rounded p-2" rows={3} /></div>
        )}
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button onClick={submit} disabled={busy}>{busy ? 'Saving...' : 'Confirm'}</Button>
        </div>
      </div>
    </div>
  )
}