import { getSampleRequestDisplayId } from '@/lib/sample-request'
import { getApprovalRequestByToken, isApprovalStale } from '@/services/sample-approval.service'
import { AutoApprove } from './auto-approve'

export const dynamic = 'force-dynamic'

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
      <main className="mx-auto w-full max-w-xl p-6">
        <div className="rounded-xl border bg-white p-6 text-center">
          <h1 className="text-xl font-semibold">Invalid approval link</h1>
          <p className="mt-2 text-sm text-slate-600">
            This link is invalid, has already been used, or has expired. Please ask the sender to send a new approval email.
          </p>
        </div>
      </main>
    )
  }

  if (result === 'approved' || result === 'rejected') {
    return (
      <main className="mx-auto w-full max-w-xl p-6">
        <div className="rounded-xl border bg-white p-6 text-center">
          <h1 className="text-xl font-semibold">{result === 'approved' ? 'Request approved' : 'Request rejected'}</h1>
          <p className="mt-2 text-sm text-slate-600">
            Sample Request {getSampleRequestDisplayId(request.number)} — {request.customerName}
          </p>
          <a className="mt-4 inline-block rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white" href="/samples">
            Open Sample Requests
          </a>
        </div>
      </main>
    )
  }

  if (request.status === 'CANCELLED') {
    return (
      <main className="mx-auto w-full max-w-xl p-6">
        <div className="rounded-xl border bg-white p-6 text-center">
          <h1 className="text-xl font-semibold">Request cancelled</h1>
          <p className="mt-2 text-sm text-slate-600">
            Sample Request {getSampleRequestDisplayId(request.number)} has been cancelled and cannot be approved.
          </p>
        </div>
      </main>
    )
  }

  if (request.approvalDecisionAt || request.status !== 'PENDING_APPROVAL') {
    return (
      <main className="mx-auto w-full max-w-xl p-6">
        <div className="rounded-xl border bg-white p-6 text-center">
          <h1 className="text-xl font-semibold">Already decided</h1>
          <p className="mt-2 text-sm text-slate-600">
            This request has already been decided. No further action is needed.
          </p>
        </div>
      </main>
    )
  }

  if (!request.approvalTokenExpiresAt || request.approvalTokenExpiresAt.getTime() <= Date.now()) {
    return (
      <main className="mx-auto w-full max-w-xl p-6">
        <div className="rounded-xl border bg-white p-6 text-center">
          <h1 className="text-xl font-semibold">Approval link expired</h1>
          <p className="mt-2 text-sm text-slate-600">
            This link has expired. Please ask the sender to send a new approval email.
          </p>
        </div>
      </main>
    )
  }

  if (isApprovalStale(request)) {
    return (
      <main className="mx-auto w-full max-w-xl p-6">
        <div className="rounded-xl border bg-white p-6 text-center">
          <h1 className="text-xl font-semibold">Resend required</h1>
          <p className="mt-2 text-sm text-slate-600">
            This request was edited after the approval email was sent. Please ask the sender to resend the approval email before deciding.
          </p>
        </div>
      </main>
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
  const total = request.projectPrice != null
    ? Number(request.projectPrice)
    : items.reduce((sum, item) => sum + Number(item.amount ?? 0), 0)
  const approverName = `Manager ${request.managerEmail ?? ''}`

  return (
    <main className="mx-auto w-full max-w-3xl p-4 md:p-8">
      <div className="rounded-xl border bg-white p-5 shadow-sm md:p-8">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Sample request approval</p>
        <h1 className="mt-1 text-2xl font-semibold">Approval needed: Sample Request {getSampleRequestDisplayId(request.number)} - {request.customerName}</h1>
        <p className="mt-2 text-sm text-slate-600">{actionCopy}</p>

        <div className="mt-6 grid grid-cols-1 gap-4 text-sm md:grid-cols-2">
          <div><span className="text-slate-500">Customer:</span> <strong>{request.customerName}</strong></div>
          <div><span className="text-slate-500">Location:</span> {request.customerLocation ?? '-'}</div>
          <div><span className="text-slate-500">Contact:</span> {request.contactName ?? '-'}</div>
          <div><span className="text-slate-500">Sales person:</span> {request.deal?.owner?.name ?? request.requestedBy?.name ?? '-'}</div>
          <div><span className="text-slate-500">Requested:</span> {new Date(request.requestedDate).toLocaleDateString('en-GB')}</div>
          <div><span className="text-slate-500">Validity:</span> {new Date(request.validityDate).toLocaleDateString('en-GB')}</div>
          <div><span className="text-slate-500">Expected delivery:</span> {request.expectedDeliveryDate ? new Date(request.expectedDeliveryDate).toLocaleDateString('en-GB') : '-'}</div>
          <div><span className="text-slate-500">Approver:</span> {request.managerEmail}</div>
        </div>

        <div className="mt-6">
          <h2 className="text-base font-semibold">Items</h2>
          <div className="overflow-x-auto">
            <table className="mt-2 w-full text-sm">
              <thead>
                <tr className="border-b text-left text-slate-500">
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
                  <tr key={`${item.productName}-${index}`} className="border-b">
                    <td className="py-2 pr-2">{item.productName}</td>
                    <td className="py-2 pr-2">{item.quantity}</td>
                    <td className="py-2 pr-2">{item.uom}</td>
                    <td className="py-2 pr-2">{item.batchCount}</td>
                    <td className="py-2 pr-2">{item.price != null ? `INR ${Number(item.price).toLocaleString('en-IN')}` : '-'}</td>
                    <td className="py-2">{item.amount != null ? `INR ${Number(item.amount).toLocaleString('en-IN')}` : '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-right font-semibold">Total: INR {total.toLocaleString('en-IN')}</p>
          </div>
        </div>

        {request.instructions && (
          <div className="mt-4 text-sm">
            <span className="text-slate-500">Instructions:</span>
            <p className="mt-1 whitespace-pre-wrap">{request.instructions}</p>
          </div>
        )}
        {request.deliveryAddress && (
          <div className="mt-4 text-sm">
            <span className="text-slate-500">Delivery address:</span>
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
              <textarea id="reject-reason" name="reason" required rows={3} className="w-full rounded-md border p-2 text-sm" />
              <button type="submit" className="w-full rounded-md border border-red-300 bg-white px-4 py-3 text-sm font-medium text-red-700">
                Reject request
              </button>
            </form>
          ) : (
            <>
              <form method="post" action={`/api/samples/approval/${token}`}>
                <input type="hidden" name="decision" value="approve" />
                <button type="submit" className="w-full rounded-md bg-slate-900 px-4 py-3 text-sm font-medium text-white">
                  Approve request
                </button>
              </form>
              <form method="post" action={`/api/samples/approval/${token}`} className="space-y-2">
                <input type="hidden" name="decision" value="reject" />
                <label className="block text-sm font-medium" htmlFor="reject-reason">Rejection reason *</label>
                <textarea id="reject-reason" name="reason" required rows={3} className="w-full rounded-md border p-2 text-sm" />
                <button type="submit" className="w-full rounded-md border border-red-300 bg-white px-4 py-3 text-sm font-medium text-red-700">
                  Reject request
                </button>
              </form>
            </>
          )}
        </div>

        <p className="mt-4 text-xs text-slate-500">
          Approving or rejecting will notify the team and the sales person respectively. By submitting, you confirm this decision.
        </p>
        <p className="mt-1 text-xs text-slate-400">Approval recorded by {approverName}.</p>
      </div>
    </main>
  )
}