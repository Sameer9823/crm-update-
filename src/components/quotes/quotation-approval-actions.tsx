'use client'

import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { toast } from 'sonner'

function fmtDate(d: Date | string | null | undefined): string {
  if (!d) return '-'
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

function money(v: unknown): string {
  return v != null ? Number(v).toFixed(2) : '-'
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

  const seller = quotation.sellerSnapshot ?? {}
  const sellerName = seller.name ?? 'Kawman ExAct'
  const sellerAddress = seller.address ?? ''
  const sellerPhone = seller.phone ?? ''
  const sellerEmail = seller.email ?? ''
  const sellerGstin = seller.gstin ?? ''
  const cgst = Number(quotation.gstAmount ?? 0) / 2
  const sgst = Number(quotation.gstAmount ?? 0) / 2

  const baseUrl = typeof window !== 'undefined' ? window.location.origin : ''
  const apiUrl = `${baseUrl}/api/quotes/approval/${encodeURIComponent(token)}`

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
      toast.success(`Quotation ${decision === 'approve' ? 'approved' : 'rejected'}`)
      if (decision === 'reject') {
        setRejectOpen(false)
        setRejectReason('')
      }
      window.location.reload()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to record decision')
    } finally {
      setLoading(false)
    }
  }

  const alreadyDecided = quotation.status !== 'REQUESTED'

  // One-click approval from mail: POST by script, never GET
  useEffect(() => {
    if (autoSubmitted || autoAction !== 'approve' || alreadyDecided) return
    setAutoSubmitted(true)
    postDecision('approve')
  }, [autoAction, autoSubmitted, alreadyDecided])

  return (
    <>
      <div className="max-w-2xl mx-auto p-6 sm:p-8 bg-white border border-[var(--color-border)] rounded-lg shadow-sm">
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 mb-6">
        <div className="flex items-start gap-3">
          {seller.logo && (
            <img
              src={seller.logo}
              alt="Organisation logo"
              className="h-12 w-auto object-contain shrink-0 rounded"
            />
          )}
          <div className="space-y-1">
            <div className="text-[20px] font-bold text-[var(--color-primary)]">{sellerName}</div>
            {sellerAddress && <p className="text-sm text-[var(--color-text-muted)]">{sellerAddress}</p>}
            <div className="flex items-center gap-2 text-sm text-[var(--color-text-muted)]">
              {sellerPhone && <span>{sellerPhone}</span>}
              {sellerPhone && sellerEmail && <span className="text-[var(--color-text-muted)]">·</span>}
              {sellerEmail && <span>{sellerEmail}</span>}
            </div>
            {sellerGstin && <p className="text-sm font-mono text-[var(--color-text-muted)]">GSTIN: {sellerGstin}</p>}
          </div>
        </div>
        <div className="text-right">
          <div className="text-[20px] font-bold text-[var(--color-primary)]">QUOTATION</div>
          <div className="text-sm text-[var(--color-text-muted)]"># QN: {escapeHtml(quotation.quotationNumber)}</div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
        <div className="space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-text-muted)]">Quote To</p>
          <div className="text-sm font-medium">{escapeHtml(quotation.customerName)}</div>
          {quotation.customerLocation && <p className="text-sm text-[var(--color-text-muted)]">{escapeHtml(quotation.customerLocation)}</p>}
        </div>
        <div className="space-y-1 text-right">
          <p className="text-sm"><span className="text-[var(--color-text-muted)]">Date:</span> {fmtDate(quotation.quotationDate)}</p>
          <p className="text-sm"><span className="text-[var(--color-text-muted)]">Validity:</span> {fmtDate(quotation.validityDate)}</p>
        </div>
      </div>

      <div className="overflow-x-auto mb-6 border border-[var(--color-border)] rounded-lg">
        <table className="w-full text-sm border-collapse">
          <thead className="bg-[var(--color-primary)] text-white text-[10px] uppercase tracking-wider">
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
          <tbody className="divide-y divide-[var(--color-border)]">
            {(quotation.items ?? []).map((item: any, index: number) => (
              <tr key={index} className="hover:bg-[var(--color-bg-hover)]/50">
                <td className="px-3 py-2 text-center">{index + 1}</td>
                <td className="px-3 py-2">{escapeHtml(item.productName)}</td>
                <td className="px-3 py-2 text-center">{escapeHtml(item.hsnCode ?? '—')}</td>
                <td className="px-3 py-2 text-center">{item.quantity}</td>
                <td className="px-3 py-2 text-center">{escapeHtml(item.unit)}</td>
                <td className="px-3 py-2 text-right">{money(item.unitPrice)}</td>
                <td className="px-3 py-2 text-center">{item.gstRate != null ? Number(item.gstRate) : '-'}%</td>
                <td className="px-3 py-2 text-right">{money(item.gstAmount)}</td>
                <td className="px-3 py-2 text-right">{money(item.totalAmount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex justify-end mb-6">
        <table className="text-right text-sm">
          <tbody>
            <tr>
              <td className="px-2 py-1 text-[var(--color-text-muted)]">Subtotal</td>
              <td className="px-4 py-1">{money(quotation.subtotal)}</td>
            </tr>
            <tr>
              <td className="px-2 py-1 text-[var(--color-text-muted)]">CGST</td>
              <td className="px-4 py-1">{cgst.toFixed(2)}</td>
            </tr>
            <tr>
              <td className="px-2 py-1 text-[var(--color-text-muted)]">SGST</td>
              <td className="px-4 py-1">{sgst.toFixed(2)}</td>
            </tr>
            <tr className="border-t-2 border-[var(--color-primary)] pt-2 font-bold">
              <td className="px-2 py-1">Grand Total</td>
              <td className="px-4 py-1 text-[var(--color-primary)]">{money(quotation.totalAmount)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      {quotation.termsSnapshot && (
        <div className="mb-6 border border-[var(--color-border)] rounded-lg p-5">
          <h3 className="text-sm font-bold text-[var(--color-primary)] mb-3">Terms and Conditions</h3>
          <div className="text-sm text-[var(--color-text-muted)] whitespace-pre-wrap line-clamp-6">
            {escapeHtml(quotation.termsSnapshot)}
          </div>
        </div>
      )}

      {alreadyDecided ? (
        <div className="p-4 bg-[#fef3c7] border border-[#f59e0b] rounded-lg text-sm">
          <p className="text-[#92400e] font-medium">
            This quotation has already been {quotation.status.toLowerCase()}. No further action can be taken.
          </p>
        </div>
      ) : (
        <div className="flex justify-center gap-2">
          <Button
            onClick={() => postDecision('approve')}
            disabled={loading}
            className="bg-[var(--color-primary)] text-white px-6 py-2 text-sm font-semibold hover:bg-[var(--color-primary-hover)] disabled:opacity-50 disabled:pointer-events-none"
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
          <div className="bg-[var(--color-bg-card)] p-6 rounded-lg shadow-xl w-[360px] border border-[var(--color-border)]">
            <h3 className="text-lg font-semibold mb-2">Reject Quotation</h3>
            <p className="text-sm text-[var(--color-text-muted)] mb-4">A reason is required to reject.</p>
            <textarea
              className="w-full border border-[var(--color-border)] rounded p-2 mb-4 text-sm"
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
    </>
  )
}
