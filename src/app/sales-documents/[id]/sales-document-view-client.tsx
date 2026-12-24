'use client'

import { useState, useActionState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Plus, FileText, FileCode, ArrowRight, ExternalLink, Download, Mail, Edit, Trash2, ChevronDown, ChevronUp } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { PageHeader } from '@/components/crm/page-header'
import { formatCurrency } from '@/lib/utils'
import { updateSalesDocumentAction, cancelSalesDocumentAction, sendSalesDocumentMailAction, type CancelSalesDocumentInput, type CancelSalesDocumentResult, type MailInput, type SendSalesDocumentMailResult } from '@/app/orders/actions'

interface SalesDocumentViewClientProps {
  document: any
  deal: any
  canUpdate: boolean
  canCancel: boolean
  canSendMail: boolean
}

const STATUS_VARIANT: Record<string, any> = {
  ISSUED: 'success',
  CANCELLED: 'danger',
}

function formatDate(date: Date | string) {
  return new Date(date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

export function SalesDocumentViewClient({ document, deal, canUpdate, canCancel, canSendMail }: SalesDocumentViewClientProps) {
  const router = useRouter()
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

  const type = document.type
  const isIssued = document.status === 'ISSUED'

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

  const handleView = () => {
    router.push(`/api/sales-documents/${document.id}/pdf`)
  }

  const handleEdit = () => {
    router.push(`/sales-documents/${document.id}/edit`)
  }

  const handlePdf = () => {
    window.open(`/api/sales-documents/${document.id}/pdf`, '_blank')
  }

  const handleMail = () => {
    setMailDialogOpen({ id: document.id, number: document.number })
    setMailSubject(`${type === 'SALES_ORDER' ? 'Sales Order' : 'Proforma Invoice'} ${document.number}`)
    setMailHtml(`<p>Dear Customer,</p><p>Please find attached ${type === 'SALES_ORDER' ? 'Sales Order' : 'Proforma Invoice'} ${document.number}.</p><p>Best regards,</p>`)
    setMailText(`Dear Customer,\n\nPlease find attached ${type === 'SALES_ORDER' ? 'Sales Order' : 'Proforma Invoice'} ${document.number}.\n\nBest regards,`)
  }

  const handleCancel = () => {
    setCancelDialogOpen({ id: document.id, number: document.number })
  }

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
      <PageHeader
        title={document.number}
        subtitle={`${document.customerName} · ${formatCurrency(document.grandTotal)}`}
        action={
          <>
            <Button asChild variant="outline" size="sm" className="gap-1.5">
              <a href={`/api/sales-documents/${document.id}/pdf`} target="_blank" rel="noopener noreferrer">
                <Download className="h-4 w-4" />
                Download PDF
              </a>
            </Button>
            {isIssued && canUpdate && (
              <Button asChild variant="outline" size="sm" className="gap-1.5">
                <Link href={`/sales-documents/${document.id}/edit`}>
                  <Edit className="h-4 w-4" />
                  Edit
                </Link>
              </Button>
            )}
          </>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)]">
            <div className="p-5 border-b border-[var(--color-border)] flex items-center justify-between">
              <h3 className="text-sm font-medium text-[var(--color-text-main)]">Document Details</h3>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" className="h-8 w-8">
                    <ChevronDown className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuItem onClick={handleView} className="flex items-center gap-2">
                    <FileText className="h-4 w-4" /> View PDF
                  </DropdownMenuItem>
                  {isIssued && canUpdate && (
                    <DropdownMenuItem onClick={handleEdit} className="flex items-center gap-2">
                      <Edit className="h-4 w-4" /> Edit
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem onClick={handlePdf} className="flex items-center gap-2">
                    <Download className="h-4 w-4" /> Download PDF
                  </DropdownMenuItem>
                  {isIssued && canSendMail && (
                    <DropdownMenuItem onClick={handleMail} className="flex items-center gap-2">
                      <Mail className="h-4 w-4" /> Email
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuSeparator />
                  {isIssued && canCancel && (
                    <DropdownMenuItem onClick={handleCancel} className="flex items-center gap-2 text-[var(--color-danger)]">
                      <Trash2 className="h-4 w-4" /> Cancel
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs text-[var(--color-text-muted)]">Type</label>
                  <Badge variant={
                    type === 'SALES_ORDER' ? 'default' : 'secondary'
                  }>{type === 'SALES_ORDER' ? 'Sales Order' : 'Proforma Invoice'}</Badge>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs text-[var(--color-text-muted)]">Status</label>
                  <Badge variant={STATUS_VARIANT[document.status] ?? 'neutral'}>{document.status}</Badge>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs text-[var(--color-text-muted)]">Date</label>
                  <p className="text-sm text-[var(--color-text-main)]">{formatDate(document.docDate)}</p>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs text-[var(--color-text-muted)]">From Quotation</label>
                  <p className="text-sm text-[var(--color-text-main)]">{document.quotation?.quotationNumber ?? '—'}</p>
                </div>
                {document.customerPoNumber && (
                  <div className="space-y-1.5">
                    <label className="text-xs text-[var(--color-text-muted)]">Customer PO</label>
                    <p className="text-sm text-[var(--color-text-main)]">{document.customerPoNumber}</p>
                  </div>
                )}
                {document.customerPoDate && (
                  <div className="space-y-1.5">
                    <label className="text-xs text-[var(--color-text-muted)]">PO Date</label>
                    <p className="text-sm text-[var(--color-text-main)]">{formatDate(document.customerPoDate)}</p>
                  </div>
                )}
                {document.expectedDeliveryDate && (
                  <div className="space-y-1.5">
                    <label className="text-xs text-[var(--color-text-muted)]">Delivery Date</label>
                    <p className="text-sm text-[var(--color-text-main)]">{formatDate(document.expectedDeliveryDate)}</p>
                  </div>
                )}
                {document.dueDate && (
                  <div className="space-y-1.5">
                    <label className="text-xs text-[var(--color-text-muted)]">Due Date</label>
                    <p className="text-sm text-[var(--color-text-main)]">{formatDate(document.dueDate)}</p>
                  </div>
                )}
                {document.paymentTerms && (
                  <div className="space-y-1.5">
                    <label className="text-xs text-[var(--color-text-muted)]">Payment Terms</label>
                    <p className="text-sm text-[var(--color-text-main)]">{document.paymentTerms}</p>
                  </div>
                )}
              </div>

              <div className="pt-4 border-t border-[var(--color-border)]">
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge variant="secondary" className="text-[10px]">
                    {document.isInterState ? 'Inter-State (IGST)' : 'Intra-State (CGST+SGST)'}
                  </Badge>
                  {document.freightLabel && (
                    <Badge variant="outline" className="text-[10px]">{document.freightLabel}</Badge>
                  )}
                </div>
              </div>
            </div>
          </Card>

          <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)]">
            <div className="p-5 border-b border-[var(--color-border)] flex items-center justify-between">
              <h3 className="text-sm font-medium text-[var(--color-text-main)]">Items</h3>
              <span className="text-xs text-[var(--color-text-muted)]">{document.items?.length ?? 0} items</span>
            </div>
            <div className="p-5">
              {document.items && document.items.length > 0 ? (
                <div className="space-y-2">
                  {document.items.map((item: any, index: number) => (
                    <div key={item.id ?? index} className="border border-[var(--color-border)] rounded-lg p-4">
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex-1">
                          <p className="text-sm font-medium text-[var(--color-text-main)]">
                            {index + 1}. {item.productName}
                          </p>
                          <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
                            {item.hsnCode && `HSN: ${item.hsnCode} · `}{item.supplierGroup ?? ''}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-sm text-[var(--color-text-main)]">
                            {formatCurrency(item.totalAmount)}
                          </p>
                          <p className="text-xs text-[var(--color-text-muted)]">
                            {Number(item.quantity).toLocaleString('en-IN', { minimumFractionDigits: 3, maximumFractionDigits: 3 })} {item.uom} × {formatCurrency(item.unitPrice)}
                          </p>
                          <p className="text-xs text-[var(--color-text-muted)]">
                            GST {item.gstRate}% · {formatCurrency(item.taxableAmount)}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-[var(--color-text-muted)] text-center py-8">No items</p>
              )}
            </div>
          </Card>

          <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)]">
            <div className="p-5 border-b border-[var(--color-border)]">
              <h3 className="text-sm font-medium text-[var(--color-text-main)]">Totals</h3>
            </div>
            <div className="p-5 space-y-2">
              <div className="flex justify-between text-sm">
                <span className="text-[var(--color-text-muted)]">Taxable Total</span>
                <span className="text-[var(--color-text-main)]">{formatCurrency(document.taxableTotal)}</span>
              </div>
              {document.isInterState ? (
                <div className="flex justify-between text-sm">
                  <span className="text-[var(--color-text-muted)]">IGST</span>
                  <span className="text-[var(--color-text-main)]">{formatCurrency(document.gstTotal)}</span>
                </div>
              ) : (
                <>
                  <div className="flex justify-between text-sm">
                    <span className="text-[var(--color-text-muted)]">CGST</span>
                    <span className="text-[var(--color-text-main)]">{formatCurrency(document.gstTotal / 2)}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-[var(--color-text-muted)]">SGST</span>
                    <span className="text-[var(--color-text-main)]">{formatCurrency(document.gstTotal / 2)}</span>
                  </div>
                </>
              )}
              {document.freightLabel && (
                <div className="flex justify-between text-sm">
                  <span className="text-[var(--color-text-muted)]">Freight</span>
                  <span className="text-[var(--color-text-main)]">{document.freightLabel}</span>
                </div>
              )}
              <div className="border-t border-[var(--color-border)] pt-2 flex justify-between text-lg font-medium">
                <span className="text-[var(--color-text-main)]">Grand Total</span>
                <span className="text-[var(--color-primary)]">{formatCurrency(document.grandTotal)}</span>
              </div>
            </div>
          </Card>

          {document.termsSnapshot && (
            <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)]">
              <div className="p-5 border-b border-[var(--color-border)]">
                <h3 className="text-sm font-medium text-[var(--color-text-main)]">Terms & Conditions</h3>
              </div>
              <div className="p-5 text-sm text-[var(--color-text-muted)] whitespace-pre-wrap">
                {document.termsSnapshot}
              </div>
            </Card>
          )}
        </div>

        <div className="space-y-6">
          <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)]">
            <div className="p-5 border-b border-[var(--color-border)]">
              <h3 className="text-sm font-medium text-[var(--color-text-main)]">Customer</h3>
            </div>
            <div className="p-5 space-y-3">
              <div className="space-y-1.5">
                <label className="text-xs text-[var(--color-text-muted)]">Company</label>
                <p className="text-sm font-medium text-[var(--color-text-main)]">{document.customerName}</p>
              </div>
              {document.customerGstin && (
                <div className="space-y-1.5">
                  <label className="text-xs text-[var(--color-text-muted)]">GSTIN</label>
                  <p className="text-sm text-[var(--color-text-main)] font-mono">{document.customerGstin}</p>
                </div>
              )}
              {document.customerAddress && (
                <div className="space-y-1.5">
                  <label className="text-xs text-[var(--color-text-muted)]">Address</label>
                  <p className="text-sm text-[var(--color-text-main)]">{document.customerAddress}</p>
                </div>
              )}
              {document.customerState && (
                <div className="space-y-1.5">
                  <label className="text-xs text-[var(--color-text-muted)]">State</label>
                  <p className="text-sm text-[var(--color-text-main)]">{document.customerState}</p>
                </div>
              )}
              {document.deliveryAddress && (
                <div className="space-y-1.5">
                  <label className="text-xs text-[var(--color-text-muted)]">Delivery Address</label>
                  <p className="text-sm text-[var(--color-text-main)]">{document.deliveryAddress}</p>
                </div>
              )}
            </div>
          </Card>

          <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)]">
            <div className="p-5 border-b border-[var(--color-border)]">
              <h3 className="text-sm font-medium text-[var(--color-text-main)]">Deal</h3>
            </div>
            <div className="p-5 space-y-3">
              <div className="space-y-1.5">
                <label className="text-xs text-[var(--color-text-muted)]">Deal</label>
                <Link href={`/deals/${deal.id}`} className="text-sm font-medium text-[var(--color-primary)] hover:underline">{deal.name}</Link>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-[var(--color-text-muted)]">Stage</label>
                <Badge variant={
                  deal.stage === 'WON' ? 'success' :
                  deal.stage === 'LOST' ? 'danger' :
                  deal.stage === 'REJECTED' ? 'danger' :
                  deal.stage === 'APPROVED' ? 'info' :
                  deal.stage === 'IN_PROCESS' ? 'success' : 'neutral'
                }>{deal.stage}</Badge>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-[var(--color-text-muted)]">Value</label>
                <p className="text-sm text-[var(--color-text-main)]">{formatCurrency(deal.value)}</p>
              </div>
            </div>
          </Card>
        </div>
      </div>

      {/* Cancel Dialog */}
      <ConfirmDialog
        open={!!cancelDialogOpen}
        onOpenChange={(open) => !open && setCancelDialogOpen(null)}
        title="Cancel Document"
        description={`Are you sure you want to cancel ${cancelDialogOpen?.number}? This action requires a reason and cannot be undone. Note: The deal will remain Won.`}
        confirmLabel="Cancel Document"
        loading={cancelState.success === undefined || cancelState.error !== undefined}
        onConfirm={() => cancelDialogOpen && cancelAction({ id: cancelDialogOpen.id, cancelledReason: '' })}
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
        onConfirm={() => mailDialogOpen && mailAction({
          id: mailDialogOpen.id,
          to: mailTo.split(',').map(e => e.trim()).filter(Boolean),
          cc: mailCc.split(',').map(e => e.trim()).filter(Boolean),
          subject: mailSubject,
          html: mailHtml,
          text: mailText,
        })}
      >
        <div className="mt-4 space-y-4 max-h-[60vh] overflow-y-auto">
          <div>
            <label className="block text-sm font-medium text-[var(--color-text-main)] mb-1">To (comma separated, max 5)</label>
            <input
              type="text"
              className="w-full p-3 border border-[var(--color-border)] rounded-lg bg-[var(--color-bg-input)] text-[var(--color-text-main)]"
              value={mailTo}
              onChange={(e) => setMailTo(e.target.value)}
              placeholder="customer@example.com"
              required
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-[var(--color-text-main)] mb-1">CC (comma separated, max 5)</label>
            <input
              type="text"
              className="w-full p-3 border border-[var(--color-border)] rounded-lg bg-[var(--color-bg-input)] text-[var(--color-text-main)]"
              value={mailCc}
              onChange={(e) => setMailCc(e.target.value)}
              placeholder="manager@example.com"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-[var(--color-text-main)] mb-1">Subject</label>
            <input
              type="text"
              className="w-full p-3 border border-[var(--color-border)] rounded-lg bg-[var(--color-bg-input)] text-[var(--color-text-main)]"
              value={mailSubject}
              onChange={(e) => setMailSubject(e.target.value)}
              required
            />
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

import { useEffect } from 'react'
import Link from 'next/link'
import { prisma } from '@/lib/db'