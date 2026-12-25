'use client'

import { formatCurrency } from '@/lib/utils'

export interface QuotationDocumentOrg {
  name?: string | null
  logo?: string | null
  address?: string | null
  phone?: string | null
  email?: string | null
  gstin?: string | null
  bankAccountName?: string | null
  bankName?: string | null
  bankBranch?: string | null
  bankAccountNo?: string | null
  bankIfsc?: string | null
}

export interface QuotationDocumentItem {
  productName: string
  supplierGroup?: string | null
  hsnCode?: string | null
  quantity: number
  unit: string
  unitPrice: number
  gstRate: number
  taxableAmount: number
  gstAmount: number
  totalAmount: number
}

export interface QuotationDocumentData {
  quotationNumber: string
  customerName: string
  contactName?: string | null
  contactPhone?: string | null
  contactEmail?: string | null
  customerGstin?: string | null
  customerAddress?: string | null
  customerState?: string | null
  quotationDate: Date | string | null
  validityDate: Date | string | null
  salespersonName: string
  isInterState: boolean
  subtotal: number
  gstAmount: number
  cgstAmount?: number | null
  sgstAmount?: number | null
  totalAmount: number
  freightLabel?: string | null
  termsSnapshot?: string | null
  sellerSnapshot?: QuotationDocumentOrg | null
  organization?: QuotationDocumentOrg | null
  items: QuotationDocumentItem[]
}

