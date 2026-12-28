'use client'

import { Fragment, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { PageHeader } from '@/components/crm/page-header'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Card, CardContent } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Badge, type BadgeVariant } from '@/components/ui/badge'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  DropdownMenuCheckboxItem,
} from '@/components/ui/dropdown-menu'
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Columns,
  Download,
  Eye,
  FileText,
  Mail,
  MoreHorizontal,
  Pencil,
  Search,
  Truck,
  X,
} from 'lucide-react'
import { getSampleRequestDisplayId } from '@/lib/sample-request'
import { format } from 'date-fns'
import { toast } from 'sonner'
import {
  cancelSampleAction,
  dispatchSampleAction,
  exportSampleRequestsAction,
  getSampleRequestAction,
  markSampleReachedAction,
  rejectSampleAction,
  takeUpSampleAction,
  changeSampleDispatchDateAction,
  resendTakeUpMailAction,
  resendDispatchDateChangeMailAction,
  sendForApprovalAction,
} from '@/app/samples/actions'
import { getDispatchDuration, toDateOnlyString, todayInIndia } from '@/lib/sample-request-dates'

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

const STATUS_LABELS: Record<string, string> = {
  REQUESTED: 'Requested',
  PENDING_APPROVAL: 'Pending approval',
  TEAM_IN_PROCESS: 'Sample team - in process',
  DISPATCHED: 'Dispatched',
  REACHED: 'Reached',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
}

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

const TABLE_COLUMNS = ['ID', 'Customer', 'Items', 'Quantity', 'Requested date', 'Est. dispatch', 'Sales person', 'Status', 'Actions'] as const
type Column = (typeof TABLE_COLUMNS)[number]
const TOGGLE_COLUMNS = TABLE_COLUMNS.filter((column) => column !== 'Status' && column !== 'Actions') as Column[]
const DEFAULT_COLUMNS: Column[] = [...TOGGLE_COLUMNS]
const STORAGE_KEY = 'samples-columns-v2'

function isApprovalStaleRequest(request: any): boolean {
  return Boolean(request.approvalSentAt)
    && !request.approvalDecisionAt
    && (!request.approvalContentUpdatedAt || new Date(request.updatedAt) > new Date(request.approvalContentUpdatedAt))
}

function formatDispatchDate(value: string | Date | null | undefined): string {
  if (!value) return 'Not set'
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return 'Not set'
  const dateOnly = toDateOnlyString(date)
  return format(new Date(`${dateOnly}T00:00:00Z`), 'dd/MM/yyyy')
}

function getDispatchInfo(value: string | Date | null | undefined, status: string) {
  if (!value) return { text: 'Not set', overdue: false }
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return { text: 'Not set', overdue: false }
  const dateOnly = toDateOnlyString(date)
  const duration = getDispatchDuration(dateOnly, todayInIndia())
  const finalStatuses = ['DISPATCHED', 'REACHED', 'REJECTED', 'CANCELLED']
  return { text: dateOnly, label: duration.label, overdue: duration.days < 0 && !finalStatuses.includes(status) }
}

