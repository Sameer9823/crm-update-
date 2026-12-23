import { notFound } from 'next/navigation'
import { MainLayout } from '@/components/layout'
import { PageHeader } from '@/components/crm/page-header'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { getQuotationByIdAction } from '@/app/quotes/actions'
import { requireApiSession } from '@/lib/session'
import { PERMISSIONS } from '@/lib/permissions-data'
import { formatCurrency } from '@/lib/utils'
import { Plus, FileText, FileCode, ArrowRight, ExternalLink, Download } from 'lucide-react'
import Link from 'next/link'
import { createSalesDocumentAction } from '@/app/orders/actions'
import { useActionState, useTransition } from 'react'
import { toast } from 'sonner'

interface QuotationViewPageProps {
  params: Promise<{ id: string }>
}

export const metadata = { title: 'Quotation | Kawman ExAct' }

function QuotationViewClient({ quotation, deal }: { quotation: any; deal: any }) {
  const [isSubmittingSO, startTransitionSO] = useTransition()
  const [isSubmittingPI, startTransitionPI] = useTransition()
  const [stateSO, formActionSO] = useActionState(createSalesDocumentAction, { success: false })
  const [statePI, formActionPI] = useActionState(createSalesDocumentAction, { success: false })

  const handleCreateSO = () => {
    startTransitionSO(() => {
      formActionSO({
        quotationId: quotation.id,
        type: 'SALES_ORDER',
        docDate: new Date().toISOString().split('T')[0],
      })
    })
  }

  const handleCreatePI = () => {
    startTransitionPI(() => {
      formActionPI({
        quotationId: quotation.id,
        type: 'PROFORMA_INVOICE',
        docDate: new Date().toISOString().split('T')[0],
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
  const canCreateSO = isApproved && !quotation.salesOrder
  const canCreatePI = isApproved && !quotation.proformaInvoice

  const formatDate = (date: Date | string) =>
    new Date(date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })

  return (
    <div className="space-y-6">
      <PageHeader
        title={quotation.quotationNumber}
        subtitle={`${quotation.customerName} · ${formatCurrency(quotation.totalAmount)}`}
        action={
          <>
            <Button asChild variant="outline" size="sm" className="gap-1.5">
              <a href={`/api/quotes/${quotation.id}/pdf`} target="_blank" rel="noopener noreferrer">
                <Download className="h-4 w-4" />
                Download PDF
              </a>
            </Button>
          </>
        }
      />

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
                            {item.hsnCode && `HSN: ${item.hsnCode} · `}{item.supplierGroup ?? ''}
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
                    <span className="text-[var(--color-text-muted)]">SGST</span>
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
    </div>
  )
}

import { useEffect } from 'react'

export default async function QuotationViewPage({ params }: QuotationViewPageProps) {
  const { id } = await params

  const quotation = await getQuotationByIdAction(id)
  if (!quotation) notFound()

  const deal = await prisma.deal.findFirst({
    where: { id: quotation.dealId, organizationId: quotation.organizationId },
    select: { id: true, name: true, stage: true, value: true },
  })

  if (!deal) notFound()

  return (
    <MainLayout>
      <QuotationViewClient quotation={quotation} deal={deal} />
    </MainLayout>
  )
}