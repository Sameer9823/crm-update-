import { getQuotationApprovalByToken } from '@/services/quote-approval.service'
import { QuotationAutoApprove } from './auto-approve'

export const dynamic = 'force-dynamic'

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}

function fmt(d: Date | string | null | undefined): string {
  if (!d) return '-'
  return new Date(d).toLocaleDateString('en-GB')
}

export default async function QuotationApprovalPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>
  searchParams: Promise<{ result?: string; action?: string }>
}) {
  const { token } = await params
  const { result, action } = await searchParams
  const quotation = await getQuotationApprovalByToken(token)

  if (!quotation) {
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
          <h1 className="text-xl font-semibold">{result === 'approved' ? 'Quotation approved' : 'Quotation rejected'}</h1>
          <p className="mt-2 text-sm text-slate-600">
            Quotation {quotation.quotationNumber} — {quotation.customerName}
          </p>
          <a className="mt-4 inline-block rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white" href="/quotes">
            Open Quotations
          </a>
        </div>
      </main>
    )
  }

  const items = quotation.items.map((item) => ({
    productName: item.productName,
    quantity: Number(item.quantity),
    unit: item.unit,
    unitPrice: item.unitPrice != null ? Number(item.unitPrice) : null,
    totalAmount: item.totalAmount != null ? Number(item.totalAmount) : null,
  }))
  const total = Number(quotation.totalAmount ?? items.reduce((sum, item) => sum + Number(item.totalAmount ?? 0), 0))

  const content = (
    <>
      <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Quotation approval</p>
      <h1 className="mt-1 text-2xl font-semibold">
        Approval needed: Quotation {quotation.quotationNumber} - {quotation.customerName}
      </h1>
      <p className="mt-2 text-sm text-slate-600">
        {action === 'reject'
          ? 'Reject this quotation by providing a reason. This link can be used once and expires in 7 days.'
          : action === 'approve'
            ? 'Please review the details and approve this quotation. This link can be used once and expires in 7 days.'
            : 'Please review the details below and choose Approve or Reject. This link can be used once and expires in 7 days.'}
      </p>

      <div className="mt-6 grid grid-cols-1 gap-4 text-sm md:grid-cols-2">
        <div><span className="text-slate-500">Customer:</span> <strong>{quotation.customerName}</strong></div>
        <div><span className="text-slate-500">Location:</span> {quotation.customerLocation ?? '-'}</div>
        <div><span className="text-slate-500">Contact:</span> {quotation.contactName ?? '-'}</div>
        <div><span className="text-slate-500">Sales person:</span> {quotation.salespersonName}</div>
        <div><span className="text-slate-500">Quotation date:</span> {fmt(quotation.quotationDate)}</div>
        <div><span className="text-slate-500">Validity:</span> {fmt(quotation.validityDate)}</div>
        <div><span className="text-slate-500">Expected delivery:</span> {fmt(quotation.deliveryDate)}</div>
        <div><span className="text-slate-500">Approver:</span> {quotation.approverEmail ?? '-'}</div>
      </div>

      <div className="mt-6">
        <h2 className="text-base font-semibold">Items</h2>
        <div className="overflow-x-auto">
          <table className="mt-2 w-full text-sm">
            <thead>
              <tr className="border-b text-left text-slate-500">
                <th className="py-2 pr-2">Product</th>
                <th className="py-2 pr-2">HSN</th>
                <th className="py-2 pr-2">Qty</th>
                <th className="py-2 pr-2">Unit</th>
                <th className="py-2 pr-2">Price</th>
                <th className="py-2">Total</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item, index) => (
                <tr key={`${item.productName}-${index}`} className="border-b">
                  <td className="py-2 pr-2">{item.productName}</td>
                  <td className="py-2 pr-2">{quotation.items[index]?.hsnCode ?? '-'}</td>
                  <td className="py-2 pr-2">{item.quantity}</td>
                  <td className="py-2 pr-2">{item.unit}</td>
                  <td className="py-2 pr-2">{item.unitPrice != null ? item.unitPrice.toFixed(2) : '-'}</td>
                  <td className="py-2">{item.totalAmount != null ? item.totalAmount.toFixed(2) : '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-right font-semibold">Total: {total.toFixed(2)}</p>
        </div>
      </div>

      {quotation.termsSnapshot && (
        <div className="mt-4 text-sm">
          <span className="text-slate-500">Terms:</span>
          <p className="mt-1 whitespace-pre-wrap">{quotation.termsSnapshot}</p>
        </div>
      )}

      {action === 'approve' ? (
        <div className="mt-6">
          <QuotationAutoApprove token={token} />
        </div>
      ) : action === 'reject' ? (
        <div className="mt-6">
          <form method="post" action={`/api/quotes/approval/${token}`} className="space-y-2">
            <input type="hidden" name="decision" value="reject" />
            <label className="block text-sm font-medium" htmlFor="reject-reason">Rejection reason *</label>
            <textarea id="reject-reason" name="reason" required rows={3} className="w-full rounded-md border p-2 text-sm" />
            <button type="submit" className="w-full rounded-md border border-red-300 bg-white px-4 py-3 text-sm font-medium text-red-700">
              Reject quotation
            </button>
          </form>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-3 md:grid-cols-2">
          <form method="post" action={`/api/quotes/approval/${token}`}>
            <input type="hidden" name="decision" value="approve" />
            <button type="submit" className="w-full rounded-md bg-slate-900 px-4 py-3 text-sm font-medium text-white">
              Approve quotation
            </button>
          </form>
          <form method="post" action={`/api/quotes/approval/${token}`} className="space-y-2">
            <input type="hidden" name="decision" value="reject" />
            <label className="block text-sm font-medium" htmlFor="reject-reason">Rejection reason *</label>
            <textarea id="reject-reason" name="reason" required rows={3} className="w-full rounded-md border p-2 text-sm" />
            <button type="submit" className="w-full rounded-md border border-red-300 bg-white px-4 py-3 text-sm font-medium text-red-700">
              Reject quotation
            </button>
          </form>
        </div>
      )}

      <p className="mt-4 text-xs text-slate-500">
        Approving or rejecting will notify the sender. By submitting, you confirm this decision.
      </p>
      <p className="mt-1 text-xs text-slate-400">Approval recorded by {escapeHtml(quotation.approverEmail ?? '-')}.</p>
    </>
  )

  return (
    <main className="mx-auto w-full max-w-3xl p-4 md:p-8">
      <div className="rounded-xl border bg-white p-5 shadow-sm md:p-8">{content}</div>
    </main>
  )
}