interface SamplesClientProps {
  pageResult: { requests: any[]; total: number; page: number; pageSize: number; pageCount: number }
  owners: { id: string; name: string }[]
  products: { id: string; name: string }[]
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
  pageResult, owners, products, statusCounts, canCreate, status, owner, period, year, month, product, search, page, pageSize, permissions, initialView,
}: SamplesClientProps) {
  const router = useRouter()
  const [viewId, setViewId] = useState<string | null>(null)
  const [detail, setDetail] = useState<any>(null)
  const [action, setAction] = useState<null | { id: string; type: string; request?: any }>(null)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [sendApprovalTarget, setSendApprovalTarget] = useState<any>(null)
  const [columnsOpen, setColumnsOpen] = useState(false)
  const [columns, setColumns] = useState<Column[]>(() => {
    if (typeof localStorage === 'undefined') return DEFAULT_COLUMNS
    try {
      const stored = localStorage.getItem(STORAGE_KEY)
      if (!stored) return DEFAULT_COLUMNS
      const parsed = JSON.parse(stored)
      if (!Array.isArray(parsed)) return DEFAULT_COLUMNS
      const valid = parsed.filter((column): column is Column => (TABLE_COLUMNS as readonly string[]).includes(column))
      if (valid.length === 0) return DEFAULT_COLUMNS
      return valid
    } catch {
      return DEFAULT_COLUMNS
    }
  })
  const [rowsPerPage, setRowsPerPage] = useState(pageSize)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    setLoading(false)
  }, [])

  useEffect(() => {
    const refresh = () => router.refresh()
    const onFocus = () => refresh()
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') refresh()
    }

    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisibilityChange)
    const interval = window.setInterval(refresh, 30_000)

    return () => {
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.clearInterval(interval)
    }
  }, [router])

  useEffect(() => {
    if (initialView) openView(initialView)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialView])

  const buildUrl = (overrides: Record<string, string | number | undefined>) => {
    const next = new URLSearchParams()
    const base = { status, owner, period, year, month, product, search, page, pageSize }
    for (const [key, value] of Object.entries({ ...base, ...overrides })) {
      if (value === undefined || value === '' || value === null) continue
      next.set(key, String(value))
    }
    const qs = next.toString()
    return `/samples${qs ? `?${qs}` : ''}`
  }

  const go = (overrides: Record<string, string | number | undefined>) => router.push(buildUrl(overrides))

  const visibleColumns = useMemo(() => {
    return TABLE_COLUMNS.filter((column) => column === 'Status' || column === 'Actions' || columns.includes(column))
  }, [columns])

  const toggleColumn = (column: Column) => {
    setColumns((prev) => {
      const next = prev.includes(column) ? prev.filter((item) => item !== column) : [...prev, column]
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      return next
    })
  }

  const resetColumns = () => {
    setColumns(DEFAULT_COLUMNS)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(DEFAULT_COLUMNS))
  }

  const openView = async (id: string) => {
    router.replace(buildUrl({ view: id }))
    setViewId(id)
    setExpandedId(null)
    const res = await getSampleRequestAction(id)
    if (res.success) setDetail(res.data)
    else toast.error(res.error ?? 'Failed to load request')
  }

  const closeView = () => {
    setViewId(null)
    setDetail(null)
  }

  const reloadDetail = async () => {
    if (!viewId) return
    const res = await getSampleRequestAction(viewId)
    if (res.success) setDetail(res.data)
    else toast.error(res.error ?? 'Failed to load request')
  }

  const runAction = async (fn: () => Promise<any>) => {
    setBusy(true)
    try {
      const res = await fn()
      if (!res.success) {
        toast.error(res.error ?? 'Action failed')
        return
      }
      toast.success(res.warning ? res.warning : 'Done')
      router.refresh()
      setAction(null)
      if (viewId) await reloadDetail()
    } finally {
      setBusy(false)
    }
  }

  const canManage = permissions.includes('samples.manage') || permissions.includes('samples.update')
  const canManageRequests = permissions.includes('samples.manage')
  const canEdit = permissions.includes('samples.update') || permissions.includes('samples.manage')
  const canSend = (request: any) =>
    (request.status === 'PENDING_APPROVAL' || request.status === 'REQUESTED')
    && !request.approvalDecisionAt
    && (permissions.includes('samples.manage') || permissions.includes('samples.update') || permissions.includes('samples.create'))
  const isEditable = (request: any) =>
    (request.status === 'REQUESTED' || request.status === 'PENDING_APPROVAL') && canEdit
  const isFinal = (status: string) => status === 'REACHED' || status === 'REJECTED' || status === 'CANCELLED'

  const isStale = (request: any) => isApprovalStaleRequest(request)

  const dropdownActions = (request: any) => {
    const items: { type: string; label: string; icon: any; destructive?: boolean }[] = []
    if (isEditable(request)) items.push({ type: 'edit', label: 'Edit', icon: Pencil })
    if (request.status === 'REQUESTED' && canManageRequests) items.push({ type: 'takeup', label: 'Take up', icon: FileText })
    if (request.status === 'TEAM_IN_PROCESS' && canManageRequests) items.push({ type: 'change-date', label: request.estimatedDispatchDate ? 'Change date' : 'Add date', icon: CalendarDays })
    if (request.status === 'TEAM_IN_PROCESS' && canManage) items.push({ type: 'dispatch', label: 'Dispatch', icon: Truck })
    if (request.status === 'DISPATCHED' && canManage) items.push({ type: 'reached', label: 'Mark reached', icon: CheckCircle2 })
    if ((request.status === 'REQUESTED' || request.status === 'PENDING_APPROVAL' || request.status === 'TEAM_IN_PROCESS') && canManage) {
      items.push({ type: 'reject', label: 'Reject', icon: X, destructive: true })
      items.push({ type: 'cancel', label: 'Cancel', icon: X, destructive: true })
    }
    return items
  }

  const renderActions = (request: any) => {
    const items = dropdownActions(request)
    return (
      <div className="flex items-center justify-end gap-1" onClick={(event) => event.stopPropagation()}>
        {canSend(request) && (
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            title={request.approvalSentAt ? 'Resend approval mail' : 'Send for approval'}
            aria-label={request.approvalSentAt ? 'Resend approval mail' : 'Send for approval'}
            onClick={() => setSendApprovalTarget(request)}
          >
            <Mail className="h-4 w-4" />
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          title="View request"
          aria-label="View request"
          onClick={() => openView(request.id)}
        >
          <Eye className="h-4 w-4" />
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="h-8 w-8" title="More actions" aria-label="More actions">
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {items.map((item) => (
              <DropdownMenuItem
                key={item.type}
                className={item.destructive ? 'text-red-600' : undefined}
                onClick={() => setAction({ id: request.id, type: item.type })}
              >
                <item.icon className="mr-2 h-4 w-4" />
                {item.label}
              </DropdownMenuItem>
            ))}
            {items.length > 0 && <DropdownMenuSeparator />}
            <DropdownMenuItem onClick={() => openView(request.id)}>
              <Eye className="mr-2 h-4 w-4" />
              View details
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    )
  }

  const cellContent = (column: Column, request: any) => {
    switch (column) {
      case 'ID':
        return (
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              title={expandedId === request.id ? 'Collapse details' : 'Expand details'}
              aria-label={expandedId === request.id ? 'Collapse details' : 'Expand details'}
              onClick={(event) => {
                event.stopPropagation()
                setExpandedId((current) => (current === request.id ? null : request.id))
              }}
            >
              {expandedId === request.id ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            </Button>
            <span className="font-medium">{getSampleRequestDisplayId(request.number)}</span>
          </div>
        )
      case 'Customer':
        return (
          <div>
            <div className="font-medium">{request.customerName}</div>
            <div className="text-xs text-muted-foreground">{request.customerLocation || '-'}</div>
          </div>
        )
      case 'Items': {
        const items = request.items ?? []
        const first = items[0]
        return (
          <div>
            <div>{first ? first.productName : '-'}</div>
            {items.length > 1 && <div className="text-xs text-muted-foreground">+{items.length - 1} more</div>}
          </div>
        )
      }
      case 'Quantity': {
        const items = request.items ?? []
        const total = items.reduce((sum: number, item: any) => sum + Number(item.quantity), 0)
        return <>{items.length > 0 ? `${total} ${items[0].uom}` : '-'}</>
      }
      case 'Requested date':
        return <>{format(new Date(request.requestedDate), 'dd/MM/yyyy')}</>
      case 'Est. dispatch': {
        const info = getDispatchInfo(request.estimatedDispatchDate, request.status)
        return (
          <div>
            <div>{formatDispatchDate(request.estimatedDispatchDate)}</div>
            {request.estimatedDispatchDate && (
              <div className={info.overdue ? 'text-xs text-red-600' : 'text-xs text-muted-foreground'}>{info.label}</div>
            )}
            {request.status === 'TEAM_IN_PROCESS' && canManageRequests && (
              <button
                type="button"
                className="mt-1 text-xs font-medium text-primary hover:underline"
                onClick={(event) => {
                  event.stopPropagation()
                  setAction({ id: request.id, type: 'change-date', request })
                }}
              >
                {request.estimatedDispatchDate ? 'Change' : 'Add'}
              </button>
            )}
          </div>
        )
      }
      case 'Sales person':
        return <>{request.requestedBy?.name ?? '-'}</>
      case 'Status':
        return (
          <div>
            <Badge variant={STATUS_VARIANT[request.status] ?? 'neutral'}>
              {STATUS_LABELS[request.status] ?? request.status}
            </Badge>
            <div className="mt-1 text-xs text-muted-foreground">
              {request.approvalSentAt ? 'Sent to manager' : 'Not sent'}
            </div>
          </div>
        )
      case 'Actions':
        return <div className="flex justify-end">{renderActions(request)}</div>
      default:
        return null
    }
  }

  const renderExpandedDetails = (request: any) => {
    const items = request.items ?? []
    const total = items.reduce((sum: number, item: any) => sum + Number(item.amount ?? 0), 0)
    return (
      <div className="space-y-4 p-4 text-sm">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <div className="mb-2 font-semibold">Items</div>
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-muted-foreground">
                  <th className="py-1 pr-2">Product</th>
                  <th className="py-1 pr-2">Qty</th>
                  <th className="py-1 pr-2">UOM</th>
                  <th className="py-1 pr-2">Batches</th>
                  <th className="py-1 pr-2">Price</th>
                  <th className="py-1">Amount</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item: any) => (
                  <tr key={item.id} className="border-t">
                    <td className="py-1 pr-2">{item.productName}</td>
                    <td className="py-1 pr-2">{item.quantity}</td>
                    <td className="py-1 pr-2">{item.uom}</td>
                    <td className="py-1 pr-2">{item.batchCount}</td>
                    <td className="py-1 pr-2">{item.price ?? '-'}</td>
                    <td className="py-1">{item.amount ?? '-'}</td>
                  </tr>
                ))}
                {items.length > 0 && (
                  <tr className="border-t font-medium">
                    <td className="py-1 pr-2" colSpan={5}>Total</td>
                    <td className="py-1">{total}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="space-y-2">
            <div><span className="text-muted-foreground">Instructions: </span>{request.instructions || '-'}</div>
            <div><span className="text-muted-foreground">Delivery address: </span>{request.deliveryAddress || '-'}</div>
            {request.projectQuantity != null && <div><span className="text-muted-foreground">Project quantity: </span>{request.projectQuantity}</div>}
            {request.projectPrice != null && <div><span className="text-muted-foreground">Project price: </span>{request.projectPrice}</div>}
            {request.estimatedDispatchDate && (
              <div><span className="text-muted-foreground">Est. dispatch: </span>{formatDispatchDate(request.estimatedDispatchDate)} · {getDispatchInfo(request.estimatedDispatchDate, request.status).label}</div>
            )}
            {request.docketNo && (
              <div>
                <span className="text-muted-foreground">Dispatch: </span>
                {request.docketNo} / {request.courierName ?? '-'} / {request.transportMode ?? '-'}
                {request.dispatchedAt ? ` / ${format(new Date(request.dispatchedAt), 'dd/MM/yyyy HH:mm')}` : ''}
              </div>
            )}
          </div>
        </div>

        <div className="rounded-md border p-3">
          <div className="mb-1 font-semibold">Approval</div>
          <div>Manager: {request.managerEmail ?? '-'}</div>
          <div>Status: {request.approvalSentAt ? `Sent ${format(new Date(request.approvalSentAt), 'dd/MM/yyyy HH:mm')}` : 'Not sent'}</div>
          {request.approvalTokenExpiresAt && <div>Expires: {format(new Date(request.approvalTokenExpiresAt), 'dd/MM/yyyy HH:mm')}</div>}
          {request.approvalDecisionAt
            ? <div>Decided: {format(new Date(request.approvalDecisionAt), 'dd/MM/yyyy HH:mm')}{request.approvedByName ? ` by ${request.approvedByName}` : ''}</div>
            : isStale(request)
              ? <div className="text-red-600">Edited after sending — resend the approval mail before deciding.</div>
              : null}
        </div>

        <div>
          <div className="mb-1 font-semibold">Timeline</div>
          <ul className="space-y-1 text-xs">
            {(request.events ?? []).map((event: any) => (
              <li key={event.id}>
                {format(new Date(event.createdAt), 'dd/MM/yyyy HH:mm')} — {event.actorName}: {event.fromStatus ?? '—'} → {event.toStatus}
                {event.note ? ` (${event.note})` : ''}
              </li>
            ))}
          </ul>
        </div>

        <div className="flex flex-wrap gap-2">
          {canSend(request) && (
            <Button size="sm" onClick={() => setSendApprovalTarget(request)}>
              <Mail className="mr-2 h-4 w-4" />
              {request.approvalSentAt ? 'Resend approval mail' : 'Send for approval'}
            </Button>
          )}
          {isEditable(request) && (
            <Button variant="outline" onClick={() => setAction({ id: request.id, type: 'edit' })}>
              <Pencil className="mr-2 h-4 w-4" />
              Edit
            </Button>
          )}
          {request.status === 'TEAM_IN_PROCESS' && canManageRequests && (
            <Button variant="outline" onClick={() => setAction({ id: request.id, type: 'change-date', request })}>
              <CalendarDays className="mr-2 h-4 w-4" />
              {request.estimatedDispatchDate ? 'Change date' : 'Add date'}
            </Button>
          )}
          <Button variant="outline" onClick={() => openView(request.id)}>
            View full details
          </Button>
        </div>
      </div>
    )
  }

  const renderMobileCard = (request: any) => (
    <Card key={request.id} className="overflow-hidden">
      <CardContent className="p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="font-medium">{getSampleRequestDisplayId(request.number)}</div>
            <div className="text-sm">{request.customerName}</div>
            <div className="text-xs text-muted-foreground">{request.customerLocation || '-'}</div>
          </div>
          <Badge variant={STATUS_VARIANT[request.status] ?? 'neutral'}>
            {STATUS_LABELS[request.status] ?? request.status}
          </Badge>
        </div>
        <div className="text-sm">
          <div><span className="text-muted-foreground">Items: </span>{request.items?.[0]?.productName ?? '-'}{request.items?.length > 1 ? ` +${request.items.length - 1}` : ''}</div>
          <div><span className="text-muted-foreground">Quantity: </span>{request.items?.length ? `${request.items.reduce((sum: number, item: any) => sum + Number(item.quantity), 0)} ${request.items[0].uom}` : '-'}</div>
          <div><span className="text-muted-foreground">Requested: </span>{format(new Date(request.requestedDate), 'dd/MM/yyyy')}</div>
          {request.estimatedDispatchDate
            ? <div><span className="text-muted-foreground">Est. dispatch: </span>{formatDispatchDate(request.estimatedDispatchDate)} · {getDispatchInfo(request.estimatedDispatchDate, request.status).label}</div>
            : <div><span className="text-muted-foreground">Est. dispatch: </span>Not set</div>}
          <div><span className="text-muted-foreground">Sales person: </span>{request.requestedBy?.name ?? '-'}</div>
          <div className="text-xs text-muted-foreground">{request.approvalSentAt ? 'Sent to manager' : 'Not sent'}</div>
        </div>
        {expandedId === request.id && renderExpandedDetails(request)}
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => setExpandedId((current) => (current === request.id ? null : request.id))}>
            {expandedId === request.id ? <ChevronDown className="mr-1 h-4 w-4" /> : <ChevronRight className="mr-1 h-4 w-4" />}
            {expandedId === request.id ? 'Collapse' : 'Expand'}
          </Button>
          <Button size="sm" variant="outline" onClick={() => openView(request.id)}>
            <Eye className="mr-1 h-4 w-4" /> View
          </Button>
          {canSend(request) && (
            <Button size="sm" onClick={() => setSendApprovalTarget(request)}>
              <Mail className="mr-1 h-4 w-4" />
              {request.approvalSentAt ? 'Resend' : 'Send for approval'}
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" variant="outline">
                <MoreHorizontal className="h-4 w-4" />
                <span className="sr-only">More actions</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {dropdownActions(request).map((item) => (
                <DropdownMenuItem
                  key={item.type}
                  className={item.destructive ? 'text-red-600' : undefined}
onClick={() => setAction({ id: request.id, type: item.type, request })}
                >
                  <item.icon className="mr-2 h-4 w-4" />
                  {item.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </CardContent>
    </Card>
  )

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
        {TABS.map((tab) => {
          const key = tab.key === '' ? 'ALL' : tab.key
          const count = tab.key === '' ? statusCounts.total : statusCounts[tab.key] ?? 0
          return (
            <button
              key={tab.label}
              onClick={() => go({ status: tab.key, page: 1 })}
              className={`whitespace-nowrap flex items-center gap-2 px-4 py-2 rounded-md text-sm ${status === tab.key ? 'bg-[var(--color-primary)] text-white' : 'bg-[var(--color-bg-hover)] text-[var(--color-text-main)]'}`}
            >
              {tab.label}<span className="text-xs opacity-80">({count})</span>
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
                <Input value={search} onChange={(event) => go({ search: event.target.value, page: 1 })} placeholder="Search..." className="pl-8 mt-1" />
              </div>
            </div>
            <div className="min-w-[160px]">
              <label className="text-xs text-muted-foreground">Owner</label>
              <Select value={owner} onValueChange={(value) => go({ owner: value, page: 1 })}>
                <SelectTrigger className="mt-1"><SelectValue placeholder="All owners" /></SelectTrigger>
                <SelectContent><SelectItem value="">All owners</SelectItem>{owners.map((ownerItem) => <SelectItem key={ownerItem.id} value={ownerItem.id}>{ownerItem.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="min-w-[180px]">
              <label className="text-xs text-muted-foreground">Product</label>
              <Select value={product} onValueChange={(value) => go({ product: value, page: 1 })}>
                <SelectTrigger className="mt-1"><SelectValue placeholder="All products" /></SelectTrigger>
                <SelectContent><SelectItem value="">All products</SelectItem>{products.map((productItem) => <SelectItem key={productItem.id} value={productItem.id}>{productItem.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="min-w-[120px]">
              <label className="text-xs text-muted-foreground">Period</label>
              <Select value={period} onValueChange={(value: any) => go({ period: value, page: 1 })}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="all">All</SelectItem><SelectItem value="monthly">Monthly</SelectItem><SelectItem value="yearly">Yearly</SelectItem></SelectContent>
              </Select>
            </div>
            <div className="min-w-[90px]">
              <label className="text-xs text-muted-foreground">Year</label>
              <Input type="number" value={year} onChange={(event) => go({ year: Number(event.target.value), page: 1 })} className="mt-1" />
            </div>
            <div className="min-w-[90px]">
              <label className="text-xs text-muted-foreground">Month</label>
              <Input type="number" min={1} max={12} value={month} onChange={(event) => go({ month: Number(event.target.value), page: 1 })} className="mt-1" />
            </div>
            <div className="flex flex-wrap gap-2">
              <DropdownMenu open={columnsOpen} onOpenChange={setColumnsOpen}>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline"><Columns className="h-4 w-4 mr-2" />Columns</Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  {TOGGLE_COLUMNS.map((column) => (
                    <DropdownMenuCheckboxItem
                      key={column}
                      checked={columns.includes(column)}
                      onCheckedChange={() => toggleColumn(column)}
                    >
                      {column}
                    </DropdownMenuCheckboxItem>
                  ))}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={resetColumns}>Reset columns</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <Button variant="outline" onClick={async () => {
                const res = await exportSampleRequestsAction({ status, owner, period, year, month, product, search, page: 1, pageSize: rowsPerPage })
                if (!res.success || !res.csv) { toast.error(res.error ?? 'Export failed'); return }
                const blob = new Blob([res.csv], { type: 'text/csv' })
                const url = URL.createObjectURL(blob)
                const anchor = document.createElement('a')
                anchor.href = url
                anchor.download = 'samples.csv'
                anchor.click()
                URL.revokeObjectURL(url)
              }}><Download className="h-4 w-4 mr-2" />Export</Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>{((page - 1) * rowsPerPage) + 1}-{Math.min(page * rowsPerPage, pageResult.total)} of {pageResult.total}</span>
        <div className="flex items-center gap-2">
          Rows per page
          <Select value={String(rowsPerPage)} onValueChange={(value) => { setRowsPerPage(Number(value)); go({ pageSize: Number(value), page: 1 }) }}>
            <SelectTrigger className="w-20"><SelectValue /></SelectTrigger>
            <SelectContent>{PER_PAGE_OPTIONS.map((option) => <SelectItem key={option} value={String(option)}>{option}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>

      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="space-y-2 p-4">
              {Array.from({ length: 5 }).map((_, index) => (
                <div key={index} className="h-12 animate-pulse rounded-md bg-muted/50" />
              ))}
            </div>
          ) : pageResult.requests.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
              <FileText className="h-10 w-10 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">No sample requests found.</p>
              <Button variant="outline" size="sm" onClick={() => go({ status: '', owner: '', product: '', search: '', page: 1 })}>Clear filters</Button>
            </div>
          ) : (
            <>
              <div className="hidden md:block">
                <Table className="min-w-[1100px]">
                  <TableHeader>
                    <TableRow>
                      {visibleColumns.map((column) => (
                        <TableHead key={column} className={column === 'Actions' ? 'text-right' : undefined}>
                          {column}
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pageResult.requests.map((request) => (
                      <Fragment key={request.id}>
                        <TableRow className="cursor-pointer hover:bg-[var(--color-table-row-hover)]" onClick={() => openView(request.id)}>
                          {visibleColumns.map((column) => (
                            <TableCell key={column} className={column === 'Actions' ? 'text-right' : undefined}>
                              {cellContent(column, request)}
                            </TableCell>
                          ))}
                        </TableRow>
                        {expandedId === request.id && (
                          <TableRow>
                            <TableCell colSpan={visibleColumns.length} className="p-0">
                              {renderExpandedDetails(request)}
                            </TableCell>
                          </TableRow>
                        )}
                      </Fragment>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <div className="space-y-3 p-4 md:hidden">
                {pageResult.requests.map((request) => renderMobileCard(request))}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <div className="flex items-center justify-center gap-2">
        <Button variant="outline" disabled={page <= 1} onClick={() => go({ page: page - 1 })}>Previous</Button>
        {Array.from({ length: Math.min(5, pageResult.pageCount) }, (_, index) => {
          const pageNumber = Math.min(pageResult.pageCount, Math.max(1, page - 2 + index))
          return <Button key={pageNumber} variant={pageNumber === page ? 'default' : 'outline'} size="sm" onClick={() => go({ page: pageNumber })}>{pageNumber}</Button>
        })}
        <Button variant="outline" disabled={page >= pageResult.pageCount} onClick={() => go({ page: page + 1 })}>Next</Button>
      </div>

      {viewId && (
        <ViewModal
          id={viewId}
          detail={detail}
          onClose={closeView}
          onChanged={() => router.refresh()}
          permissions={permissions}
          onOpenAction={(nextAction: { id: string; type: string; request?: any }) => setAction(nextAction)}
          onSendApproval={(request: any) => setSendApprovalTarget(request)}
        />
      )}

      {action && (
        <ActionDialog
          requestId={action.id}
          type={action.type}
          request={action.request}
          onClose={() => setAction(null)}
          onDone={() => router.refresh()}
          permissions={permissions}
        />
      )}

      {sendApprovalTarget && (
        <SendApprovalDialog
          request={sendApprovalTarget}
          onClose={() => setSendApprovalTarget(null)}
          onSent={() => { router.refresh(); if (viewId) void reloadDetail() }}
        />
      )}
    </div>
  )
}

function ViewModal({
  id,
  detail,
  onClose,
  onChanged,
  permissions,
  onOpenAction,
  onSendApproval,
}: any) {
  const router = useRouter()
  const canManage = permissions.includes('samples.manage') || permissions.includes('samples.update')
  const canSend = detail
    && (detail.status === 'PENDING_APPROVAL' || detail.status === 'REQUESTED')
    && !detail.approvalDecisionAt
    && (permissions.includes('samples.manage') || permissions.includes('samples.update') || permissions.includes('samples.create'))

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 overflow-y-auto p-4" onClick={onClose}>
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border bg-[var(--color-bg-card)] shadow-xl" onClick={(event) => event.stopPropagation()}>
        <div className="shrink-0 p-6 border-b flex items-start justify-between gap-2">
          <div className="flex items-start gap-3">
            <img src="/KAWMANLOGO.png" alt="Kawman ExAct" className="h-12 w-[200px] shrink-0 object-contain" />
            <div>
              <div className="text-xs text-muted-foreground">SAMPLE OUTWARD PROCESS</div>
              <h2 className="text-xl font-semibold">Sample Request #{detail ? getSampleRequestDisplayId(detail.number) : id}</h2>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <Badge variant={STATUS_VARIANT[detail?.status] ?? 'neutral'}>{detail?.status ?? ''}</Badge>
                <span className="text-xs text-muted-foreground">
                  {detail?.approvalSentAt ? 'Sent to manager' : 'Not sent'}
                </span>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => detail && router.push(`/deals/${detail.dealId}`)}>Open project</Button>
            <Button variant="outline" onClick={() => window.print()}>Print</Button>
            <Button variant="ghost" onClick={onClose}>Close</Button>
          </div>
        </div>
        <div className="overflow-y-auto p-6 space-y-6">
          {detail && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm text-muted-foreground">
                  {detail.approvalSentAt
                    ? `Approval mail sent to ${detail.managerEmail ?? 'the manager'} on ${format(new Date(detail.approvalSentAt), 'dd/MM/yyyy HH:mm')}`
                    : 'No approval mail has been sent'}
                  {detail.approvalTokenExpiresAt && !detail.approvalDecisionAt && ` · expires ${format(new Date(detail.approvalTokenExpiresAt), 'dd/MM/yyyy HH:mm')}`}
                </div>
                {canSend && (
                  <Button size="sm" onClick={() => onSendApproval(detail)}>
                    <Mail className="mr-2 h-4 w-4" />
                    {detail.approvalSentAt ? 'Resend approval mail' : 'Send for approval'}
                  </Button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
                <div><div className="text-xs text-muted-foreground">Request ID</div><div>{getSampleRequestDisplayId(detail.number)}</div></div>
                <div><div className="text-xs text-muted-foreground">Project ID</div><div>{detail.deal ? (detail.deal.projectId != null ? `PRJ-${String(detail.deal.projectId).padStart(6, '0')}` : '—') : '—'}</div></div>
                <div><div className="text-xs text-muted-foreground">Customer name</div><div>{detail.customerName}</div></div>
                <div><div className="text-xs text-muted-foreground">Location</div><div>{detail.customerLocation ?? '-'}</div></div>
                <div><div className="text-xs text-muted-foreground">Sales person</div><div>{detail.requestedBy?.name ?? '-'}</div></div>
                <div><div className="text-xs text-muted-foreground">Contact person</div><div>{detail.contactName ?? '-'}</div></div>
                <div><div className="text-xs text-muted-foreground">Created by</div><div>{detail.requestedBy?.name ?? '-'}</div></div>
                <div><div className="text-xs text-muted-foreground">Requested date</div><div>{detail.requestedDate ? format(new Date(detail.requestedDate), 'dd/MM/yyyy') : '-'}</div></div>
                <div><div className="text-xs text-muted-foreground">Est. dispatch</div><div>{detail.estimatedDispatchDate ? `${formatDispatchDate(detail.estimatedDispatchDate)} · ${getDispatchInfo(detail.estimatedDispatchDate, detail.status).label}` : 'Not set'}</div>{detail.status === 'TEAM_IN_PROCESS' && (
                  <Button size="sm" variant="link" className="h-6 p-0 mt-1" onClick={() => onOpenAction({ id: detail.id, type: 'change-date', request: detail })}>
                    Change dispatch date
                  </Button>
                )}</div>
                <div><div className="text-xs text-muted-foreground">Expected delivery</div><div>{detail.expectedDeliveryDate ? format(new Date(detail.expectedDeliveryDate), 'dd/MM/yyyy') : '-'}</div></div>
                <div><div className="text-xs text-muted-foreground">Created at</div><div>{detail.createdAt ? format(new Date(detail.createdAt), 'dd/MM/yyyy HH:mm') : '-'}</div></div>
              </div>

              {detail.instructions && (
                <div>
                  <div className="text-xs text-muted-foreground">Instructions</div>
                  <p>{detail.instructions}</p>
                </div>
              )}

              <table className="w-full text-sm border">
                <thead className="bg-muted">
                  <tr>
                    <th className="p-2 text-left">SNo</th>
                    <th className="p-2 text-left">Product</th>
                    <th className="p-2 text-left">Supplier group</th>
                    <th className="p-2 text-left">Quantity</th>
                    <th className="p-2 text-left">UOM</th>
                    <th className="p-2 text-left">No. of batch</th>
                    <th className="p-2 text-left">Price</th>
                    <th className="p-2 text-left">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.items?.map((item: any, index: number) => (
                    <tr key={item.id}>
                      <td className="p-2">{index + 1}</td>
                      <td className="p-2">{item.productName}</td>
                      <td className="p-2">{item.supplierGroup ?? '-'}</td>
                      <td className="p-2">{item.quantity}</td>
                      <td className="p-2">{item.uom}</td>
                      <td className="p-2">{item.batchCount}</td>
                      <td className="p-2">{item.price ?? '-'}</td>
                      <td className="p-2">{item.amount ?? '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                <div><div className="text-xs text-muted-foreground">Docket no</div><div>{detail.docketNo ?? '-'}</div></div>
                <div><div className="text-xs text-muted-foreground">Courier</div><div>{detail.courierName ?? '-'}</div></div>
                <div><div className="text-xs text-muted-foreground">Mode of transport</div><div>{detail.transportMode ?? '-'}</div></div>
                <div><div className="text-xs text-muted-foreground">Dispatched by</div><div>{detail.dispatchedBy?.name ?? '-'}</div></div>
              </div>

              <div>
                <div className="text-xs text-muted-foreground mb-1">Timeline</div>
                <ul className="space-y-1 text-sm">
                  {(detail.events ?? []).map((event: any, index: number) => (
                    <li key={event.id}>
                      {format(new Date(event.createdAt), 'dd/MM/yyyy HH:mm')} — {event.actorName}: {event.fromStatus ?? '—'} → {event.toStatus}
                      {event.note ? ` (${event.note})` : ''}
                    </li>
                  ))}
                </ul>
              </div>
            </>
          )}
        </div>
        <div className="shrink-0 p-4 border-t flex flex-wrap justify-end gap-2">
          {detail && !['REACHED', 'REJECTED', 'CANCELLED'].includes(detail.status) && (
            <>
              {detail.status === 'REQUESTED' && permissions.includes('samples.manage') && (
                <Button onClick={() => onOpenAction({ id: detail.id, type: 'takeup' })}>Take up</Button>
              )}
              {detail.status === 'TEAM_IN_PROCESS' && permissions.includes('samples.manage') && (
                <Button variant="outline" onClick={() => onOpenAction({ id: detail.id, type: 'change-date', request: detail })}>
                  <CalendarDays className="mr-2 h-4 w-4" />
                  {detail.estimatedDispatchDate ? 'Change date' : 'Add date'}
                </Button>
              )}
              {detail.status === 'TEAM_IN_PROCESS' && permissions.includes('samples.manage') && (
                <Button onClick={() => onOpenAction({ id: detail.id, type: 'dispatch' })}>Dispatch</Button>
              )}
              {detail.status === 'DISPATCHED' && permissions.includes('samples.manage') && (
                <Button onClick={() => onOpenAction({ id: detail.id, type: 'reached' })}>Mark reached</Button>
              )}
              {['REQUESTED', 'PENDING_APPROVAL', 'TEAM_IN_PROCESS'].includes(detail.status) && permissions.includes('samples.manage') && (
                <Button variant="destructive" onClick={() => onOpenAction({ id: detail.id, type: 'reject' })}>Reject</Button>
              )}
              {['REQUESTED', 'PENDING_APPROVAL', 'TEAM_IN_PROCESS'].includes(detail.status) && permissions.includes('samples.manage') && (
                <Button variant="outline" onClick={() => onOpenAction({ id: detail.id, type: 'cancel' })}>Cancel</Button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}

export function SendApprovalDialog({ request, onClose, onSent }: any) {
  const [managerEmail, setManagerEmail] = useState('')
  const [teamEmails, setTeamEmails] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    setError(null)
    if (!managerEmail.trim()) { setError('Manager email is required.'); return }
    if (!teamEmails.trim()) { setError('At least one team email is required.'); return }
    setBusy(true)
    try {
      const res = await sendForApprovalAction(request.id, {
        managerEmail: managerEmail.trim(),
        teamEmails: teamEmails.trim(),
        note: note.trim() || undefined,
      })
      if (!res.success) {
        setError(res.error ?? 'Failed to send the approval email')
        return
      }
      toast.success(res.warning ?? 'Approval email sent')
      onSent()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send the approval email')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-[var(--color-bg-card)] rounded-xl border shadow-xl p-6 space-y-4" onClick={(event) => event.stopPropagation()}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-lg font-semibold">{request.approvalSentAt ? 'Resend approval mail' : 'Send for approval'}</h3>
            <p className="text-sm text-muted-foreground">
              Sample Request {getSampleRequestDisplayId(request.number)} · {request.customerName}
            </p>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close"><X className="h-4 w-4" /></Button>
        </div>

        <div className="rounded-md border p-3 text-sm">
          <div className="grid grid-cols-1 gap-1 md:grid-cols-2">
            <div><span className="text-muted-foreground">Location: </span>{request.customerLocation || '-'}</div>
            <div><span className="text-muted-foreground">Contact: </span>{request.contactName || '-'}</div>
            <div><span className="text-muted-foreground">Sales person: </span>{request.requestedBy?.name ?? '-'}</div>
            <div><span className="text-muted-foreground">Requested: </span>{format(new Date(request.requestedDate), 'dd/MM/yyyy')}</div>
            <div><span className="text-muted-foreground">Validity: </span>{format(new Date(request.validityDate), 'dd/MM/yyyy')}</div>
            <div><span className="text-muted-foreground">Items: </span>{request.items?.length ?? 0}</div>
          </div>
          {request.approvalSentAt && (
            <div className="mt-2 rounded-md bg-amber-50 p-2 text-amber-900">
              Last sent to {request.managerEmail ?? 'the manager'} on {format(new Date(request.approvalSentAt), 'dd/MM/yyyy HH:mm')}. Resending cancels the previous link.
            </div>
          )}
          {isApprovalStaleRequest(request) && (
            <div className="mt-2 rounded-md bg-red-50 p-2 text-red-900">
              This request was edited after the last approval mail. Send a fresh approval mail before the manager decides.
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div>
            <label className="text-xs font-medium">Manager email *</label>
            <Input
              type="email"
              value={managerEmail}
              onChange={(event) => setManagerEmail(event.target.value)}
              placeholder="manager@example.com"
              className="mt-1"
            />
          </div>
          <div>
            <label className="text-xs font-medium">Team emails (comma separated) *</label>
            <Input
              type="text"
              value={teamEmails}
              onChange={(event) => setTeamEmails(event.target.value)}
              placeholder="team1@example.com, team2@example.com"
              className="mt-1"
            />
          </div>
        </div>

        <div>
          <label className="text-xs font-medium">Note</label>
          <textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            rows={3}
            placeholder="Optional note for the manager"
            className="w-full rounded-md border p-2"
          />
        </div>

        <div className="rounded-md border bg-muted/30 p-3">
          <div className="mb-2 flex items-center gap-2 text-sm font-medium">
            <AlertCircle className="h-4 w-4" />
            Preview
          </div>
          <div className="rounded-md border bg-white p-3 text-sm">
            <p className="font-medium">Approval needed: Sample Request {getSampleRequestDisplayId(request.number)} - {request.customerName}</p>
            <p className="mt-1 text-muted-foreground">
              To: {managerEmail || 'manager email'} · Team: {teamEmails || 'team emails'}
            </p>
            {note && <p className="mt-1">Note: {note}</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              <span className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground">Approve request</span>
              <span className="rounded-md border px-3 py-1.5 text-xs font-medium">Reject request</span>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              The manager receives unique one-use links that expire in 7 days. The team is notified after approval.
            </p>
          </div>
        </div>

        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button onClick={submit} disabled={busy}>{busy ? 'Sending...' : request.approvalSentAt ? 'Resend approval mail' : 'Send for approval'}</Button>
        </div>
      </div>
    </div>
  )
}

function ActionDialog({ requestId, type, request, onClose, onDone, permissions }: any) {
  const [reason, setReason] = useState('')
  const [docket, setDocket] = useState('')
  const [courier, setCourier] = useState('')
  const [mode, setMode] = useState('ROAD')
  const [date, setDate] = useState(() => request?.estimatedDispatchDate
    ? toDateOnlyString(new Date(request.estimatedDispatchDate))
    : toDateOnlyString(todayInIndia()))
  const [remark, setRemark] = useState('')
  const [warning, setWarning] = useState<string | null>(null)
  const [resendType, setResendType] = useState<'takeup' | 'change' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const isDateAction = type === 'takeup' || type === 'change-date'
  const isChangeDate = type === 'change-date'
  const title = type === 'takeup'
    ? 'Take up sample request'
    : type === 'change-date'
      ? (request?.estimatedDispatchDate ? 'Change estimated dispatch date' : 'Add estimated dispatch date')
      : ({
        dispatch: 'Dispatch',
        reached: 'Mark reached',
        reject: 'Reject',
        cancel: 'Cancel',
      } as Record<string, string>)[type] ?? 'Action'

  const submit = async () => {
    setError(null)
    setWarning(null)
    if (isDateAction && !date) {
      setError('Estimated dispatch date is required.')
      return
    }
    if (isChangeDate && !remark.trim()) {
      setError('A remark is required when changing the estimated dispatch date.')
      return
    }
    setBusy(true)
    try {
      let res: any
      switch (type) {
        case 'takeup': res = await takeUpSampleAction(requestId, { estimatedDispatchDate: date, remark: remark || undefined }); break
        case 'change-date': res = await changeSampleDispatchDateAction(requestId, { estimatedDispatchDate: date, remark }); break
        case 'dispatch': res = await dispatchSampleAction(requestId, { docketNo: docket, courierName: courier, transportMode: mode, dispatchedAt: new Date(date) }); break
        case 'reached': res = await markSampleReachedAction(requestId); break
        case 'reject': res = await rejectSampleAction(requestId, reason); break
        case 'cancel': res = await cancelSampleAction(requestId, reason); break
        default: res = { success: false, error: 'Unknown action' }
      }
      if (!res.success) {
        setError(res.error ?? 'Action failed')
        toast.error(res.error ?? 'Action failed')
        return
      }
      if (res.warning) {
        onDone()
        setWarning(res.warning)
        setResendType(type === 'takeup' ? 'takeup' : 'change')
        return
      }
      toast.success('Done')
      onDone()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed')
    } finally {
      setBusy(false)
    }
  }

  const resend = async () => {
    setError(null)
    setWarning(null)
    setBusy(true)
    try {
      const res = resendType === 'takeup'
        ? await resendTakeUpMailAction(requestId)
        : await resendDispatchDateChangeMailAction(requestId)
      if (!res.success) {
        setError(res.error ?? 'Could not resend the notification')
        return
      }
      if (res.warning) {
        setWarning(res.warning)
        return
      }
      toast.success('Notification resent')
      onDone()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not resend the notification')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div className="w-full max-w-md bg-[var(--color-bg-card)] rounded-xl border shadow-xl p-6 space-y-4" onClick={(event) => event.stopPropagation()}>
        <h3 className="font-semibold">{title}</h3>
        {isDateAction && (
          <>
            <div>
              <label className="text-xs">Estimated dispatch date *</label>
              <Input
                type="date"
                min={toDateOnlyString(todayInIndia())}
                value={date}
                onChange={(event) => setDate(event.target.value)}
                className="mt-1"
              />
            </div>
            <div>
              <label className="text-xs">{isChangeDate ? 'Remark *' : 'Remark'}</label>
              <textarea
                value={remark}
                onChange={(event) => setRemark(event.target.value)}
                rows={3}
                placeholder={isChangeDate ? 'Why is the estimated dispatch date changing?' : 'Optional note'}
                className="mt-1 w-full rounded-md border p-2"
              />
            </div>
          </>
        )}
        {type === 'dispatch' && (
          <>
            <div><label className="text-xs">Docket number</label><Input value={docket} onChange={(event) => setDocket(event.target.value)} /></div>
            <div><label className="text-xs">Courier name</label><Input value={courier} onChange={(event) => setCourier(event.target.value)} /></div>
            <div>
              <label className="text-xs">Transport mode</label>
              <Select value={mode} onValueChange={setMode}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="ROAD">Road</SelectItem>
                  <SelectItem value="AIR">Air</SelectItem>
                  <SelectItem value="RAIL">Rail</SelectItem>
                  <SelectItem value="SELF">Self delivery</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div><label className="text-xs">Dispatched date</label><Input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></div>
          </>
        )}
        {(type === 'reject' || type === 'cancel') && (
          <div>
            <label className="text-xs">Reason *</label>
            <textarea value={reason} onChange={(event) => setReason(event.target.value)} className="w-full rounded-md border p-2" rows={3} />
          </div>
        )}
        {error && <p className="text-sm text-red-600">{error}</p>}
        {warning && (
          <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            <p>{warning}</p>
            <div className="mt-2 flex gap-2">
              <Button size="sm" onClick={resend} disabled={busy}>{busy ? 'Resending...' : 'Resend'}</Button>
              <Button size="sm" variant="outline" onClick={onClose} disabled={busy}>Close</Button>
            </div>
          </div>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button onClick={submit} disabled={busy}>{busy ? 'Saving...' : 'Confirm'}</Button>
        </div>
      </div>
    </div>
  )
}