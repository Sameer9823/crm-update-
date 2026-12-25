'use client'

import { useEffect, useState } from 'react'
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
  autoAction?: string
}

export function QuotationApprovalActions({ quotation, token, autoAction }: QuotationApprovalActionsProps) {
  const [rejectReason, setRejectReason] = useState('')
  const [rejectOpen, setRejectOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [autoSubmitted, setAutoSubmitted] = useState(false)
  const [result, setResult] = useState<'approve' | 'reject' | null>(null)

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

  // One-click approval from mail: POST by script, never GET
  useEffect(() => {
    if (autoSubmitted || autoAction !== 'approve' || alreadyDecided) return
    setAutoSubmitted(true)
    postDecision('approve')
  }, [autoAction, autoSubmitted, alreadyDecided])

  // State banner messages
  let banner: React.ReactNode = null
  if (result === 'approve') {
    banner = (
      <div className="p-4 bg-[#dcfce7] border border-[#16a34a] rounded-lg text-sm">
        <p className="text-[#166534] font-medium">Quotation approved — deal moved to APPROVED stage.</p>
      </div>
    )
  } else if (result === 'reject') {
    banner = (
      <div className="p-4 bg-[#fee2e2] border border-[#dc2626] rounded-lg text-sm">
        <p className="text-[#991b1b] font-medium">Quotation rejected.</p>
      </div>
    )
  } else if (alreadyDecided) {
    const label = status === 'APPROVED' ? 'Approved' : status === 'REJECTED' ? 'Rejected' : 'Link expired'
    banner = (
      <div className="p-4 bg-[#fef3c7] border border-[#f59e0b] rounded-lg text-sm">
        <p className="text-[#92400e] font-medium">
          {label}. No further action can be taken.
        </p>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#F5F1EA]">
      <div className="max-w-2xl mx-auto p-6 sm:p-8 bg-[#ffffff] border border-[#cbd5e1] rounded-lg shadow-sm">
        {/* Header: logo + org details left; QUOTATION + number + dates right */}
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 mb-2 border-b-2 border-[#5A3420] pb-4">
          <div className="flex items-start gap-4 min-w-0">
            {seller.logo ? (
              <img
                src={seller.logo}
                alt="Organisation logo"
                className="h-12 w-auto object-contain shrink-0 rounded"
                onError={(e) => {
                  ;(e.target as HTMLImageElement).src = '/KAWMANLOGO.png'
                  ;(e.target as HTMLImageElement).style.display = 'block'
                }}
              />
            ) : (
              <img src="/KAWMANLOGO.png" alt="Organisation logo" className="h-12 w-auto object-contain shrink-0 rounded" />
            )}
            <div className="space-y-1">
              <div className="text-[20px] font-bold tracking-tight text-[#5A3420]">{sellerName}</div>
              {sellerAddress && <p className="text-sm text-[#475569]">{sellerAddress}</p>}
              <div className="flex items-center gap-2 text-sm text-[#475569]">
                {sellerPhone && <span>{sellerPhone}</span>}
                {sellerPhone && sellerEmail && <span className="text-[#64748b]">·</span>}
                {sellerEmail && <span>{sellerEmail}</span>}
              </div>
              {sellerGstin && <p className="text-sm text-[#475569] font-mono">GSTIN: {sellerGstin}</p>}
            </div>
          </div>
          <div className="text-right flex flex-col gap-1 min-w-[16rem]">
            <h2 className="text-[20px] font-bold text-[#5A3420]">QUOTATION</h2>
            <p className="text-sm font-medium text-[#0f172a]"># QN: {escapeHtml(quotation.quotationNumber)}</p>
            <p className="text-sm text-[#475569]"><span className="text-[#64748b]">Date:</span> {fmtDate(quotation.quotationDate)}</p>
            <p className="text-sm text-[#475569]"><span className="text-[#64748b]">Validity:</span> {fmtDate(quotation.validityDate)}</p>
          </div>
        </div>

        {/* Quote To / customer details block */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
          <div className="space-y-1">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748b]">Quote To</p>
            <div className="text-sm font-medium text-[#0f172a]">{escapeHtml(quotation.customerName)}</div>
            {quotation.customerLocation && <p className="text-sm text-[#475569]">{escapeHtml(quotation.customerLocation)}</p>}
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
              {(quotation.items ?? []).map((item: any, index: number) => (
                <tr key={index} className="text-[#0f172a]">
                  <td className="px-3 py-2 text-center">{index + 1}</td>
                  <td className="px-3 py-2">{escapeHtml(item.productName)}</td>
                  <td className="px-3 py-2 text-center">{escapeHtml(item.hsnCode ?? '—')}</td>
                  <td className="px-3 py-2 text-center">{item.quantity}</td>
                  <td className="px-3 py-2 text-center">{escapeHtml(item.unit)}</td>
                  <td className="px-3 py-2 text-right">{inr(item.unitPrice)}</td>
                  <td className="px-3 py-2 text-center">{item.gstRate != null ? Number(item.gstRate) : '-'}%</td>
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
              <tr>
                <td className="px-2 py-1 text-[#475569]">CGST</td>
                <td className="px-4 py-1 text-[#0f172a]">{cgst.toFixed(2)}</td>
              </tr>
              <tr>
                <td className="px-2 py-1 text-[#475569]">SGST</td>
                <td className="px-4 py-1 text-[#0f172a]">{sgst.toFixed(2)}</td>
              </tr>
              <tr className="border-t-2 border-[#5A3420] pt-2 font-bold">
                <td className="px-2 py-1 text-[#0f172a]">Grand Total</td>
                <td className="px-4 py-1 text-[#5A3420] font-bold">{inr(quotation.totalAmount)}</td>
              </tr>
            </tbody>
          </table>
        </div>

        {quotation.termsSnapshot && (
          <div className="mb-8 border border-[#cbd5e1] rounded-lg p-5">
            <h3 className="text-sm font-bold text-[#5A3420] mb-3">Terms and Conditions</h3>
            <div className="text-sm text-[#475569] whitespace-pre-wrap line-clamp-6">
              {escapeHtml(quotation.termsSnapshot)}
            </div>
          </div>
        )}

        {banner}

        {!alreadyDecided && !result && (
          <div className="flex justify-center gap-2 mt-8">
            <Button
              onClick={() => postDecision('approve')}
              disabled={loading}
              className="bg-[#5A3420] text-white px-6 py-2 text-sm font-semibold hover:bg-[#452718] disabled:opacity-50 disabled:pointer-events-none"
            >
              Approve
            </Button>
            <Button
              onClick={() => setRejectOpen(true)}
              disabled={loading}
              className="bg-[#dc2626] text-white px-6 py-2 text-sm font-semibold hover:bg-[#b91c1c] disabled:opacity-50 disabled:pointer-events-none"
            >
              Reject
            </Button>
          </div>
        )}
      </div>

      {rejectOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="fixed inset-0 bg-black/40" onClick={() => setRejectOpen(false)} />
          <div className="bg-[#ffffff] p-6 rounded-lg shadow-xl w-[360px] border border-[#cbd5e1]">
            <h3 className="text-lg font-semibold text-[#0f172a] mb-2">Reject Quotation</h3>
            <p className="text-sm text-[#475569] mb-4">A reason is required to reject.</p>
            <textarea
              className="w-full border border-[#cbd5e1] rounded p-2 mb-4 text-sm text-[#0f172a]"
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Rejection reason"
            />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setRejectOpen(false)}>
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={() => postDecision('reject', rejectReason.trim() || undefined)}
                disabled={loading || !rejectReason.trim()}
                className="bg-[#dc2626] text-white disabled:opacity-50 disabled:pointer-events-none"
              >
                Reject
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
