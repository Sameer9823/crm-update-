import 'server-only'

import { createHash, randomBytes } from 'crypto'
import { prisma } from '@/lib/db'
import { sendEmail } from '@/lib/email'
import { ownerScopeWhere } from '@/lib/record-scope-helpers'
import type { ChangeDealStageActor } from '@/services/deal-stage.service'
import { advanceDealStage } from '@/services/deal-stage.service'

export const APPROVAL_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000

export interface SendQuotationApprovalInput {
  fromEmail: string
  managerEmail: string
  note?: string
}

export interface SendQuotationApprovalActor extends ChangeDealStageActor {
  permissions?: string[]
}

export type SendQuotationApprovalResult =
  | { success: true; warning?: string }
  | { success: false; error: string }

export type DecideQuotationApprovalResult =
  | { success: true; status: string; warning?: string }
  | { success: false; error: string }

export interface QuotationApprovalRecord {
  id: string
  quotationNumber: string
  organizationId: string
  customerName: string
  customerLocation: string | null
  contactName: string | null
  contactEmail: string | null
  salespersonName: string
  quotationDate: Date
  validityDate: Date
  deliveryDate: Date | null
  subtotal: unknown
  gstAmount: unknown
  totalAmount: unknown
  isInterState: boolean
  sellerSnapshot: unknown
  termsSnapshot: string | null
  rejectedReason: string | null
  approvalSentAt: Date | null
  approvalTokenExpiresAt: Date | null
  approvalDecisionAt: Date | null
  approverEmail: string | null
  status: string
  items: Array<{
    id: string
    productId: string | null
    productName: string
    hsnCode: string | null
    quantity: unknown
    unit: string
    unitPrice: unknown
    gstRate: unknown
    taxableAmount: unknown
    gstAmount: unknown
    totalAmount: unknown
  }>
  deal: { id: string; name: string; owner: { id: string; name: string | null; email: string } } | null
  createdBy: { id: string; name: string | null; email: string }
}

export type QuotationApprovalPageData = QuotationApprovalRecord

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function getAppUrl(): string {
  const raw = process.env.NEXT_PUBLIC_APP_URL
  if (!raw) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('NEXT_PUBLIC_APP_URL is required in production.')
    }
    return 'http://localhost:3000'
  }

  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new Error('NEXT_PUBLIC_APP_URL must be a valid URL.')
  }

  if (process.env.NODE_ENV === 'production') {
    const host = url.hostname
    if (host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1') {
      throw new Error('NEXT_PUBLIC_APP_URL must not point to localhost in production.')
    }
  }

  return url.toString().replace(/\/+$/, '')
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

function newToken(): string {
  return randomBytes(32).toString('base64url')
}

function confirmationUrl(token: string, action: 'approve' | 'reject'): string {
  return `${getAppUrl()}/approval/${token}?action=${action}`
}

function validateEmail(email: string): string {
  const trimmed = email.trim()
  if (!EMAIL_PATTERN.test(trimmed)) throw new Error('Enter a valid email address.')
  return trimmed
}

function toDetails(record: QuotationApprovalRecord, note?: string | null) {
  const itemTotal = record.items.reduce((sum, item) => sum + Number(item.totalAmount ?? 0), 0)
  const total = Number(record.totalAmount ?? itemTotal)

  return {
    quotationId: record.quotationNumber,
    customerName: record.customerName,
    customerLocation: record.customerLocation,
    contactName: record.contactName,
    salespersonName: record.salespersonName,
    quotationDate: record.quotationDate,
    validityDate: record.validityDate,
    deliveryDate: record.deliveryDate,
    items: record.items.map((item) => ({
      productName: item.productName,
      hsnCode: item.hsnCode,
      quantity: Number(item.quantity),
      unit: item.unit,
      unitPrice: item.unitPrice != null ? Number(item.unitPrice) : null,
      totalAmount: item.totalAmount != null ? Number(item.totalAmount) : null,
    })),
    subtotal: record.subtotal != null ? Number(record.subtotal) : null,
    gstAmount: record.gstAmount != null ? Number(record.gstAmount) : null,
    total,
    isInterState: record.isInterState,
    sellerSnapshot: record.sellerSnapshot,
    termsSnapshot: record.termsSnapshot,
    rejectedReason: record.rejectedReason,
    note,
  }
}

async function loadQuotation(id: string, actor?: ChangeDealStageActor): Promise<QuotationApprovalRecord | null> {
    const quotation = await prisma.quotation.findFirst({
      where: {
        id,
        ...(actor ? { organizationId: actor.organizationId, ...ownerScopeWhere<Record<string, unknown>>(actor as any) } : {}),
      },
      include: {
        items: { orderBy: { createdAt: 'asc' } },
        deal: { include: { owner: { select: { id: true, name: true, email: true } } } },
        createdBy: { select: { id: true, name: true, email: true } },
      },
    })
  return quotation as unknown as QuotationApprovalRecord | null
}