function fmtDate(date: Date | string | null | undefined): string {
  if (!date) return '-'
  return new Date(date).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

export function QuotationDocument({ quotation }: { quotation: QuotationDocumentData }) {
  const org = quotation.sellerSnapshot ?? quotation.organization ?? {}
  const sellerName = org.name ?? 'Kawman ExAct'
  const sellerAddress = org.address ?? ''
  const sellerPhone = org.phone ?? ''
  const sellerEmail = org.email ?? ''
  const sellerGstin = org.gstin ?? ''
  const hasSellerAddress = Boolean(sellerAddress)
  const hasSellerPhone = Boolean(sellerPhone)
  const hasSellerEmail = Boolean(sellerEmail)
  const hasSellerGstin = Boolean(sellerGstin)

  const hasSupplier = quotation.items.some((i) => Boolean(i.supplierGroup))
  const hasPaymentTerm = Boolean(quotation.termsSnapshot)

  const cgst = quotation.cgstAmount ?? quotation.gstAmount / 2
  const sgst = quotation.sgstAmount ?? quotation.gstAmount / 2

  return (
    <div className="bg-white text-[var(--color-text-main)] min-h-[90vh] p-8 md:p-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-6 mb-10 border-b-2 border-[var(--color-border)] pb-6">
        <div className="flex flex-col gap-2 md:flex-row md:items-center gap-4 min-w-0">
          {org.logo && (
            <img
              src={org.logo}
              alt="Organisation logo"
              className="h-12 w-auto object-contain shrink-0"
              onError={(e) => {
                ;(e.target as HTMLImageElement).style.display = 'none'
              }}
            />
          )}
          <div className="space-y-1">
            <h1 className="text-[22px] font-bold tracking-tight text-[var(--color-primary)]">
              {sellerName || 'Kawman ExAct'}
            </h1>
            {hasSellerAddress && <p className="text-sm text-[var(--color-text-muted)]">{sellerAddress}</p>}
            <div className="flex items-center gap-3 text-sm text-[var(--color-text-muted)]">
              {hasSellerPhone && <span>{sellerPhone}</span>}
              {hasSellerPhone && hasSellerEmail && <span className="text-[var(--color-text-muted)]">·</span>}
              {hasSellerEmail && <span>{sellerEmail}</span>}
            </div>
            {hasSellerGstin && <p className="text-sm text-[var(--color-text-muted)] font-mono">GSTIN: {sellerGstin}</p>}
          </div>
        </div>

        <div className="flex flex-col items-end gap-1 min-w-[14rem]">
          <h2 className="text-[20px] font-bold text-[var(--color-primary)]">QUOTATION</h2>
          <p className="text-sm font-medium text-[var(--color-text-muted)]">
            # QN: {quotation.quotationNumber}
          </p>
        </div>
      </div>

      {/* Quote To / customer details row */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
        <div className="space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-text-muted)]">Quote To</p>
          <p className="text-sm font-medium">{quotation.customerName}</p>
          {quotation.contactName && <p className="text-sm">{quotation.contactName}</p>}
          {quotation.customerAddress && <p className="text-sm text-[var(--color-text-muted)]">{quotation.customerAddress}</p>}
          {quotation.contactPhone && <p className="text-sm">Phone: {quotation.contactPhone}</p>}
          {quotation.customerGstin && <p className="text-sm font-mono">GSTIN: {quotation.customerGstin}</p>}
        </div>
        <div className="space-y-1 text-right">
          <p className="text-sm"><span className="text-[var(--color-text-muted)]">Date:</span> {fmtDate(quotation.quotationDate)}</p>
          <p className="text-sm"><span className="text-[var(--color-text-muted)]">Validity:</span> {fmtDate(quotation.validityDate)}</p>
          {hasPaymentTerm && <p className="text-sm"><span className="text-[var(--color-text-muted)]">Payment Term:</span> {quotation.salespersonName}</p>}
        </div>
      </div>

      {/* Items table */}
      <div className="overflow-x-auto mb-6 border border-[var(--color-border)] rounded-lg">
        <table className="w-full text-sm border-collapse">
          <thead className="bg-[var(--color-primary)] text-white text-[10px] uppercase tracking-wider">
            <tr>
              <th className="px-3 py-2 text-left">S.No</th>
              <th className="px-3 py-2 text-left">Product</th>
              {hasSupplier && <th className="px-3 py-2 text-left">Supplier</th>}
              <th className="px-3 py-2 text-center">HSN/SAC</th>
              <th className="px-3 py-2 text-center">Quantity</th>
              <th className="px-3 py-2 text-center">UOM</th>
              <th className="px-3 py-2 text-right">Rate</th>
              <th className="px-3 py-2 text-center">GST %</th>
              <th className="px-3 py-2 text-right">GST Amount</th>
              <th className="px-3 py-2 text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--color-border)]">
            {quotation.items.map((item, index) => (
              <tr key={item.productName + index} className="hover:bg-[var(--color-bg-hover)]/50">
                <td className="px-3 py-2 text-center">{index + 1}</td>
                <td className="px-3 py-2">{item.productName}</td>
                {hasSupplier && (
                  <td className="px-3 py-2 text-center">{item.supplierGroup ?? '—'}</td>
                )}
                <td className="px-3 py-2 text-center">{item.hsnCode ?? '—'}</td>
                <td className="px-3 py-2 text-center">{Number(item.quantity).toLocaleString('en-IN', { minimumFractionDigits: 3, maximumFractionDigits: 3 })}</td>
                <td className="px-3 py-2 text-center">{item.unit}</td>
                <td className="px-3 py-2 text-right">{formatCurrency(item.unitPrice)}</td>
                <td className="px-3 py-2 text-center">{item.gstRate}%</td>
                <td className="px-3 py-2 text-right">{formatCurrency(item.gstAmount)}</td>
                <td className="px-3 py-2 text-right">{formatCurrency(item.totalAmount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Totals */}
      <div className="flex justify-end mb-8">
        <table className="text-right text-sm">
          <tbody>
            <tr>
              <td className="px-2 py-1 text-[var(--color-text-muted)]">Subtotal</td>
              <td className="px-4 py-1">{formatCurrency(quotation.subtotal)}</td>
            </tr>
            {quotation.isInterState ? (
              <tr>
                <td className="px-2 py-1 text-[var(--color-text-muted)]">IGST</td>
                <td className="px-4 py-1">{formatCurrency(quotation.gstAmount)}</td>
              </tr>
            ) : (
              <>
                <tr>
                  <td className="px-2 py-1 text-[var(--color-text-muted)]">CGST</td>
                  <td className="px-4 py-1">{formatCurrency(cgst)}</td>
                </tr>
                <tr>
                  <td className="px-2 py-1 text-[var(--color-text-muted)]">SGST</td>
                  <td className="px-4 py-1">{formatCurrency(sgst)}</td>
                </tr>
              </>
            )}
            {quotation.freightLabel && (
              <tr>
                <td className="px-2 py-1 text-[var(--color-text-muted)]">Freight</td>
                <td className="px-4 py-1">{quotation.freightLabel}</td>
              </tr>
            )}
            <tr className="border-t-2 border-[var(--color-primary)] pt-2 font-bold">
              <td className="px-2 py-1">Grand Total</td>
              <td className="px-4 py-1 text-[var(--color-primary)]">{formatCurrency(quotation.totalAmount)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Bank details */}
      {(org.bankAccountName || org.bankName || org.bankBranch || org.bankAccountNo || org.bankIfsc) && (
        <div className="mb-6 border border-[var(--color-border)] rounded-lg p-5">
          <h3 className="text-sm font-bold text-[var(--color-primary)] mb-3">Bank Details</h3>
          <div className="space-y-1 text-sm">
            {org.bankAccountName && <p><span className="text-[var(--color-text-muted)]">Account Name:</span> {org.bankAccountName}</p>}
            {org.bankName && <p><span className="text-[var(--color-text-muted)]">Bank:</span> {org.bankName}</p>}
            {org.bankBranch && <p><span className="text-[var(--color-text-muted)]">Branch:</span> {org.bankBranch}</p>}
            {org.bankAccountNo && <p><span className="text-[var(--color-text-muted)]">A/c No:</span> {org.bankAccountNo}</p>}
            {org.bankIfsc && <p><span className="text-[var(--color-text-muted)]">IFSC:</span> {org.bankIfsc}</p>}
          </div>
        </div>
      )}

      {/* Terms */}
      {hasPaymentTerm && quotation.termsSnapshot && (
        <div className="mb-6 border border-[var(--color-border)] rounded-lg p-5">
          <h3 className="text-sm font-bold text-[var(--color-primary)] mb-3">Terms and Conditions</h3>
          <div className="text-sm text-[var(--color-text-muted)] whitespace-pre-wrap line-clamp-6">
            {quotation.termsSnapshot}
          </div>
        </div>
      )}

      {/* Footer */}
      <div className="pt-8 border-t border-[var(--color-border)] text-xs text-[var(--color-text-muted)] space-y-2">
        <p>Looking forward for your business.</p>
        <p>This is a digitally generated document. No signature required.</p>
      </div>
    </div>
  )
}
