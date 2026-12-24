'use client'

import React, { useCallback, useEffect, useRef, useState, useActionState, useTransition } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Search, ChevronLeft, ChevronRight, Eye, Edit, Download, Mail, Trash2, X, ChevronDown, ChevronUp } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Badge, type BadgeVariant } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { Separator } from '@/components/ui/separator'
import type { SalesDocumentWithItems, SalesDocumentPageResult, SalesDocumentStatusCounts, SalesDocumentFilters } from '@/services/sales-document.service'
import { cancelSalesDocumentAction, sendSalesDocumentMailAction, getSalesDocumentAction, type CancelSalesDocumentInput, type CancelSalesDocumentResult, type MailInput, type SendSalesDocumentMailResult } from '@/app/orders/actions'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { toast } from 'sonner'

const STATUS_VARIANT: Record<string, BadgeVariant> = {
  ISSUED: 'success',
  CANCELLED: 'danger',
}

interface SalesDocumentsTableProps {
  type: 'SALES_ORDER' | 'PROFORMA_INVOICE'
  result: SalesDocumentPageResult
  counts: SalesDocumentStatusCounts
  filters: SalesDocumentFilters
  canCreate: boolean
}

const STATUS_OPTIONS = [
  { value: 'ALL', label: 'All' },
  { value: 'ISSUED', label: 'Issued' },
  { value: 'CANCELLED', label: 'Cancelled' },
] as const

const PERIOD_OPTIONS = [
  { value: 'all', label: 'All Time' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'Yearly' },
] as const

function formatCurrency(amount: any) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(amount))
}

