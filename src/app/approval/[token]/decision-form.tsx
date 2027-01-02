'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'

interface ApprovalDecisionFormProps {
  token: string
  request: {
    id: string
    number: number
    customerName: string
    customerAddress?: string | null
    customerLocation?: string | null
    contactName?: string | null
    salesPersonName?: string | null
    requestedDate: Date
    validityDate: Date
    expectedDeliveryDate: Date | null
    instructions?: string | null
    deliveryAddress?: string | null
    managerEmail?: string | null
    items: Array<{
      productName: string
      quantity: number
      uom: string
      batchCount: number
      price: number | null
      amount: number | null
    }>
    total: number
  }
}

export function ApprovalDecisionForm({ token, request }: ApprovalDecisionFormProps) {
  const router = useRouter()
  const [mode, setMode] = useState<'choose' | 'reject-reason'>('choose')
  const [reason, setReason] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(decision: 'approve' | 'reject') {
    if (submitting) return
    if (decision === 'reject' && !reason.trim()) return
    setSubmitting(true)
    setError(null)
    try {
      const body = new FormData()
      body.set('decision', decision)
      if (decision === 'reject') body.set('reason', reason.trim())
      const res = await fetch(`/api/samples/approval/${encodeURIComponent(token)}`, {
        method: 'POST',
        body,
        headers: { Accept: 'application/json' },
      })
      if (!res.ok) {
        let message = 'This decision could not be recorded. Please try again.'
        try {
          const data = await res.json()
          if (data && typeof data.error === 'string' && data.error.trim()) message = data.error
        } catch {
          // fall back to the generic message
        }
        setError(message)
        setSubmitting(false)
        return
      }
      if (decision === 'approve') {
        router.push(`/approval/${token}?result=approved`)
      } else {
        router.push(`/approval/${token}?result=rejected`)
      }
    } catch {
      setError('This decision could not be recorded. Please try again.')
      setSubmitting(false)
    }
  }

  const disabled = submitting
  const {
    customerName,
    items,
    total,
    customerAddress,
    customerLocation,
    contactName,
    salesPersonName,
    requestedDate,
    validityDate,
    expectedDeliveryDate,
    instructions,
    deliveryAddress,
  } = request

  return (
    <div>
      <p className="mt-2 text-sm text-[#6B5D50]">
        Please review the details below and choose Approve or Reject. This link can be used once and expires in 7 days.
      </p>

      <div className="mt-6 grid grid-cols-1 gap-3 text-sm md:grid-cols-2">
        <div>
          <span className="text-[#6B5D50] block text-xs mb-1">Customer</span>
          <strong>{customerName}</strong>
        </div>
        <div>
          <span className="text-[#6B5D50] block text-xs mb-1">Customer address</span>
          {customerAddress ? (
            <p className="whitespace-pre-wrap">{customerAddress}</p>
          ) : (
            <span className="text-[#6B5D50]">{customerLocation ?? '-'}</span>
          )}
        </div>
        <div>
          <span className="text-[#6B5D50] block text-xs mb-1">Contact</span>
          {contactName ?? '-'}
        </div>
        <div>
          <span className="text-[#6B5D50] block text-xs mb-1">Sales person</span>
          {salesPersonName ?? '-'}
        </div>
        <div>
          <span className="text-[#6B5D50] block text-xs mb-1">Requested</span>
          {new Date(requestedDate).toLocaleDateString('en-GB')}
        </div>
        <div>
          <span className="text-[#6B5D50] block text-xs mb-1">Validity</span>
          {new Date(validityDate).toLocaleDateString('en-GB')}
        </div>
        <div>
          <span className="text-[#6B5D50] block text-xs mb-1">Expected delivery</span>
          {expectedDeliveryDate ? new Date(expectedDeliveryDate).toLocaleDateString('en-GB') : '-'}
        </div>
        <div>
          <span className="text-[#6B5D50] block text-xs mb-1">Recorded by</span>
          {`Manager ${request.managerEmail ?? ''}`}
        </div>
      </div>

      <div className="mt-6">
        <h2 className="text-base font-semibold text-[#2B2118]">Items</h2>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm border-collapse">
            <thead className="bg-[#5A3420]">
              <tr>
                <th className="py-2 pr-2 text-left text-white text-xs font-normal">Product</th>
                <th className="py-2 pr-2 text-left text-white text-xs font-normal">Qty</th>
                <th className="py-2 pr-2 text-left text-white text-xs font-normal">UOM</th>
                <th className="py-2 pr-2 text-left text-white text-xs font-normal">Batches</th>
                <th className="py-2 pr-2 text-left text-white text-xs font-normal">Price</th>
                <th className="py-2 text-left text-white text-xs font-normal">Amount</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item, index) => (
                <tr key={`${item.productName}-${index}`} className="border-b border-[#E7DED1]">
                  <td className="py-2 pr-2">{item.productName}</td>
                  <td className="py-2 pr-2">{item.quantity}</td>
                  <td className="py-2 pr-2">{item.uom}</td>
                  <td className="py-2 pr-2">{item.batchCount}</td>
                  <td className="py-2 pr-2">{item.price != null ? `₹${Number(item.price).toLocaleString('en-IN')}` : '-'}</td>
                  <td className="py-2">{item.amount != null ? `₹${Number(item.amount).toLocaleString('en-IN')}` : '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-right font-semibold text-[#5A3420]">Total: ₹{total.toLocaleString('en-IN')}</p>
        </div>
      </div>

      {instructions && (
        <div className="mt-4 text-sm">
          <span className="text-[#6B5D50] block text-xs mb-1">Instructions:</span>
          <p className="mt-1 whitespace-pre-wrap text-[#2B2118]">{instructions}</p>
        </div>
      )}
      {deliveryAddress && (
        <div className="mt-4 text-sm">
          <span className="text-[#6B5D50] block text-xs mb-1">Delivery address:</span>
          <p className="mt-1 whitespace-pre-wrap text-[#2B2118]">{deliveryAddress}</p>
        </div>
      )}

      <div className="mt-6 grid grid-cols-1 gap-3 md:grid-cols-2">
        <form onSubmit={(e) => { e.preventDefault(); submit('approve') }} className="space-y-2 approve-form">
          <button
            type="submit"
            disabled={disabled}
            className="w-full rounded-md bg-[#5A3420] px-4 py-3 text-sm font-medium text-white disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {disabled ? 'Approving...' : 'Approve'}
          </button>
        </form>
        {mode === 'choose' ? (
          <button
            type="button"
            onClick={() => setMode('reject-reason')}
            disabled={disabled}
            className={`w-full rounded-md border px-4 py-3 text-sm font-medium disabled:opacity-60 disabled:cursor-not-allowed ${
              disabled
                ? 'border-[#B91C1C]/40 text-[#B91C1C]/40 bg-white'
                : 'border-[#B91C1C] text-[#B91C1C] bg-white'
            }`}
          >
            Reject
          </button>
        ) : (
          <div className="space-y-2">
            <label className="block text-sm font-medium text-[#2B2118]">Rejection reason *</label>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required
              rows={3}
              disabled={disabled}
              className="w-full rounded-md border border-[#D8C9B8] bg-white p-2 text-sm text-[#2B2118] placeholder:text-[#6B5D50] disabled:opacity-60"
              placeholder="Why is this request being rejected?"
            />
            <button
              type="button"
              onClick={() => submit('reject')}
              disabled={disabled || !reason.trim()}
              className="w-full rounded-md bg-[#B91C1C] px-4 py-3 text-sm font-medium text-white disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {disabled ? 'Submitting...' : 'Confirm rejection'}
            </button>
            <button
              type="button"
              onClick={() => setMode('choose')}
              disabled={disabled}
              className="w-full rounded-md border border-[#D8C9B8] px-4 py-3 text-sm font-medium text-[#6B5D50] bg-white disabled:opacity-60 disabled:cursor-not-allowed"
            >
              Cancel
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="mt-3 rounded-md border border-[#FECACA] bg-[#FEF2F2] p-3 text-sm text-[#991B1B]">{error}</div>
      )}

      <p className="mt-4 text-xs text-[#6B5D50]">
        Approving or rejecting will notify the team and the sales person respectively. By submitting, you confirm this decision.
      </p>
    </div>
  )
}
