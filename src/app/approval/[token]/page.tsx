import type { ReactNode } from 'react'
import { getSampleRequestDisplayId } from '@/lib/sample-request'
import { formatProjectId } from '@/lib/utils'
import { getApprovalTotal, getApprovalRequestByToken, isApprovalStale } from '@/services/sample-approval.service'
import { AutoApprove } from './auto-approve'

export const dynamic = 'force-dynamic'

function Shell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="min-h-screen bg-[#F5F1EA] px-4 py-6 text-[#2B2118] dark:bg-[#1E1712] dark:text-[#F5F1EA] md:py-10">
      <div className="mx-auto w-full max-w-3xl">
        <div className="rounded-xl border border-[#E3D9C9] bg-white p-5 shadow-sm md:p-8 text-[#2B2118] dark:border-[#3A2C22] dark:bg-[#2A211B] dark:text-[#F5F1EA]">
          <img src="/KAWMANLOGO.png" alt="Kawman ExAct" className="h-12 w-[200px] object-contain" />
          <h1 className="mt-4 text-2xl font-semibold">{title}</h1>
          {children}
        </div>
      </div>
    </main>
  )
}

export default async function ApprovalConfirmationPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>
  searchParams: Promise<{ result?: string; action?: string }>
}) {
  const { token } = await params
  const { result, action } = await searchParams
  const actionCopy = action === 'reject'
    ? 'Reject this sample request by providing a reason. This link can be used once and expires in 7 days.'
    : action === 'approve'
      ? 'Please review the details and approve this request. This link can be used once and expires in 7 days.'
      : 'Please review the details below and choose Approve or Reject. This link can be used once and expires in 7 days.'
  const request = await getApprovalRequestByToken(token)

  if (!request) {
    return (
      <Shell title="Invalid approval link">
        <p className="mt-2 text-sm text-[#4A3B2E] dark:text-[#D8C9B8]">
          This link is invalid, has already been used, or has expired. Please ask the sender to send a new approval email.
        </p>
      </Shell>
    )
  }

  if (result === 'approved' || result === 'rejected') {
    return (
      <Shell title={result === 'approved' ? 'Request approved' : 'Request rejected'}>
        <p className="mt-2 text-sm text-[#4A3B2E] dark:text-[#D8C9B8]">
          Sample Request {getSampleRequestDisplayId(request.number)} — {request.customerName}
        </p>
        <a className="mt-4 inline-block rounded-md bg-[#5A3420] px-4 py-2 text-sm font-medium text-white" href="/samples">
          Open Sample Requests
        </a>
      </Shell>
    )
  }

  if (request.status === 'CANCELLED') {
    return (
      <Shell title="Request cancelled">
        <p className="mt-2 text-sm text-[#4A3B2E] dark:text-[#D8C9B8]">
          Sample Request {getSampleRequestDisplayId(request.number)} has been cancelled and cannot be approved.
        </p>
      </Shell>
    )
  }

  if (request.approvalDecisionAt || request.status !== 'PENDING_APPROVAL') {
    return (
      <Shell title="Already decided">
        <p className="mt-2 text-sm text-[#4A3B2E] dark:text-[#D8C9B8]">
          This request has already been decided. No further action is needed.
        </p>
      </Shell>
    )
  }

  if (!request.approvalTokenExpiresAt || request.approvalTokenExpiresAt.getTime() <= Date.now()) {
    return (
      <Shell title="Approval link expired">
        <p className="mt-2 text-sm text-[#4A3B2E] dark:text-[#D8C9B8]">
          This link has expired. Please ask the sender to send a new approval email.
        </p>
      </Shell>
    )
  }

  if (isApprovalStale(request)) {
    return (
      <Shell title="Resend required">
        <p className="mt-2 text-sm text-[#4A3B2E] dark:text-[#D8C9B8]">
          This request was edited after the approval email was sent. Please ask the sender to resend the approval email before deciding.
        </p>
      </Shell>
    )
  }

  const items = request.items.map((item) => ({
    productName: item.productName,
    quantity: Number(item.quantity),
    uom: item.uom,
    batchCount: item.batchCount,
    price: item.price != null ? Number(item.price) : null,
    amount: item.amount != null ? Number(item.amount) : null,
  }))
  const total = getApprovalTotal(request)
  const approverName = `Manager ${request.managerEmail ?? ''}`

  return (
    <Shell title={`Approval needed: Sample Request ${getSampleRequestDisplayId(request.number)} - ${request.customerName}`}>
      <p className="mt-2 text-sm text-[#4A3B2E] dark:text-[#D8C9B8]">{actionCopy}</p>

      <div className="mt-6 grid grid-cols-1 gap-4 text-sm md:grid-cols-2">
        <div><span className="text-[#6B5A4A] dark:text-[#C9B9A6]">Customer:</span> <strong>{request.customerName}</strong></div>
        <div><span className="text-[#6B5A4A] dark:text-[#C9B9A6]">Location:</span> {request.customerLocation ?? '-'}</div>
        <div><span className="text-[#6B5A4A] dark:text-[#C9B9A6]">Contact:</span> {request.contactName ?? '-'}</div>
        <div><span className="text-[#6B5A4A] dark:text-[#C9B9A6]">Sales person:</span> {request.deal?.owner?.name ?? request.requestedBy?.name ?? '-'}</div>
        <div><span className="text-[#6B5A4A] dark:text-[#C9B9A6]">Project ID:</span> {request.deal?.projectId != null ? formatProjectId(request.deal.projectId) : '—'}</div>
        <div><span className="text-[#6B5A4A] dark:text-[#C9B9A6]">Requested:</span> {new Date(request.requestedDate).toLocaleDateString('en-GB')}</div>
        <div><span className="text-[#6B5A4A] dark:text-[#C9B9A6]">Validity:</span> {new Date(request.validityDate).toLocaleDateString('en-GB')}</div>
        <div><span className="text-[#6B5A4A] dark:text-[#C9B9A6]">Expected delivery:</span> {request.expectedDeliveryDate ? new Date(request.expectedDeliveryDate).toLocaleDateString('en-GB') : '-'}</div>
        <div><span className="text-[#6B5A4A] dark:text-[#C9B9A6]">Approver:</span> {request.managerEmail}</div>
      </div>

      <div className="mt-6">
        <h2 className="text-base font-semibold text-[#2B2118] dark:text-[#F5F1EA]">Items</h2>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="bg-[#5A3420] text-left text-white">
                <th className="py-2 pr-2">Product</th>
                <th className="py-2 pr-2">Qty</th>
                <th className="py-2 pr-2">UOM</th>
                <th className="py-2 pr-2">Batches</th>
                <th className="py-2 pr-2">Price</th>
                <th className="py-2">Amount</th>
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
          <p className="mt-2 text-right font-semibold text-[#5A3420] dark:text-[#D8B98F]">Total: ₹{total.toLocaleString('en-IN')}</p>
        </div>
      </div>

      {request.instructions && (
        <div className="mt-4 text-sm">
          <span className="text-[#6B5A4A] dark:text-[#C9B9A6]">Instructions:</span>
          <p className="mt-1 whitespace-pre-wrap">{request.instructions}</p>
        </div>
      )}
      {request.deliveryAddress && (
        <div className="mt-4 text-sm">
          <span className="text-[#6B5A4A] dark:text-[#C9B9A6]">Delivery address:</span>
          <p className="mt-1 whitespace-pre-wrap">{request.deliveryAddress}</p>
        </div>
      )}

      <div className="mt-6 grid grid-cols-1 gap-3 md:grid-cols-2">
        {action === 'approve' ? (
          <AutoApprove token={token} />
        ) : action === 'reject' ? (
          <form method="post" action={`/api/samples/approval/${token}`} className="space-y-2 md:col-span-2">
            <input type="hidden" name="decision" value="reject" />
            <label className="block text-sm font-medium" htmlFor="reject-reason">Rejection reason *</label>
            <textarea id="reject-reason" name="reason" required rows={3} className="w-full rounded-md border border-[#D8C9B8] bg-white p-2 text-sm text-[#2B2118] dark:bg-[#1E1712] dark:text-[#F5F1EA]" />
            <button type="submit" className="w-full rounded-md border border-red-300 bg-white px-4 py-3 text-sm font-medium text-red-700">
              Reject request
            </button>
          </form>
        ) : (
          <>
            <form method="post" action={`/api/samples/approval/${token}`}>
              <input type="hidden" name="decision" value="approve" />
              <button type="submit" className="w-full rounded-md bg-[#5A3420] px-4 py-3 text-sm font-medium text-white">
                Approve request
              </button>
            </form>
            <form method="post" action={`/api/samples/approval/${token}`} className="space-y-2">
              <input type="hidden" name="decision" value="reject" />
              <label className="block text-sm font-medium" htmlFor="reject-reason">Rejection reason *</label>
              <textarea id="reject-reason" name="reason" required rows={3} className="w-full rounded-md border border-[#D8C9B8] bg-white p-2 text-sm text-[#2B2118] dark:bg-[#1E1712] dark:text-[#F5F1EA]" />
              <button type="submit" className="w-full rounded-md border border-red-300 bg-white px-4 py-3 text-sm font-medium text-red-700">
                Reject request
              </button>
            </form>
          </>
        )}
      </div>

      <div className="mt-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-900">
        <span className="font-medium">Rejecting this request:</span> provide a reason so the sales team and requester can understand the decision.
      </div>

      <p className="mt-4 text-xs text-[#6B5A4A] dark:text-[#C9B9A6]">
        Approving or rejecting will notify the team and the sales person respectively. By submitting, you confirm this decision.
      </p>
      <p className="mt-1 text-xs text-[#8A7563] dark:text-[#A89684]">Approval recorded by {approverName}.</p>
    </Shell>
  )
}