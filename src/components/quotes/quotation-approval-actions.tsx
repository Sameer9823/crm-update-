'use client'

import { useState } from 'react'
import { formatAddress } from '@/lib/address'
import { Button } from '@/components/ui/button'
import { toast } from 'sonner'

function fmtDate(d: Date | string | null | undefined): string {
  if (!d) return '-'
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

function inr(amount: number | null | undefined): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount ?? 0)
}

function nonEmpty(value: unknown): string | null {
  if (value === null || value === undefined) return null
  const s = String(value).trim()
  return s === '' ? null : s
}

interface QuotationApprovalActionsProps {
  quotation: any
  token: string
  preSelectAction?: string
}

export function QuotationApprovalActions({ quotation, token, preSelectAction }: QuotationApprovalActionsProps) {
  const [rejectReason, setRejectReason] = useState('')
  const [rejectOpen, setRejectOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<'approve' | 'reject' | null>(null)
  const [preSelected, setPreSelected] = useState<'approve' | 'reject' | null>(
    preSelectAction === 'approve' ? 'approve' : preSelectAction === 'reject' ? 'reject' : null
  )

  const seller = quotation.sellerSnapshot ?? {}
  const sellerName = seller.name ?? 'Kawman ExAct'
  const sellerAddress = seller.address ?? ''
  const sellerGstin = seller.gstin ?? ''

  const baseUrl = typeof window !== 'undefined' ? window.location.origin : ''
  const apiUrl = `${baseUrl}/api/quotes/approval/${encodeURIComponent(token)}`

  const status = quotation.status
  const alreadyDecided = status !== 'REQUESTED'

  const quoteTo = nonEmpty(quotation.quoteToSnapshot) ||
    nonEmpty(`${quotation.customerName ?? ''}\n${formatAddress(quotation.company ?? null) ?? ''}`) ||
    '-'
  const deliverTo = quotation.deliveryAddressType === 'DIFFERENT'
    ? (nonEmpty(quotation.deliverToSnapshot) ||
       nonEmpty(formatAddress({
         address: quotation.deliveryAddress,
         city: quotation.deliveryCity,
         state: quotation.deliveryState,
         country: quotation.deliveryCountry,
         pinCode: quotation.deliveryPinCode,
       })) ||
       '-')
    : null

  const itemTotal = quotation.items?.reduce((sum: number, item: any) => sum + Number(item.totalAmount ?? 0), 0) ?? 0
  const taxableTotal = Number(quotation.taxableTotal ?? quotation.totalAmount ?? itemTotal)
  const gstAmount = Number(quotation.gstAmount ?? 0)
  const isInterState = Boolean(quotation.isInterState)
  const freight = quotation.freightAmount != null ? Number(quotation.freightAmount) : null
  const grandTotal = Number(quotation.grandTotal ?? quotation.totalAmount ?? itemTotal)

  const expired = quotation.validityDate ? new Date(quotation.validityDate).getTime() < Date.now() : false

  async function postDecision(decision: 'approve' | 'reject', reason?: string) {
    setLoading(true)
    try {
      const form = new FormData()
      form.append('decision', decision)
      if (reason) form.append('reason', reason)
      const res = await fetch(apiUrl, { method: 'POST', body: form })
      if (!res.ok) {
        const text = await res.text()
        throw new Error(text || 'Decision could not be recorded')
      }
      setResult(decision)
      toast.success(`Quotation ${decision === 'approve' ? 'approved' : 'rejected'}`)
      if (decision === 'reject') {
        setRejectOpen(false)
        setRejectReason('')
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to record decision')
    } finally {
      setLoading(false)
    }
  }

  // Final confirmation view
  if (result) {
    return (
      <main className="mx-auto w-full max-w-3xl p-4 md:p-8">
        <div className="rounded-xl border bg-white p-5 shadow-sm md:p-8">
          <p className="text-sm text-slate-900">
            Quotation {quotation.quotationNumber} {result === 'approve' ? 'approved' : 'rejected'}. You can close this page.
          </p>
        </div>
      </main>
    )
  }

  if (alreadyDecided) {
    return (
      <main className="mx-auto w-full max-w-3xl p-4 md:p-8">
        <div className="rounded-xl border bg-white p-5 shadow-sm md:p-8">
          <p className="text-sm text-slate-600" role="status">
            This quotation has already been {status.toLowerCase()}. No further action is needed.
          </p>
        </div>
      </main>
    )
  }

  return (
    <main className="mx-auto w-full max-w-3xl p-4 md:p-8">
      <div className="rounded-xl border bg-white p-5 shadow-sm md:p-8">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Quotation approval</p>
        <h1 className="mt-1 text-2xl font-semibold text-slate-900">
          Approval needed: Quotation {quotation.quotationNumber} - {quotation.customerName}
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Review the quotation details below and choose Approve or Reject. This link can be used once and expires in 7 days.
        </p>

        {expired && (
          <div role="alert" className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
            This quotation validity has expired.
          </div>
        )}

        <div className="mt-6 grid grid-cols-1 gap-4 text-sm md:grid-cols-2">
          <div><span className="text-slate-600">Customer:</span> <strong className="text-slate-900">{quotation.customerName}</strong></div>
          <div><span className="text-slate-600">Location:</span> <span className="text-slate-900">{quotation.customerLocation ?? '-'}</span></div>
          <div><span className="text-slate-600">Contact:</span> <span className="text-slate-900">{quotation.contactName ?? '-'}</span></div>
          <div><span className="text-slate-600">Sales person:</span> <span className="text-slate-900">{quotation.salespersonName}</span></div>
          <div><span className="text-slate-600">Quote Date:</span> <span className="text-slate-900">{fmtDate(quotation.quotationDate)}</span></div>
          <div><span className="text-slate-600">Validity:</span> <span className="text-slate-900">{fmtDate(quotation.validityDate)}</span></div>
          <div><span className="text-slate-600">Delivery Date:</span> <span className="text-slate-900">{fmtDate(quotation.deliveryDate)}</span></div>
          <div className="md:col-span-2"><span className="text-slate-600">Quote To:</span> <span className="whitespace-pre-line text-slate-900">{quoteTo}</span></div>
          {deliverTo && (
            <div className="md:col-span-2"><span className="text-slate-600">Deliver To:</span> <span className="whitespace-pre-line text-slate-900">{deliverTo}</span></div>
          )}
        </div>

        <div className="mt-6 rounded-lg border border-slate-200 p-4 text-sm">
          <p className="font-semibold text-slate-900 mb-2">From</p>
          <p className="text-slate-900">{sellerName}</p>
          {sellerAddress && <p className="text-slate-600 whitespace-pre-line">{sellerAddress}</p>}
          {sellerGstin && <p className="text-slate-600">GSTIN: {sellerGstin}</p>}
        </div>

        {quotation.items && quotation.items.length > 0 && (
          <div className="mt-6">
            <h2 className="text-base font-semibold text-slate-900">Items</h2>
            <div className="overflow-x-auto">
              <table className="mt-2 w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-white bg-[#5A3420]">
                    <th className="py-2 pr-2">Product</th>
                    <th className="py-2 pr-2">HSN/SAC</th>
                    <th className="py-2 pr-2 text-right">Qty</th>
                    <th className="py-2 pr-2">UOM</th>
                    <th className="py-2 pr-2 text-right">Rate</th>
                    <th className="py-2 pr-2 text-center">GST %</th>
                    <th className="py-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {quotation.items.map((item: any, index: number) => (
                    <tr key={`${item.productName}-${index}`} className="border-b">
                      <td className="py-2 pr-2 text-slate-900">{item.productName}</td>
                      <td className="py-2 pr-2 text-slate-900">{item.hsnCode ?? '-'}</td>
                      <td className="py-2 pr-2 text-right text-slate-900">{Number(item.quantity)}</td>
                      <td className="py-2 pr-2 text-slate-900">{item.unit}</td>
                      <td className="py-2 pr-2 text-right text-slate-900">{inr(item.unitPrice)}</td>
                      <td className="py-2 pr-2 text-center text-slate-900">{item.gstRate != null ? Number(item.gstRate) : '-'}%</td>
                      <td className="py-2 text-right text-slate-900">{inr(item.totalAmount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-3 text-right text-sm space-y-1">
                <p className="text-slate-600">Taxable total: {inr(taxableTotal)}</p>
                {isInterState ? (
                  <p className="text-slate-600">IGST: {inr(gstAmount)}</p>
                ) : (
                  <>
                    <p className="text-slate-600">CGST: {inr(gstAmount / 2)}</p>
                    <p className="text-slate-600">SGST: {inr(gstAmount / 2)}</p>
                  </>
                )}
                {freight != null && freight > 0 && (
                  <p className="text-slate-600">Freight: {inr(freight)}</p>
                )}
                <p className="font-semibold text-slate-900">Grand total: {inr(grandTotal)}</p>
              </div>
            </div>
          </div>
        )}

        <div className="mt-6 grid grid-cols-1 gap-3 md:grid-cols-2">
          <button
            type="button"
            onClick={() => postDecision('approve')}
            disabled={loading}
            className="w-full min-h-[44px] rounded-md bg-[#5A3420] px-4 py-3 text-sm font-medium text-white hover:bg-[#452718] disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5A3420]"
          >
            {loading ? 'Approving…' : (preSelected === 'approve' ? 'Approve Quotation (selected)' : 'Approve Quotation')}
          </button>
          <button
            type="button"
            onClick={() => setRejectOpen(true)}
            disabled={loading}
            className="w-full min-h-[44px] rounded-md border border-red-600 bg-white px-4 py-3 text-sm font-medium text-red-600 hover:bg-red-600 hover:text-white disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
          >
            {loading ? 'Rejecting…' : 'Reject Quotation'}
          </button>
        </div>

        <p className="mt-4 text-xs text-slate-500">
          Approving or rejecting will notify the sender. By submitting, you confirm this decision.
        </p>

        {rejectOpen && (
          <div className="mt-6 rounded-xl border bg-white p-5 shadow-sm">
            <h2 className="text-base font-semibold text-slate-900 mb-4">Reject Quotation</h2>
            <form onSubmit={(e) => { e.preventDefault(); if (rejectReason.trim()) postDecision('reject', rejectReason) }}>
              <label className="block text-sm font-medium mb-2 text-slate-700" htmlFor="reject-reason">Rejection reason *</label>
              <textarea
                id="reject-reason"
                name="reason"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                required
                rows={3}
                className="w-full rounded-md border p-2 text-sm mb-3"
              />
              <button
                type="submit"
                disabled={loading || !rejectReason.trim()}
                className="w-full min-h-[44px] rounded-md border border-red-600 bg-white px-4 py-3 text-sm font-medium text-red-600 hover:bg-red-600 hover:text-white disabled:opacity-50"
              >
                {loading ? 'Rejecting…' : 'Reject Quotation'}
              </button>
              <button
                type="button"
                onClick={() => setRejectOpen(false)}
                className="mt-2 w-full min-h-[44px] rounded-md border bg-white px-4 py-3 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
            </form>
          </div>
        )}
      </div>
    </main>
  )
}
