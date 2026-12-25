'use client'

import { formatCurrency } from '@/lib/utils'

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

const BROWN = '#5A3420'
const BROWN_HOVER = '#452718'
const DARK = '#0f172a'
const MUTED = '#475569'
const BORDER = '#cbd5e1'

function fmtDate(date: Date | string | null | undefined): string {
  if (!date) return '-'
  return new Date(date).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

function inr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)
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
  const hasBank = Boolean(org.bankAccountName || org.bankName || org.bankBranch || org.bankAccountNo || org.bankIfsc)
  const hasPaymentTerm = Boolean(quotation.termsSnapshot)

  const cgst = quotation.cgstAmount ?? quotation.gstAmount / 2
  const sgst = quotation.sgstAmount ?? quotation.gstAmount / 2

  return (
    <div className="bg-[#ffffff] text-[#0f172a] min-h-[90vh] p-8 md:p-12">
      {/* Header: logo + org details left; QUOTATION + number + dates right */}
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 mb-2 border-b-2 border-[#5A3420] pb-4">
        <div className="flex items-start gap-4 min-w-0">
          {org.logo ? (
            <img
              src={org.logo}
              alt="Organisation logo"
              className="h-12 w-auto object-contain shrink-0"
              onError={(e) => {
                ;(e.target as HTMLImageElement).src = '/KAWMANLOGO.png'
                ;(e.target as HTMLImageElement).style.display = 'block'
              }}
            />
          ) : (
            <img src="/KAWMANLOGO.png" alt="Organisation logo" className="h-12 w-auto object-contain shrink-0" />
          )}
          <div className="space-y-1">
            <h1 className="text-[20px] font-bold tracking-tight text-[#5A3420]">{sellerName}</h1>
            {hasSellerAddress && <p className="text-sm text-[#475569]">{sellerAddress}</p>}
            <div className="flex items-center gap-2 text-sm text-[#475569]">
              {hasSellerPhone && <span>{sellerPhone}</span>}
              {hasSellerPhone && hasSellerEmail && <span className="text-[#64748b]">·</span>}
              {hasSellerEmail && <span>{sellerEmail}</span>}
            </div>
            {hasSellerGstin && <p className="text-sm text-[#475569] font-mono">GSTIN: {sellerGstin}</p>}
          </div>
        </div>
        <div className="text-right flex flex-col gap-1 min-w-[16rem]">
          <h2 className="text-[20px] font-bold text-[#5A3420]">QUOTATION</h2>
          <p className="text-sm font-medium text-[#0f172a]"># QN: {quotation.quotationNumber}</p>
          <p className="text-sm text-[#475569]"><span className="text-[#64748b]">Date:</span> {fmtDate(quotation.quotationDate)}</p>
          <p className="text-sm text-[#475569]"><span className="text-[#64748b]">Validity:</span> {fmtDate(quotation.validityDate)}</p>
        </div>
      </div>

      {/* Quote To / customer details block */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
        <div className="space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748b]">Quote To</p>
          <p className="text-sm font-medium text-[#0f172a]">{quotation.customerName}</p>
          {quotation.contactName && <p className="text-sm text-[#0f172a]">{quotation.contactName}</p>}
          {quotation.customerAddress && <p className="text-sm text-[#475569]">{quotation.customerAddress}</p>}
          {quotation.contactPhone && <p className="text-sm text-[#0f172a]">Phone: {quotation.contactPhone}</p>}
          {quotation.customerGstin && <p className="text-sm text-[#475569] font-mono">GSTIN: {quotation.customerGstin}</p>}
        </div>
        <div className="space-y-1 text-right">
          {quotation.salespersonName && <p className="text-sm text-[#475569]"><span className="text-[#64748b]">Salesperson:</span> {quotation.salespersonName}</p>}
          {quotation.customerState && <p className="text-sm text-[#475569]"><span className="text-[#64748b]">State:</span> {quotation.customerState}</p>}
        </div>
      </div>

      {/* Items table */}
      <div className="overflow-x-auto mb-8 border border-[#cbd5e1] rounded-lg">
        <table className="w-full text-sm border-collapse">
          <thead className="bg-[#5A3420] text-white text-[10px] uppercase tracking-wider">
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
          <tbody className="divide-y divide-[#cbd5e1]">
            {quotation.items.map((item, index) => (
              <tr key={item.productName + index} className="text-[#0f172a]">
                <td className="px-3 py-2 text-center">{index + 1}</td>
                <td className="px-3 py-2">{item.productName}</td>
                {hasSupplier && (
                  <td className="px-3 py-2 text-center">{item.supplierGroup ?? '—'}</td>
                )}
                <td className="px-3 py-2 text-center">{item.hsnCode ?? '—'}</td>
                <td className="px-3 py-2 text-center">{Number(item.quantity).toLocaleString('en-IN', { minimumFractionDigits: 3, maximumFractionDigits: 3 })}</td>
                <td className="px-3 py-2 text-center">{item.unit}</td>
                <td className="px-3 py-2 text-right">{inr(item.unitPrice)}</td>
                <td className="px-3 py-2 text-center">{item.gstRate}%</td>
                <td className="px-3 py-2 text-right">{inr(item.gstAmount)}</td>
                <td className="px-3 py-2 text-right">{inr(item.totalAmount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Totals section */}
      <div className="flex justify-end mb-8">
        <table className="text-right text-sm">
          <tbody>
            <tr>
              <td className="px-2 py-1 text-[#475569]">Subtotal</td>
              <td className="px-4 py-1 text-[#0f172a]">{inr(quotation.subtotal)}</td>
            </tr>
            {quotation.isInterState ? (
              <tr>
                <td className="px-2 py-1 text-[#475569]">IGST</td>
                <td className="px-4 py-1 text-[#0f172a]">{inr(quotation.gstAmount)}</td>
              </tr>
            ) : (
              <>
                <tr>
                  <td className="px-2 py-1 text-[#475569]">CGST</td>
                  <td className="px-4 py-1 text-[#0f172a]">{inr(cgst)}</td>
                </tr>
                <tr>
                  <td className="px-2 py-1 text-[#475569]">SGST</td>
                  <td className="px-4 py-1 text-[#0f172a]">{inr(sgst)}</td>
                </tr>
              </>
            )}
            {quotation.freightLabel && (
              <tr>
                <td className="px-2 py-1 text-[#475569]">Freight</td>
                <td className="px-4 py-1 text-[#0f172a]">{quotation.freightLabel}</td>
              </tr>
            )}
            <tr className="border-t-2 border-[#5A3420] pt-2 font-bold">
              <td className="px-2 py-1 text-[#0f172a]">Grand Total</td>
              <td className="px-4 py-1 text-[#5A3420] font-bold">{inr(quotation.totalAmount)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Bank details */}
      {hasBank && (
        <div className="mb-8 border border-[#cbd5e1] rounded-lg p-5">
          <h3 className="text-sm font-bold text-[#5A3420] mb-3">Bank Details</h3>
          <div className="space-y-1 text-sm">
            {org.bankAccountName && <p><span className="text-[#475569]">Account Name:</span> {org.bankAccountName}</p>}
            {org.bankName && <p><span className="text-[#475569]">Bank:</span> {org.bankName}</p>}
            {org.bankBranch && <p><span className="text-[#475569]">Branch:</span> {org.bankBranch}</p>}
            {org.bankAccountNo && <p><span className="text-[#475569]">A/c No:</span> {org.bankAccountNo}</p>}
            {org.bankIfsc && <p><span className="text-[#475569]">IFSC:</span> {org.bankIfsc}</p>}
          </div>
        </div>
      )}

      {/* Terms */}
      {hasPaymentTerm && quotation.termsSnapshot && (
        <div className="mb-8 border border-[#cbd5e1] rounded-lg p-5">
          <h3 className="text-sm font-bold text-[#5A3420] mb-3">Terms and Conditions</h3>
          <div className="text-sm text-[#475569] whitespace-pre-wrap line-clamp-6">
            {quotation.termsSnapshot}
          </div>
        </div>
      )}

      {/* Footer */}
      <div className="pt-8 border-t border-[#cbd5e1] text-xs text-[#64748b] space-y-2">
        <p>Looking forward for your business.</p>
        <p>This is a digitally generated document. No signature required.</p>
      </div>
    </div>
  )
}