function formatDate(date: Date | string) {
  return new Date(date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

export function SalesDocumentsTable({ type, result, counts, filters, canCreate }: SalesDocumentsTableProps) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [, startTransition] = useTransition()

  const [query, setQuery] = useState(searchParams.get('search') ?? '')
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [cancelDialogOpen, setCancelDialogOpen] = useState<{ id: string; number: string } | null>(null)
  const [mailDialogOpen, setMailDialogOpen] = useState<{ id: string; number: string } | null>(null)
  const [mailTo, setMailTo] = useState('')
  const [mailCc, setMailCc] = useState('')
  const [mailSubject, setMailSubject] = useState('')
  const [mailHtml, setMailHtml] = useState('')
  const [mailText, setMailText] = useState('')

  const [cancelState, cancelAction] = useActionState(
    async (_prevState: CancelSalesDocumentResult, payload: CancelSalesDocumentInput) => {
      return cancelSalesDocumentAction(payload)
    },
    { success: false }
  )
  const [mailState, mailAction] = useActionState(
    async (_prevState: SendSalesDocumentMailResult, payload: MailInput) => {
      return sendSalesDocumentMailAction(payload)
    },
    { success: false }
  )

  const basePath = type === 'SALES_ORDER' ? '/sales-orders' : '/proforma-invoices'

  const updateParams = useCallback(
    (updates: Record<string, string | null>) => {
      const next = new URLSearchParams(searchParams.toString())
      for (const [key, value] of Object.entries(updates)) {
        if (value === null || value === '') next.delete(key)
        else next.set(key, value)
      }
      if (!('page' in updates)) next.delete('page')
      startTransition(() => {
        router.push(`${pathname}?${next.toString()}`)
      })
    },
    [router, pathname, searchParams, startTransition]
  )

  const handleSearch = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const value = e.target.value
      setQuery(value)
      if (debounceRef.current) clearTimeout(debounceRef.current)
      debounceRef.current = setTimeout(() => {
        updateParams({ search: value || null })
      }, 300)
    },
    [updateParams]
  )

  const handleStatusChange = useCallback(
    (value: string) => {
      updateParams({ status: value === 'ALL' ? null : value })
    },
    [updateParams]
  )

  const handlePeriodChange = useCallback(
    (value: string) => {
      updateParams({ period: value === 'all' ? null : value })
    },
    [updateParams]
  )

  const handleOwnerChange = useCallback(
    (value: string) => {
      updateParams({ owner: value || null })
    },
    [updateParams]
  )

  const handleYearChange = useCallback(
    (value: string) => {
      updateParams({ year: value || null })
    },
    [updateParams]
  )

  const handleMonthChange = useCallback(
    (value: string) => {
      updateParams({ month: value || null })
    },
    [updateParams]
  )

  const handlePageChange = useCallback(
    (newPage: number) => {
      updateParams({ page: newPage.toString() })
    },
    [updateParams]
  )

  const handleToggleExpand = useCallback((id: string) => {
    setExpandedId((prev) => (prev === id ? null : id))
  }, [])

  const handleView = (id: string) => {
    router.push(`/sales-documents/${id}`)
  }

  const handleEdit = (doc: SalesDocumentWithItems) => {
    router.push(`/sales-documents/${doc.id}/edit`)
  }

  const handlePdf = (doc: SalesDocumentWithItems) => {
    window.open(`/api/sales-documents/${doc.id}/pdf`, '_blank')
  }

  const handleMail = (doc: SalesDocumentWithItems) => {
    setMailDialogOpen({ id: doc.id, number: doc.number })
    setMailTo(doc.deal?.name ? '' : '')
    setMailSubject(`${type === 'SALES_ORDER' ? 'Sales Order' : 'Proforma Invoice'} ${doc.number}`)
    setMailHtml(`<p>Dear Customer,</p><p>Please find attached ${type === 'SALES_ORDER' ? 'Sales Order' : 'Proforma Invoice'} ${doc.number}.</p><p>Best regards,</p>`)
    setMailText(`Dear Customer,\n\nPlease find attached ${type === 'SALES_ORDER' ? 'Sales Order' : 'Proforma Invoice'} ${doc.number}.\n\nBest regards,`)
  }

  const handleCancel = (doc: SalesDocumentWithItems) => {
    setCancelDialogOpen({ id: doc.id, number: doc.number })
  }

  useEffect(() => {
    if (cancelState.success) {
      toast.success(`${type === 'SALES_ORDER' ? 'Sales Order' : 'Proforma Invoice'} ${cancelState.documentNumber} cancelled`)
      window.location.reload()
    } else if (cancelState.error) {
      toast.error(cancelState.error)
    }
  }, [cancelState])

  useEffect(() => {
    if (mailState.success) {
      toast.success(`${type === 'SALES_ORDER' ? 'Sales Order' : 'Proforma Invoice'} ${mailState.documentNumber} emailed`)
      window.location.reload()
    } else if (mailState.error) {
      toast.error(mailState.error)
    }
  }, [mailState])

  const confirmCancel = () => {
    if (cancelDialogOpen) {
      cancelAction({ id: cancelDialogOpen.id, cancelledReason: '' })
    }
  }

  const confirmMail = () => {
    if (mailDialogOpen) {
      mailAction({
        id: mailDialogOpen.id,
        to: mailTo.split(',').map(e => e.trim()).filter(Boolean),
        cc: mailCc.split(',').map(e => e.trim()).filter(Boolean),
        subject: mailSubject,
        html: mailHtml,
        text: mailText,
      })
    }
  }

  return (
    <div className="space-y-6">
      {/* Filters */}
      <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)]">
        <div className="p-4 border-b border-[var(--color-border)]">
          <h3 className="text-sm font-medium text-[var(--color-text-main)]">Filters</h3>
        </div>
        <div className="p-4 space-y-4">
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--color-text-muted)]" />
              <Input
                placeholder="Search order number, customer, deal..."
                value={query}
                onChange={handleSearch}
                className="pl-9"
              />
            </div>
            <Select value={filters.status ?? 'ALL'} onValueChange={handleStatusChange}>
              <SelectTrigger className="w-full sm:w-[180px]">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                {STATUS_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={filters.period ?? 'all'} onValueChange={handlePeriodChange}>
              <SelectTrigger className="w-full sm:w-[160px]">
                <SelectValue placeholder="Period" />
              </SelectTrigger>
              <SelectContent>
                {PERIOD_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {(filters.period === 'monthly' || filters.period === 'yearly') && (
              <>
                <Select value={filters.year?.toString() ?? new Date().getFullYear().toString()} onValueChange={handleYearChange}>
                  <SelectTrigger className="w-full sm:w-[120px]">
                    <SelectValue placeholder="Year" />
                  </SelectTrigger>
                  <SelectContent>
                    {Array.from({ length: 5 }, (_, i) => new Date().getFullYear() - i).map((y) => (
                      <SelectItem key={y} value={y.toString()}>{y}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {filters.period === 'monthly' && (
                  <Select value={filters.month?.toString() ?? (new Date().getMonth() + 1).toString()} onValueChange={handleMonthChange}>
                    <SelectTrigger className="w-full sm:w-[140px]">
                      <SelectValue placeholder="Month" />
                    </SelectTrigger>
                    <SelectContent>
                      {[
                        { value: '1', label: 'January' }, { value: '2', label: 'February' }, { value: '3', label: 'March' },
                        { value: '4', label: 'April' }, { value: '5', label: 'May' }, { value: '6', label: 'June' },
                        { value: '7', label: 'July' }, { value: '8', label: 'August' }, { value: '9', label: 'September' },
                        { value: '10', label: 'October' }, { value: '11', label: 'November' }, { value: '12', label: 'December' },
                      ].map((m) => (
                        <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </>
            )}
          </div>
        </div>
      </Card>

      {/* Status tabs with counts */}
      <div className="flex flex-wrap gap-1">
        <button
          onClick={() => updateParams({ status: null })}
          className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
            filters.status === 'ALL' || !filters.status
              ? 'bg-[var(--color-primary)] text-[var(--color-text-on-primary)]'
              : 'bg-[var(--color-bg-hover)] text-[var(--color-text-main)] hover:bg-[var(--color-bg-hover)]/80'
          }`}
        >
          All <span className="ml-1.5 inline-flex items-center justify-center w-5 h-5 text-[11px] rounded-full bg-[var(--color-bg-input)] text-[var(--color-text-muted)]">{result.total}</span>
        </button>
        <button
          onClick={() => updateParams({ status: 'ISSUED' })}
          className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
            filters.status === 'ISSUED'
              ? 'bg-green-600 text-white'
              : 'bg-[var(--color-bg-hover)] text-[var(--color-text-main)] hover:bg-[var(--color-bg-hover)]/80'
          }`}
        >
          Issued <span className="ml-1.5 inline-flex items-center justify-center w-5 h-5 text-[11px] rounded-full bg-[var(--color-bg-input)] text-[var(--color-text-muted)]">{counts.issued}</span>
        </button>
        <button
          onClick={() => updateParams({ status: 'CANCELLED' })}
          className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
            filters.status === 'CANCELLED'
              ? 'bg-red-600 text-white'
              : 'bg-[var(--color-bg-hover)] text-[var(--color-text-main)] hover:bg-[var(--color-bg-hover)]/80'
          }`}
        >
          Cancelled <span className="ml-1.5 inline-flex items-center justify-center w-5 h-5 text-[11px] rounded-full bg-[var(--color-bg-input)] text-[var(--color-text-muted)]">{counts.cancelled}</span>
        </button>
      </div>

      {/* Table */}
      <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)]">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">ID</TableHead>
                <TableHead>Document</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead>Deal</TableHead>
                <TableHead className="w-48">Date</TableHead>
                <TableHead className="w-48">Amount</TableHead>
                <TableHead className="w-32">Status</TableHead>
                <TableHead className="w-64">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {result.documents.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center py-8 text-[var(--color-text-muted)]">
                    No {type === 'SALES_ORDER' ? 'sales orders' : 'proforma invoices'} found.
                  </TableCell>
                </TableRow>
              ) : (
                result.documents.map((doc) => (
                  <React.Fragment key={doc.id}>
                    <TableRow
                      className={expandedId === doc.id ? 'bg-[var(--color-bg-hover)]' : ''}
                      onClick={() => handleToggleExpand(doc.id)}
                      style={{ cursor: 'pointer' }}
                    >
                      <TableCell className="font-mono text-xs text-[var(--color-text-muted)]">
                        {doc.id.slice(0, 8)}
                      </TableCell>
                      <TableCell>
                        <div className="font-medium text-[var(--color-text-main)]">{doc.number}</div>
                        <div className="text-xs text-[var(--color-text-muted)]">
                          {doc.quotation?.quotationNumber ? `From ${doc.quotation.quotationNumber}` : ''}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="text-sm text-[var(--color-text-main)]">{doc.customerName}</div>
                        {doc.customerGstin && (
                          <div className="text-xs text-[var(--color-text-muted)] font-mono">{doc.customerGstin}</div>
                        )}
                      </TableCell>
                      <TableCell>
                        <Link href={`/deals/${doc.deal?.id}`} className="text-sm text-[var(--color-primary)] hover:underline">
                          {doc.deal?.name ?? '—'}
                        </Link>
                      </TableCell>
                      <TableCell className="text-sm text-[var(--color-text-muted)]">
                        {formatDate(doc.docDate)}
                      </TableCell>
                      <TableCell className="text-sm font-medium text-[var(--color-text-main)]">
                        {formatCurrency(doc.grandTotal)}
                      </TableCell>
                      <TableCell>
                        <Badge variant={STATUS_VARIANT[doc.status] ?? 'neutral'} className="text-[10px]">
                          {doc.status}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-8 w-8">
                              <ChevronDown className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-56">
                            <DropdownMenuItem onClick={() => handleView(doc.id)} className="flex items-center gap-2">
                              <Eye className="h-4 w-4" /> View
                            </DropdownMenuItem>
                            {doc.status === 'ISSUED' && (
                              <DropdownMenuItem onClick={() => handleEdit(doc)} className="flex items-center gap-2">
                                <Edit className="h-4 w-4" /> Edit
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuItem onClick={() => handlePdf(doc)} className="flex items-center gap-2">
                              <Download className="h-4 w-4" /> PDF
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => handleMail(doc)} className="flex items-center gap-2">
                              <Mail className="h-4 w-4" /> Email
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem onClick={() => handleCancel(doc)} className="flex items-center gap-2 text-[var(--color-danger)]">
                              <Trash2 className="h-4 w-4" /> Cancel
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>

                    {/* Expanded row - Items */}
                    {expandedId === doc.id && (
                      <TableRow>
                        <TableCell colSpan={8} className="p-0">
                          <div className="bg-[var(--color-bg-hover)]/50 px-6 pb-4 border-t border-[var(--color-border)]">
                            <div className="space-y-2 pt-4">
                              {doc.items.map((item, index) => (
                                <div key={item.id} className="grid grid-cols-1 sm:grid-cols-6 gap-4 text-sm py-2 border-b border-[var(--color-border)]/50 last:border-0">
                                  <span className="text-[var(--color-text-muted)]">{index + 1}</span>
                                  <span className="col-span-2 text-[var(--color-text-main)]">{item.productName}</span>
                                  <span className="text-[var(--color-text-muted)]">{item.hsnCode ?? '—'}</span>
                                  <span className="text-[var(--color-text-muted)]">{Number(item.quantity).toLocaleString('en-IN', { minimumFractionDigits: 3 })} {item.uom}</span>
                                  <span className="text-right text-[var(--color-text-main)]">{formatCurrency(item.unitPrice)}</span>
                                  <span className="text-right text-[var(--color-text-main)]">{formatCurrency(item.totalAmount)}</span>
                                </div>
                              ))}
                              <div className="grid grid-cols-1 sm:grid-cols-6 gap-4 text-sm pt-2 font-medium text-[var(--color-text-main)]">
                                <span className="col-span-5 text-right">Grand Total:</span>
                                <span className="text-right">{formatCurrency(doc.grandTotal)}</span>
                              </div>
                            </div>
                          </div>
                        </TableCell>
                      </TableRow>
                    )}
                  </React.Fragment>
                ))
              )}
            </TableBody>
          </Table>
        </div>

        {/* Pagination */}
        {result.pageCount > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-[var(--color-border)]">
            <p className="text-sm text-[var(--color-text-muted)]">
              Page {result.page} of {result.pageCount} • {result.total} total
            </p>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={result.page === 1}
                onClick={() => handlePageChange(result.page - 1)}
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={result.page === result.pageCount}
                onClick={() => handlePageChange(result.page + 1)}
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* Cancel Dialog */}
      <ConfirmDialog
        open={!!cancelDialogOpen}
        onOpenChange={(open) => !open && setCancelDialogOpen(null)}
        title="Cancel Document"
        description={`Are you sure you want to cancel ${cancelDialogOpen?.number}? This action requires a reason and cannot be undone. Note: The deal will remain Won.`}
        confirmLabel="Cancel Document"
        loading={cancelState.success === undefined || cancelState.error !== undefined}
        onConfirm={confirmCancel}
      >
        <div className="mt-4">
          <label className="block text-sm font-medium text-[var(--color-text-main)] mb-2">Reason (required)</label>
          <textarea
            className="w-full min-h-[80px] p-3 border border-[var(--color-border)] rounded-lg bg-[var(--color-bg-input)] text-[var(--color-text-main)]"
            onChange={(e) => cancelAction({ id: cancelDialogOpen?.id ?? '', cancelledReason: e.target.value })}
            required
          />
        </div>
      </ConfirmDialog>

      {/* Mail Dialog */}
      <ConfirmDialog
        open={!!mailDialogOpen}
        onOpenChange={(open) => !open && setMailDialogOpen(null)}
        title="Send Email"
        description={`Send ${type === 'SALES_ORDER' ? 'Sales Order' : 'Proforma Invoice'} ${mailDialogOpen?.number} via email`}
        confirmLabel="Send"
        loading={mailState.success === undefined || mailState.error !== undefined}
        onConfirm={confirmMail}
      >
        <div className="mt-4 space-y-4 max-h-[60vh] overflow-y-auto">
          <div>
            <label className="block text-sm font-medium text-[var(--color-text-main)] mb-1">To (comma separated, max 5)</label>
            <Input value={mailTo} onChange={(e) => setMailTo(e.target.value)} placeholder="customer@example.com" required />
          </div>
          <div>
            <label className="block text-sm font-medium text-[var(--color-text-main)] mb-1">CC (comma separated, max 5)</label>
            <Input value={mailCc} onChange={(e) => setMailCc(e.target.value)} placeholder="manager@example.com" />
          </div>
          <div>
            <label className="block text-sm font-medium text-[var(--color-text-main)] mb-1">Subject</label>
            <Input value={mailSubject} onChange={(e) => setMailSubject(e.target.value)} required />
          </div>
          <div>
            <label className="block text-sm font-medium text-[var(--color-text-main)] mb-1">Message (HTML)</label>
            <textarea
              className="w-full min-h-[120px] p-3 border border-[var(--color-border)] rounded-lg bg-[var(--color-bg-input)] text-[var(--color-text-main)]"
              value={mailHtml}
              onChange={(e) => setMailHtml(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-[var(--color-text-main)] mb-1">Plain Text Alternative</label>
            <textarea
              className="w-full min-h-[80px] p-3 border border-[var(--color-border)] rounded-lg bg-[var(--color-bg-input)] text-[var(--color-text-main)]"
              value={mailText}
              onChange={(e) => setMailText(e.target.value)}
              required
            />
          </div>
        </div>
      </ConfirmDialog>
    </div>
  )
}