'use client'

import { useState } from 'react'
import { formatAddress } from '@/lib/address'
import { Button } from '@/components/ui/button'
import { toast } from 'sonner'

const BROWN = '#5A3420'
const BROWN_HOVER = '#452718'
const CREAM = '#F5F1EA'
const DARK = '#0f172a'
const MUTED = '#475569'
const BORDER = '#cbd5e1'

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

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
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
  const [preSelected, setPreSelected] = useState<'approve' | 'reject' | null>(null)

  const seller = quotation.sellerSnapshot ?? {}
  const sellerName = seller.name ?? 'Kawman ExAct'
  const sellerAddress = seller.address ?? ''
  const sellerPhone = seller.phone ?? ''
  const sellerEmail = seller.email ?? ''
  const sellerGstin = seller.gstin ?? ''
  const cgst: number = Number(quotation.gstAmount ?? 0) / 2
  const sgst: number = Number(quotation.gstAmount ?? 0) / 2

  const baseUrl = typeof window !== 'undefined' ? window.location.origin : ''
  const apiUrl = `${baseUrl}/api/quotes/approval/${encodeURIComponent(token)}`

  const status = quotation.status

  // Pre-select based on ?action= param (user still must click)
  if (preSelected === null && preSelectAction === 'approve') {
    setPreSelected('approve')
  }
  if (preSelected === null && preSelectAction === 'reject') {
    setPreSelected('reject')
  }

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

  const alreadyDecided = status !== 'REQUESTED'

  // State banner messages
  let banner: React.ReactNode = null
  if (result === 'approve') {
    banner = (
      <div className="bg-[#dcfce7] border border-[#16a34a] rounded-lg p-4 text-sm">
        <p className="text-[#166534] font-medium">Quotation approved successfully.</p>
      </div>
    )
  } else if (result === 'reject') {
    banner = (
      <div className="bg-[#fee2e2] border border-[#dc2626] rounded-lg p-4 text-sm">
        <p className="text-[#991b1b] font-medium">Quotation rejected.</p>
      </div>
    )
  } else if (alreadyDecided) {
    banner = (
      <div className="bg-[#fef3c7] border border-[#f59e0b] rounded-lg p-4 text-sm">
        <p className="text-[#92400e] font-medium">This quotation has already been decided.</p>
      </div>
    )
  }

  const itemTotal = quotation.items?.reduce((sum: number, item: any) => sum + Number(item.totalAmount ?? 0), 0) ?? 0
  const total = Number(quotation.totalAmount ?? itemTotal)

  return (
    <main className="mx-auto w-full max-w-3xl p-4 md:p-8">
      <div className="rounded-xl border bg-white p-5 shadow-sm md:p-8">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Quotation approval</p>
        <h1 className="mt-1 text-2xl font-semibold">Approval needed: Quotation {escapeHtml(quotation.quotationNumber)} - {escapeHtml(quotation.customerName)}</h1>
        <p className="mt-2 text-sm text-slate-600">
          Review the quotation details below and choose Approve or Reject. This link can be used once and expires in 7 days.
        </p>

        {banner && <div className="mt-6">{banner}</div>}

        {!alreadyDecided && result === null && (
          <div className="mt-6 grid grid-cols-1 gap-4 text-sm md:grid-cols-2">
            <div><span className="text-slate-500">Customer:</span> <strong>{escapeHtml(quotation.customerName)}</strong></div>
            <div><span className="text-slate-500">Location:</span> {escapeHtml(quotation.customerLocation ?? '-')}</div>
            <div><span className="text-slate-500">Contact:</span> {escapeHtml(quotation.contactName ?? '-')}</div>
            <div><span className="text-slate-500">Sales person:</span> {escapeHtml(quotation.salespersonName)}</div>
            <div><span className="text-slate-500">Quote Date:</span> {fmtDate(quotation.quotationDate)}</div>
            <div><span className="text-slate-500">Validity:</span> {fmtDate(quotation.validityDate)}</div>
            <div><span className="text-slate-500">Delivery Date:</span> {fmtDate(quotation.deliveryDate)}</div>
            <div className="md:col-span-2"><span className="text-slate-500">Quote To:</span> <span className="whitespace-pre-line">{quotation.quoteToSnapshot ?? formatAddress(quotation.company ?? null) ?? '-'}</span></div>
            {quotation.deliveryAddressType === 'DIFFERENT' && (
              <div className="md:col-span-2"><span className="text-slate-500">Deliver To:</span> <span className="whitespace-pre-line">{quotation.deliverToSnapshot ?? formatAddress({
                address: quotation.deliveryAddress,
                city: quotation.deliveryCity,
                state: quotation.deliveryState,
                country: quotation.deliveryCountry,
                pinCode: quotation.deliveryPinCode,
              }) ?? '-'}</span></div>
            )}
          </div>
        )}

        {!alreadyDecided && result === null && quotation.items && quotation.items.length > 0 && (
          <div className="mt-6">
            <h2 className="text-base font-semibold">Items</h2>
            <div className="overflow-x-auto">
              <table className="mt-2 w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-slate-500">
                    <th className="py-2 pr-2">Product</th>
                    <th className="py-2 pr-2">HSN/SAC</th>
                    <th className="py-2 pr-2">Qty</th>
                    <th className="py-2 pr-2">UOM</th>
                    <th className="py-2 pr-2">Rate</th>
                    <th className="py-2 pr-2">GST %</th>
                    <th className="py-2">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {quotation.items.map((item: any, index: number) => (
                    <tr key={`${item.productName}-${index}`} className="border-b">
                      <td className="py-2 pr-2">{escapeHtml(item.productName)}</td>
                      <td className="py-2 pr-2">{escapeHtml(item.hsnCode ?? '-')}</td>
                      <td className="py-2 pr-2">{Number(item.quantity)}</td>
                      <td className="py-2 pr-2">{escapeHtml(item.unit)}</td>
                      <td className="py-2 pr-2 text-right">{inr(item.unitPrice)}</td>
                      <td className="py-2 pr-2 text-center">{item.gstRate != null ? Number(item.gstRate) : '-'}%</td>
                      <td className="py-2 text-right">{inr(item.totalAmount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 text-right font-semibold">Total: {inr(total)}</p>
            </div>
          </div>
        )}

        {!alreadyDecided && result === null && (
          <div className="mt-6 grid grid-cols-1 gap-3 md:grid-cols-2">
            {preSelected === 'approve' ? (
              <button
                type="button"
                onClick={() => postDecision('approve')}
                disabled={loading}
                className={`w-full rounded-md bg-[${BROWN}] px-4 py-3 text-sm font-medium text-white hover:bg-[${BROWN_HOVER}] disabled:opacity-50`}
              >
                {loading ? 'Approving…' : 'Approve Quotation'}
              </button>
            ) : (
              <form onSubmit={(e) => { e.preventDefault(); postDecision('approve') }} className="w-full">
                <button
                  type="submit"
                  disabled={loading}
                  className={`w-full rounded-md border border-[${BROWN}] bg-white px-4 py-3 text-sm font-medium text-[${BROWN}] hover:bg-[${BROWN}] hover:text-white disabled:opacity-50`}
                >
                  {loading ? 'Approving…' : 'Approve Quotation'}
                </button>
              </form>
            )}
            {preSelected === 'reject' ? (
              <form onSubmit={(e) => { e.preventDefault(); setRejectOpen(true) }} className="md:col-span-2">
                <button
                  type="submit"
                  disabled={loading}
                  className={`w-full rounded-md border border-[#dc2626] bg-white px-4 py-3 text-sm font-medium text-[#dc2626] hover:bg-[#dc2626] hover:text-white disabled:opacity-50`}
                >
                  {loading ? 'Rejecting…' : 'Reject Quotation'}
                </button>
              </form>
            ) : (
              <>
                <form onSubmit={(e) => { e.preventDefault(); postDecision('approve') }} className="w-full">
                  <button
                    type="submit"
                    disabled={loading}
                    className={`w-full rounded-md border border-[${BROWN}] bg-white px-4 py-3 text-sm font-medium text-[${BROWN}] hover:bg-[${BROWN}] hover:text-white disabled:opacity-50`}
                  >
                    {loading ? 'Approving…' : 'Approve Quotation'}
                  </button>
                </form>
                <form onSubmit={(e) => { e.preventDefault(); setRejectOpen(true) }} className="mt-3 md:mt-0 w-full">
                  <button
                    type="submit"
                    disabled={loading}
                    className={`w-full rounded-md border border-[#dc2626] bg-white px-4 py-3 text-sm font-medium text-[#dc2626] hover:bg-[#dc2626] hover:text-white disabled:opacity-50`}
                  >
                    {loading ? 'Rejecting…' : 'Reject Quotation'}
                  </button>
                </form>
              </>
            )}
          </div>
        )}

        {alreadyDecided && (
          <p className="mt-6 text-sm text-[var(--color-text-muted)]">
            This quotation has already been {status.toLowerCase()}. No further action is needed.
          </p>
        )}

        <p className="mt-4 text-xs text-slate-500">
          Approving or rejecting will notify the sender. By submitting, you confirm this decision.
        </p>

        {rejectOpen && (
          <div className="mt-6 rounded-xl border bg-white p-5 shadow-sm">
            <h2 className="text-base font-semibold mb-4">Reject Quotation</h2>
            <form onSubmit={(e) => { e.preventDefault(); postDecision('reject', rejectReason) }}>
              <label className="block text-sm font-medium mb-2" htmlFor="reject-reason">Rejection reason *</label>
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
                className={`w-full rounded-md border border-[#dc2626] bg-white px-4 py-3 text-sm font-medium text-[#dc2626] hover:bg-[#dc2626] hover:text-white disabled:opacity-50`}
              >
                {loading ? 'Rejecting…' : 'Reject Quotation'}
              </button>
              <button
                type="button"
                onClick={() => setRejectOpen(false)}
                className="ml-3 w-auto rounded-md border bg-white px-4 py-3 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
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
