import type { ReactNode } from 'react'
import { getSampleRequestDisplayId } from '@/lib/sample-request'
import { formatProjectId } from '@/lib/utils'
import { getApprovalTotal, getApprovalRequestByToken, isApprovalStale } from '@/services/sample-approval.service'
import { ApprovalDecisionForm } from './decision-form'

export const dynamic = 'force-dynamic'

function Shell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="approval-page min-h-screen bg-[#F5F1EA] px-4 py-6 text-[#2B2118] md:py-10">
      <div className="mx-auto w-full max-w-800">
        <div className="rounded-xl border border-[#E3D9C9] bg-white p-5 shadow-sm md:p-8 text-[#2B2118]">
          <img src="/KAWMANLOGO.png" alt="Kawman ExAct" className="h-12 w-[200px] object-contain mb-3" />
          <div className="h-[4px] bg-[#5A3420] mb-5"></div>
          <h1 className="text-2xl font-semibold">{title}</h1>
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
  const { result } = await searchParams
  const request = await getApprovalRequestByToken(token)

  if (!request) {
    return (
      <Shell title="Invalid approval link">
        <p className="mt-2 text-sm text-[#6B5D50]">
          This link is invalid, has already been used, or has expired. Please ask the sender to send a new approval email.
        </p>
      </Shell>
    )
  }

  if (result === 'approved') {
    return (
      <Shell title="Request approved">
        <p className="mt-2 text-sm text-[#6B5D50]">
          Sample Request {getSampleRequestDisplayId(request.number)} — {request.customerName} has been approved.
        </p>
        <a className="mt-4 inline-block rounded-md bg-[#5A3420] px-4 py-2 text-sm font-medium text-white" href="/samples">
          Open Sample Requests
        </a>
      </Shell>
    )
  }

  if (result === 'rejected') {
    return (
      <Shell title="Request rejected">
        <p className="mt-2 text-sm text-[#6B5D50]">
          Sample Request {getSampleRequestDisplayId(request.number)} — {request.customerName} has been rejected.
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
        <p className="mt-2 text-sm text-[#6B5D50]">
          Sample Request {getSampleRequestDisplayId(request.number)} has been cancelled and cannot be approved.
        </p>
      </Shell>
    )
  }

  if (request.approvalDecisionAt || request.status !== 'PENDING_APPROVAL') {
    return (
      <Shell title="Already decided">
        <p className="mt-2 text-sm text-[#6B5D50]">
          This request has already been decided. No further action is needed.
        </p>
      </Shell>
    )
  }

  if (!request.approvalTokenExpiresAt || request.approvalTokenExpiresAt.getTime() <= Date.now()) {
    return (
      <Shell title="Approval link expired">
        <p className="mt-2 text-sm text-[#6B5D50]">
          This link has expired. Please ask the sender to send a new approval email.
        </p>
      </Shell>
    )
  }

  if (isApprovalStale(request)) {
    return (
      <Shell title="Resend required">
        <p className="mt-2 text-sm text-[#6B5D50]">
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

  return (
    <Shell title={`Approval needed: Sample Request ${getSampleRequestDisplayId(request.number)} - ${request.customerName}`}>
      <ApprovalDecisionForm
        token={token}
        request={{
          id: request.id,
          number: request.number,
          customerName: request.customerName,
          customerAddress: (request as any).customerAddress,
          customerLocation: request.customerLocation,
          contactName: request.contactName,
          salesPersonName: request.deal?.owner?.name ?? request.requestedBy?.name ?? '-',
          requestedDate: request.requestedDate,
          validityDate: request.validityDate,
          expectedDeliveryDate: request.expectedDeliveryDate,
          instructions: request.instructions,
          deliveryAddress: request.deliveryAddress,
          managerEmail: request.managerEmail,
          items,
          total,
        }}
      />
    </Shell>
  )
}