export async function sendForApproval(
  quotationId: string,
  input: SendQuotationApprovalInput,
  actor: SendQuotationApprovalActor
): Promise<SendQuotationApprovalResult> {
  try {
    const managerEmail = validateEmail(input.managerEmail)
    const fromEmail = validateEmail(input.fromEmail)

    const quotation = await loadQuotation(quotationId, actor)
    if (!quotation) return { success: false, error: 'Quotation not found or not accessible.' }
    if (quotation.status !== 'REQUESTED' && quotation.status !== 'DRAFT') {
      return { success: false, error: 'Only requested quotations can be sent for approval.' }
    }
    if (quotation.approvalDecisionAt) {
      return { success: false, error: 'This quotation has already been decided.' }
    }
    if (managerEmail === fromEmail) {
      return { success: false, error: 'Manager email cannot match the sender email.' }
    }
    if (quotation.createdBy.email === managerEmail) {
      return { success: false, error: 'Manager email cannot match the quotation creator email.' }
    }

    const token = newToken()
    const tokenHash = hashToken(token)
    const expiresAt = new Date(Date.now() + APPROVAL_TOKEN_TTL_MS)
    const sentAt = new Date()
    const details = toDetails(quotation, input.note ?? null)
    const approveUrl = confirmationUrl(token, 'approve')
    const rejectUrl = confirmationUrl(token, 'reject')

    const html = `
      <h2>Approval needed: Quotation ${details.quotationId}</h2>
      <p><strong>Customer:</strong> ${details.customerName}</p>
      ${details.customerLocation ? `<p><strong>Location:</strong> ${details.customerLocation}</p>` : ''}
      <p><strong>Sales Person:</strong> ${details.salespersonName}</p>
      <p><strong>Quotation Date:</strong> ${details.quotationDate.toLocaleDateString()}</p>
      <p><strong>Validity Until:</strong> ${details.validityDate.toLocaleDateString()}</p>
      ${details.deliveryDate ? `<p><strong>Expected Delivery:</strong> ${details.deliveryDate.toLocaleDateString()}</p>` : ''}
      <h3>Items</h3>
      <table border="1" cellpadding="6" cellspacing="0" style="border-collapse:collapse;width:100%">
        <thead>
          <tr style="background:#f0f0f0">
            <th>Product</th><th>HSN</th><th>Qty</th><th>Unit</th><th>Unit Price</th><th>Total</th>
          </tr>
        </thead>
        <tbody>
          ${details.items.map((item) => `
            <tr>
              <td>${escapeHtml(item.productName)}</td>
              <td>${escapeHtml(item.hsnCode ?? '')}</td>
              <td>${item.quantity}</td>
              <td>${escapeHtml(item.unit)}</td>
              <td>${item.unitPrice != null ? Number(item.unitPrice).toFixed(2) : '-'}</td>
              <td>${item.totalAmount != null ? Number(item.totalAmount).toFixed(2) : '-'}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
      <p><strong>Subtotal:</strong> ${details.subtotal != null ? Number(details.subtotal).toFixed(2) : '-'}</p>
      <p><strong>GST:</strong> ${details.gstAmount != null ? Number(details.gstAmount).toFixed(2) : '-'}</p>
      <p><strong>Grand Total:</strong> ${details.total.toFixed(2)}</p>
      ${details.note ? `<p><strong>Note:</strong> ${escapeHtml(details.note)}</p>` : ''}
      <p style="margin-top:24px">
        <a href="${approveUrl}" style="display:inline-block;padding:10px 20px;background:#2563eb;color:#fff;text-decoration:none;border-radius:6px">Approve</a>
        <a href="${rejectUrl}" style="display:inline-block;padding:10px 20px;background:#dc2626;color:#fff;text-decoration:none;border-radius:6px">Reject</a>
      </p>
      <p>Or open directly:<br>Approve: ${escapeHtml(approveUrl)}<br>Reject: ${escapeHtml(rejectUrl)}</p>
    `

    const text = `Approval needed: Quotation ${details.quotationId} - ${details.customerName}\n\nApprove: ${approveUrl}\nReject: ${rejectUrl}`

    const result = await sendEmail({
      to: managerEmail,
      subject: `Approval needed: Quotation ${details.quotationId} - ${details.customerName}`,
      html,
      text,
      replyTo: fromEmail,
    })

    if (!result.delivered) {
      return { success: false, error: 'The approval email could not be sent. Please check the email configuration and try again.' }
    }

    const wasResent = Boolean(quotation.approvalSentAt)

    await prisma.$transaction(async (tx) => {
      await tx.quotation.update({
        where: { id: quotation.id },
        data: {
          approverEmail: managerEmail,
          approvalFromEmail: fromEmail,
          approvalTokenHash: tokenHash,
          approvalTokenExpiresAt: expiresAt,
          approvalSentAt: sentAt,
        },
      })
    })

    return { success: true, warning: wasResent ? 'Approval email resent.' : undefined }
  } catch (err) {
    if (err instanceof Error && err.message === 'At least one email is required.') return { success: false, error: err.message }
    return { success: false, error: err instanceof Error ? err.message : 'Failed to send the approval email.' }
  }
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export async function decideQuotationApproval(
  token: string,
  decision: 'approve' | 'reject',
  reason?: string
): Promise<DecideQuotationApprovalResult> {
  try {
    const trimmedToken = token.trim()
    if (!trimmedToken) return { success: false, error: 'This approval link is invalid.' }
    if (decision !== 'approve' && decision !== 'reject') {
      return { success: false, error: 'Invalid decision.' }
    }
    if (decision === 'reject' && !reason?.trim()) {
      return { success: false, error: 'A rejection reason is required.' }
    }

    const tokenHash = hashToken(trimmedToken)
    const quotation = await prisma.quotation.findFirst({
      where: { approvalTokenHash: tokenHash },
      include: {
        items: { orderBy: { createdAt: 'asc' } },
        deal: { include: { owner: { select: { id: true, name: true, email: true } } } },
        createdBy: { select: { id: true, name: true, email: true } },
      },
    })

    if (!quotation) return { success: false, error: 'This approval link is invalid or has already been used.' }
    if (!quotation.approvalTokenExpiresAt || quotation.approvalTokenExpiresAt.getTime() <= Date.now()) {
      return { success: false, error: 'This approval link has expired. Please ask the sender to send a new approval email.' }
    }
    if (quotation.status !== 'REQUESTED') {
      return { success: false, error: 'This quotation has already been decided.' }
    }
    if (quotation.approvalDecisionAt) {
      return { success: false, error: 'This quotation has already been decided.' }
    }

    const decidedAt = new Date()
    const approverName = `Manager ${quotation.approverEmail ?? ''}`
    const baseUrl = getAppUrl()

    const outcome = await prisma.$transaction(async (tx): Promise<{ ok: boolean }> => {
      const updated = await tx.quotation.updateMany({
        where: {
          id: quotation.id,
          approvalTokenHash: tokenHash,
          status: 'REQUESTED',
        },
        data: decision === 'approve'
          ? {
              status: 'APPROVED',
              approvedAt: decidedAt,
              approvedById: null,
              approvalTokenHash: null,
              approvalTokenExpiresAt: null,
              approvalDecisionAt: decidedAt,
            }
          : {
              status: 'REJECTED',
              rejectedReason: reason?.trim() ?? null,
              rejectedAt: decidedAt,
              rejectedById: null,
              approvalTokenHash: null,
              approvalTokenExpiresAt: null,
              approvalDecisionAt: decidedAt,
            },
      })

      if (updated.count !== 1) return { ok: false }

      return { ok: true }
    })

    if (!outcome.ok) {
      return { success: false, error: 'This approval link is no longer valid or has already been used.' }
    }

    const details = toDetails(quotation as QuotationApprovalRecord, null)
    const quotationUrl = `${baseUrl}/quotes/${quotation.id}`

    if (decision === 'approve') {
      // Move deal to APPROVED stage
      if (quotation.deal) {
        const actor: ChangeDealStageActor = {
          id: quotation.createdBy.id,
          name: quotation.createdBy.name ?? 'System',
          organizationId: quotation.organizationId,
          roles: ['ADMIN'],
        }
        try {
          await advanceDealStage({ dealId: quotation.deal.id, toStage: 'APPROVED', actor })
        } catch (err) {
          return { success: false, error: err instanceof Error ? err.message : 'Failed to move the deal to APPROVED.' }
        }
      }

      const to = quotation.approvalFromEmail ?? quotation.createdBy.email
      if (to) {
        await sendEmail({
          to,
          subject: `Approved: Quotation ${details.quotationId} - ${details.customerName}`,
          html: `<h2>Quotation ${details.quotationId} approved</h2><p>Customer: ${escapeHtml(details.customerName)}</p><p>Total: ${details.total.toFixed(2)}</p><p>View: ${escapeHtml(quotationUrl)}</p>`,
          text: `Quotation ${details.quotationId} approved. View: ${quotationUrl}`,
        })
      }
      return { success: true, status: 'APPROVED' }
    }

    const to = quotation.approvalFromEmail ?? quotation.createdBy.email
    if (to) {
      await sendEmail({
        to,
        subject: `Rejected: Quotation ${details.quotationId} - ${details.customerName}`,
        html: `<h2>Quotation ${details.quotationId} rejected</h2><p>Customer: ${escapeHtml(details.customerName)}</p><p>Reason: ${escapeHtml(reason ?? '')}</p><p>View: ${escapeHtml(quotationUrl)}</p>`,
        text: `Quotation ${details.quotationId} rejected. Reason: ${reason ?? ''}\nView: ${quotationUrl}`,
      })
    }
    return { success: true, status: 'REJECTED' }
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to record the decision.' }
  }
}

export async function getQuotationApprovalByToken(token: string): Promise<QuotationApprovalPageData | null> {
  const trimmed = token.trim()
  if (!trimmed) return null
  const quotation = await prisma.quotation.findFirst({
    where: { approvalTokenHash: hashToken(trimmed) },
    include: {
      items: { orderBy: { createdAt: 'asc' } },
      deal: { include: { owner: { select: { id: true, name: true, email: true } } } },
      createdBy: { select: { id: true, name: true, email: true } },
    },
  })
  return quotation as unknown as QuotationApprovalPageData | null
}
