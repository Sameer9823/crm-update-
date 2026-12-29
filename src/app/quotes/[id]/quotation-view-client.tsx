'use client'

import { useEffect, useState } from 'react'
import { MainLayout } from '@/components/layout'
import { PageHeader } from '@/components/crm/page-header'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { formatCurrency, formatProjectId } from '@/lib/utils'
import { formatAddress } from '@/lib/address'
import { usePermissions } from '@/lib/permissions'
import { Plus, FileText, FileCode, ArrowRight, ExternalLink, Download, Mail, Check, X } from 'lucide-react'
import Link from 'next/link'
import { createSalesDocumentAction, type CreateSalesDocumentInput, type CreateSalesDocumentResult } from '@/app/orders/actions'
import { approveQuotationAction, rejectQuotationAction, sendQuotationMailAction } from '@/app/quotes/actions'
import { SendToClientDialog } from '@/components/quotes/send-to-client-dialog'
import { useActionState, useTransition } from 'react'
import { toast } from 'sonner'

interface QuotationViewClientProps {
  quotation: any
  deal: any
}

function formatDate(date: Date | string) {
  return new Date(date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

export function QuotationViewClient({ quotation, deal }: QuotationViewClientProps) {
  const { hasPermission } = usePermissions()
  const canApprove = hasPermission('quotes.approve')
  const isCreator = quotation.createdById && quotation.createdById !== undefined
  const [isSubmittingSO, startTransitionSO] = useTransition()
  const [isSubmittingPI, startTransitionPI] = useTransition()
  const [clientSendOpen, setClientSendOpen] = useState(false)
  const [rejectOpen, setRejectOpen] = useState(false)
  const [rejectReason, setRejectReason] = useState('')

  const [stateSO, formActionSO] = useActionState(
    async (_prevState: CreateSalesDocumentResult, payload: CreateSalesDocumentInput) => {
      return createSalesDocumentAction(payload)
    },
    { success: false }
  )

  const [statePI, formActionPI] = useActionState(
    async (_prevState: CreateSalesDocumentResult, payload: CreateSalesDocumentInput) => {
      return createSalesDocumentAction(payload)
    },
    { success: false }
  )

  const handleCreateSO = () => {
    startTransitionSO(() => {
      formActionSO({
        quotationId: quotation.id,
        type: 'SALES_ORDER',
        docDate: new Date(),
      })
    })
  }

  const handleCreatePI = () => {
    startTransitionPI(() => {
      formActionPI({
        quotationId: quotation.id,
        type: 'PROFORMA_INVOICE',
        docDate: new Date(),
      })
    })
  }

  useEffect(() => {
    if (stateSO.success) {
      toast.success(`Sales Order ${stateSO.documentNumber} created`)
      if (stateSO.warnDealMarkedWon) {
        toast.warning('This marked the project as Won')
      }
      window.location.reload()
    } else if (stateSO.error) {
      toast.error(stateSO.error)
    }
  }, [stateSO])

  useEffect(() => {
    if (statePI.success) {
      toast.success(`Proforma Invoice ${statePI.documentNumber} created`)
      if (statePI.warnDealMarkedWon) {
        toast.warning('This marked the project as Won')
      }
      window.location.reload()
    } else if (statePI.error) {
      toast.error(statePI.error)
    }
  }, [statePI])

  const isApproved = quotation.status === 'APPROVED'
  const isRejected = quotation.status === 'REJECTED'
  const isRequested = quotation.status === 'REQUESTED'
  const canCreateSO = isApproved && !quotation.salesOrder
  const canCreatePI = isApproved && !quotation.proformaInvoice
  const canEdit = isRequested && canApprove

  const formatDate = (date: Date | string) =>
    new Date(date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })

  const handleApprove = async () => {
    const res = await approveQuotationAction(quotation.id)
    if (res.success) {
      toast.success('Quotation approved — project moved to APPROVED')
      window.location.reload()
    } else {
      toast.error(res.error ?? 'Failed to approve quotation')
    }
  }

  const handleReject = async () => {
    const res = await rejectQuotationAction(quotation.id, rejectReason)
    if (res.success) {
      toast.success('Quotation rejected')
      setRejectOpen(false)
      setRejectReason('')
      window.location.reload()
    } else {
      toast.error(res.error ?? 'Failed to reject quotation')
    }
  }

  const handleClientSend = async (toEmail: string | undefined, cc: string[], subject: string, message: string) => {
    const res = await sendQuotationMailAction(quotation.id, toEmail, cc, subject, message)
    if (res.success) {
      toast.success(`Quotation ${quotation.quotationNumber} sent to client`)
      setClientSendOpen(false)
    } else {
      toast.error(res.error ?? 'Failed to send quotation to client')
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={quotation.quotationNumber}
        subtitle={`${quotation.customerName} · ${formatCurrency(quotation.totalAmount)}`}
        action={
          <>
            <Button asChild variant="outline" size="sm" className="gap-1.5">
              <Link href={`/api/quotes/${quotation.id}/pdf`} target="_blank" rel="noopener noreferrer">
                <Download className="h-4 w-4" />
                Download PDF
              </Link>
            </Button>
            {isRequested && canEdit && (
              <Button size="sm" onClick={handleApprove} title="Approve quotation">
                <Check className="h-3.5 w-3.5" />
              </Button>
            )}
            {isRequested && canApprove && (
              <Button size="sm" variant="outline" onClick={() => setRejectOpen(true)} title="Reject quotation">
                <X className="h-3.5 w-3.5" />
              </Button>
            )}
            {isApproved && (
              <Button size="sm" onClick={() => setClientSendOpen(true)} title="Send to client">
                <Mail className="h-3.5 w-3.5" />
              </Button>
            )}
            {isRequested && (
              <Button asChild size="sm" variant="outline">
                <Link href={`/quotes/${quotation.id}/edit`}>
                  <Plus className="h-3.5 w-3.5" /> Edit
                </Link>
              </Button>
            )}
          </>
        }
      />

      {isRejected && (
        <div className="p-4 bg-[#fee2e2] border border-[#dc2626] rounded-lg text-sm">
          <p className="text-[#991b1b] font-medium">Quotation rejected.</p>
          {quotation.rejectedReason && <p className="text-[#991b1b] mt-1">Reason: {quotation.rejectedReason}</p>}
        </div>
      )}

      {isRequested && canApprove && !isCreator && (
        <div className="p-4 bg-[#dcfce7] border border-[#16a34a] rounded-lg text-sm">
          <p className="text-[#166534] font-medium">Ready for approval.</p>
        </div>
      )}

      {isRequested && isCreator && canApprove && (
        <div className="p-4 bg-[#fef3c7] border border-[#f59e0b] rounded-lg text-sm">
          <p className="text-[#92400e] font-medium">You cannot approve your own quotation.</p>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)]">
            <div className="p-5 border-b border-[var(--color-border)]">
              <h3 className="text-sm font-medium text-[var(--color-text-main)]">Quotation Details</h3>
            </div>
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs text-[var(--color-text-muted)]">Status</label>
                  <Badge variant={
                    quotation.status === 'APPROVED' ? 'success' :
                    quotation.status === 'REJECTED' ? 'danger' :
                    quotation.status === 'SENT' ? 'info' : 'neutral'
                  }>{quotation.status}</Badge>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs text-[var(--color-text-muted)]">Date</label>
                  <p className="text-sm text-[var(--color-text-main)]">{formatDate(quotation.quotationDate)}</p>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs text-[var(--color-text-muted)]">Validity</label>
                  <p className="text-sm text-[var(--color-text-main)]">{formatDate(quotation.validityDate)}</p>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs text-[var(--color-text-muted)]">Sales Person</label>
                  <p className="text-sm text-[var(--color-text-main)]">{quotation.salespersonName}</p>
                </div>
              </div>

              <div className="pt-4 border-t border-[var(--color-border)]">
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge variant="secondary" className="text-[10px]">
                    {quotation.isInterState ? 'Inter-State (IGST)' : 'Intra-State (CGST+SGST)'}
                  </Badge>
                  {quotation.freightLabel && (
                    <Badge variant="outline" className="text-[10px]">{quotation.freightLabel}</Badge>
                  )}
                </div>
              </div>
            </div>
          </Card>

          <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)]">
            <div className="p-5 border-b border-[var(--color-border)] flex items-center justify-between">
              <h3 className="text-sm font-medium text-[var(--color-text-main)]">Items</h3>
              <span className="text-xs text-[var(--color-text-muted)]">{quotation.items?.length ?? 0} items</span>
            </div>
            <div className="p-5">
              {quotation.items && quotation.items.length > 0 ? (
                <div className="space-y-2">
                  {quotation.items.map((item: any, index: number) => (
                    <div key={item.id ?? index} className="border border-[var(--color-border)] rounded-lg p-4">
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex-1">
                          <p className="text-sm font-medium text-[var(--color-text-main)]">
                            {index + 1}. {item.productName}
                          </p>
                          <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
                            {item.hsnCode && `HSN: ${item.hsnCode}`}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-sm text-[var(--color-text-main)]">
                            {formatCurrency(item.totalAmount)}
                          </p>
                          <p className="text-xs text-[var(--color-text-muted)]">
                            {Number(item.quantity).toLocaleString('en-IN', { minimumFractionDigits: 3, maximumFractionDigits: 3 })} {item.unit} × {formatCurrency(item.unitPrice)}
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
                <span className="text-[var(--color-text-main)]">{formatCurrency(quotation.subtotal)}</span>
              </div>
              {quotation.isInterState ? (
                <div className="flex justify-between text-sm">
                  <span className="text-[var(--color-text-muted)]">IGST</span>
                  <span className="text-[var(--color-text-main)]">{formatCurrency(quotation.gstAmount)}</span>
                </div>
              ) : (
                <>
                  <div className="flex justify-between text-sm">
                    <span className="text-[var(--color-text-muted)]">CGST</span>
                    <span className="text-[var(--color-text-main)]">{formatCurrency(quotation.cgstAmount ?? quotation.gstAmount / 2)}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-xs text-[var(--color-text-muted)]">SGST</span>
                    <span className="text-[var(--color-text-main)]">{formatCurrency(quotation.sgstAmount ?? quotation.gstAmount / 2)}</span>
                  </div>
                </>
              )}
              {quotation.freightLabel && (
                <div className="flex justify-between text-sm">
                  <span className="text-[var(--color-text-muted)]">Freight</span>
                  <span className="text-[var(--color-text-main)]">{quotation.freightLabel}</span>
                </div>
              )}
              <div className="border-t border-[var(--color-border)] pt-2 flex justify-between text-lg font-medium">
                <span className="text-[var(--color-text-main)]">Grand Total</span>
                <span className="text-[var(--color-primary)]">{formatCurrency(quotation.totalAmount)}</span>
              </div>
            </div>
          </Card>

          {isApproved && (
            <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)] border-[var(--color-primary)]/30">
              <div className="p-5 border-b border-[var(--color-border)]">
                <h3 className="text-sm font-medium text-[var(--color-text-main)] flex items-center gap-2">
                  <ArrowRight className="h-4 w-4 text-[var(--color-primary)]" />
                  Create Sales Document
                </h3>
              </div>
              <div className="p-5 space-y-4">
                <div className="bg-[var(--color-bg-hover)]/50 rounded-lg p-4 text-sm text-[var(--color-text-muted)]">
                  <strong className="text-[var(--color-primary)]">Warning:</strong> This will mark the project as <strong>Won</strong> if it is not already Won.
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Button
                    onClick={handleCreateSO}
                    disabled={!canCreateSO || isSubmittingSO}
                    className="gap-2"
                  >
                    <FileText className="h-4 w-4" />
                    {isSubmittingSO ? 'Creating...' : 'Create Sales Order (SO)'}
                  </Button>
                  <Button
                    onClick={handleCreatePI}
                    disabled={!canCreatePI || isSubmittingPI}
                    variant="outline"
                    className="gap-2"
                  >
                    <FileCode className="h-4 w-4" />
                    {isSubmittingPI ? 'Creating...' : 'Create Proforma Invoice (PI)'}
                  </Button>
                </div>
                {!canCreateSO && <p className="text-xs text-[var(--color-text-muted)]">Sales Order already exists for this quotation</p>}
                {!canCreatePI && <p className="text-xs text-[var(--color-text-muted)]">Proforma Invoice already exists for this quotation</p>}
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
                <p className="text-sm font-medium text-[var(--color-text-main)]">{quotation.customerName}</p>
              </div>
              {quotation.contactName && (
                <div className="space-y-1.5">
                  <label className="text-xs text-[var(--color-text-muted)]">Contact</label>
                  <p className="text-sm text-[var(--color-text-main)]">{quotation.contactName}</p>
                </div>
              )}
              {quotation.contactEmail && (
                <div className="space-y-1.5">
                  <label className="text-xs text-[var(--color-text-muted)]">Email</label>
                  <a href={`mailto:${quotation.contactEmail}`} className="text-sm text-[var(--color-primary)] hover:underline">{quotation.contactEmail}</a>
                </div>
              )}
              {quotation.contactPhone && (
                <div className="space-y-1.5">
                  <label className="text-xs text-[var(--color-text-muted)]">Phone</label>
                  <p className="text-sm text-[var(--color-text-main)]">{quotation.contactPhone}</p>
                </div>
              )}
               {quotation.customerAddress && (
                 <div className="space-y-1.5">
                   <label className="text-xs text-[var(--color-text-muted)]">Address</label>
                   <p className="text-sm text-[var(--color-text-main)]">{quotation.customerAddress}</p>
                 </div>
               )}
               {quotation.customerState && (
                 <div className="space-y-1.5">
                   <label className="text-xs text-[var(--color-text-muted)]">State</label>
                   <p className="text-sm text-[var(--color-text-main)]">{quotation.customerState}</p>
                 </div>
               )}
               <div className="space-y-1.5">
                 <label className="text-xs text-[var(--color-text-muted)]">Quote To</label>
                 <p className="text-sm text-[var(--color-text-main)] whitespace-pre-line">{quotation.quoteToSnapshot ?? (quotation.company ? formatAddress(quotation.company) : quotation.customerAddress) ?? '-'}</p>
               </div>
               {quotation.deliveryAddressType === 'DIFFERENT' && (
                 <div className="space-y-1.5">
                   <label className="text-xs text-[var(--color-text-muted)]">Deliver To</label>
                   <p className="text-sm text-[var(--color-text-main)] whitespace-pre-line">{quotation.deliverToSnapshot ?? formatAddress({
                     address: quotation.deliveryAddress,
                     city: quotation.deliveryCity,
                     state: quotation.deliveryState,
                     country: quotation.deliveryCountry,
                     pinCode: quotation.deliveryPinCode,
                   })}</p>
                   {quotation.deliveryRecipientName && <p className="text-sm text-[var(--color-text-main)]">{quotation.deliveryRecipientName}</p>}
                   {quotation.deliveryRecipientPhone && <p className="text-sm text-[var(--color-text-main)]">Phone: {quotation.deliveryRecipientPhone}</p>}
                 </div>
               )}
              {quotation.customerGstin && (
                <div className="space-y-1.5">
                  <label className="text-xs text-[var(--color-text-muted)]">GSTIN</label>
                  <p className="text-sm text-[var(--color-text-main)] font-mono">{quotation.customerGstin}</p>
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
                <label className="text-xs text-[var(--color-text-muted)]">Project ID</label>
                <p className="font-mono text-sm text-[var(--color-text-main)]">{formatProjectId(deal.projectId)}</p>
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

      {isApproved && (
        <SendToClientDialog
          open={clientSendOpen}
          onOpenChange={setClientSendOpen}
          quotationId={quotation.id}
          defaultTo={quotation.contactEmail ?? ''}
          quotationNumber={quotation.quotationNumber}
          customerName={quotation.customerName}
          onSent={handleClientSend}
        />
      )}

      {rejectOpen && (
        <Dialog open onOpenChange={setRejectOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Reject Quotation</DialogTitle>
            </DialogHeader>
            <Textarea
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              rows={3}
              placeholder="Rejection reason is required"
              className="mb-4"
            />
            <DialogFooter>
              <Button onClick={() => setRejectOpen(false)} variant="outline" size="sm">
                Cancel
              </Button>
              <Button onClick={handleReject} disabled={!rejectReason.trim()} size="sm">
                Reject
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  )
}
