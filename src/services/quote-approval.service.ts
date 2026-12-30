import 'server-only'

import { createHash, randomBytes } from 'crypto'
import { prisma } from '@/lib/db'
import { sendEmail } from '@/lib/email'
import { QuotationApprovalTemplate } from '@/lib/email/templates/quotation-approval'
import { ownerScopeWhere } from '@/lib/record-scope-helpers'
import { formatAddress } from '@/lib/address'
import type { ChangeDealStageActor } from '@/services/deal-stage.service'
import { advanceDealStage } from '@/services/deal-stage.service'
import { resolveApprovalManager } from '@/services/approver.validation'

export const APPROVAL_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000

export interface SendQuotationApprovalInput {
  managerEmail: string
  cc?: string
  note?: string
}

export interface SendQuotationApprovalActor extends ChangeDealStageActor {
  permissions?: string[]
  email?: string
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
  customerState?: string | null
  customerAddress?: string | null
  deliveryAddressType?: string | null
  deliveryAddress?: string | null
  deliveryCity?: string | null
  deliveryState?: string | null
  deliveryCountry?: string | null
  deliveryPinCode?: string | null
  deliveryRecipientName?: string | null
  deliveryRecipientPhone?: string | null
  quoteToSnapshot?: string | null
  deliverToSnapshot?: string | null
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
  approverUserId: string | null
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
  return `${getAppUrl()}/quotes/approval/${token}?action=${action}`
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
    customerState: record.customerState,
    quoteTo: record.quoteToSnapshot ?? record.customerAddress ?? null,
    deliverTo:
      record.deliveryAddressType === 'DIFFERENT'
        ? record.deliverToSnapshot ??
          formatAddress({
            address: record.deliveryAddress,
            city: record.deliveryCity,
            state: record.deliveryState,
            country: record.deliveryCountry,
            pinCode: record.deliveryPinCode,
          }) ??
          null
        : null,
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
      gstRate: item.gstRate != null ? Number(item.gstRate) : null,
      gstAmount: item.gstAmount != null ? Number(item.gstAmount) : null,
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
    const quotation = await loadQuotation(quotationId, actor)
    if (!quotation) return { success: false, error: 'Quotation not found or not accessible.' }
    if (quotation.status !== 'REQUESTED') {
      return { success: false, error: 'Only requested quotations can be sent for approval.' }
    }
    if (quotation.approvalDecisionAt) {
      return { success: false, error: 'This quotation has already been decided.' }
    }
    if (!actor.email) {
      return { success: false, error: 'Your email address is not set.' }
    }

    // Validate To (manager email)
    const managerEmail = validateEmail(input.managerEmail)

    // Validate CC (comma-separated, optional)
    const ccEmails: string[] = []
    if (input.cc?.trim()) {
      const parts = input.cc.split(',').map((c) => c.trim()).filter(Boolean)
      for (const part of parts) {
        ccEmails.push(validateEmail(part))
      }
    }

    // Block To or CC that matches sender or quotation creator (case-insensitive)
    const senderEmail = actor.email?.toLowerCase()
    const creatorEmail = quotation.createdBy.email?.toLowerCase()
    const blockedEmails = [senderEmail, creatorEmail].filter(Boolean) as string[]
    const allEmails = [managerEmail, ...ccEmails]
    for (const email of allEmails) {
      if (blockedEmails.includes(email.toLowerCase())) {
        return { success: false, error: 'Manager email cannot be the sender or quotation creator.' }
      }
    }
    if (ccEmails.some((e) => e.toLowerCase() === managerEmail.toLowerCase())) {
      return { success: false, error: 'CC cannot duplicate the To address.' }
    }

    const approver = await resolveApprovalManager({
      managerEmail,
      organizationId: quotation.organizationId,
      blockedEmails: [actor.email, quotation.createdBy.email],
    })

    const token = newToken()
    const tokenHash = hashToken(token)
    const expiresAt = new Date(Date.now() + APPROVAL_TOKEN_TTL_MS)
    const sentAt = new Date()
    const details = toDetails(quotation, input.note ?? null)
    const approveUrl = confirmationUrl(token, 'approve')
    const rejectUrl = confirmationUrl(token, 'reject')

    const seller = (details.sellerSnapshot as any) ?? {}
    const sellerName = seller.name ?? 'Kawman ExAct'
    const sellerAddress = seller.address ?? ''
    const sellerPhone = seller.phone ?? ''
    const sellerEmail = seller.email ?? ''
    const sellerGstin = seller.gstin ?? ''

    function fmtDate(d: Date | string | null | undefined): string {
      if (!d) return '-'
      return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    }

    function money(v: unknown): string {
      return v != null ? Number(v).toFixed(2) : '-'
    }

    const appUrl = getAppUrl()
    const logoUrl = seller.logo ? `${appUrl}${seller.logo.startsWith('/') ? seller.logo : '/' + seller.logo}` : `${appUrl}/KAWMANLOGO.png`

    const { html, text } = QuotationApprovalTemplate({
      sellerName,
      sellerAddress: sellerAddress || undefined,
      sellerPhone: sellerPhone || undefined,
      sellerEmail: sellerEmail || undefined,
      sellerGstin: sellerGstin || undefined,
      quotationId: details.quotationId,
      quotationDate: details.quotationDate,
      validityDate: details.validityDate,
      customerName: details.customerName,
      customerLocation: details.customerLocation,
      customerState: details.customerState,
      quoteTo: details.quoteTo,
      deliverTo: details.deliverTo,
      salespersonName: details.salespersonName,
      items: details.items,
      subtotal: details.subtotal,
      gstAmount: details.gstAmount,
      total: details.total,
      termsSnapshot: details.termsSnapshot,
      approveUrl,
      rejectUrl,
    })

    const result = await sendEmail({
      to: managerEmail,
      cc: ccEmails.length > 0 ? ccEmails.join(',') : undefined,
      subject: `Approval needed: Quotation ${details.quotationId} - ${details.customerName}`,
      html,
      text,
      replyTo: actor.email,
    })

    if (!result.delivered) {
      return { success: false, error: 'The approval email could not be sent. Please check the email configuration and try again.' }
    }

    if (ccEmails.length > 0) {
      // Send CC a copy without Approve/Reject buttons
      await sendEmail({
        to: ccEmails.join(','),
        subject: `Approval needed: Quotation ${details.quotationId} - ${details.customerName}`,
        html: `<h2>Quotation ${details.quotationId} - Approval Requested</h2><p>Customer: ${details.customerName}</p><p>Total: ${details.total.toFixed(2)}</p><p>A secure approval link has been sent to ${managerEmail}. You are receiving this as a CC copy.</p><p>View: ${getAppUrl()}/quotes/${quotation.id}</p>`,
        text: `Quotation ${details.quotationId} - Approval Requested. Customer: ${details.customerName}. Total: ${details.total.toFixed(2)}. A secure approval link has been sent to ${managerEmail}. View: ${getAppUrl()}/quotes/${quotation.id}`,
        replyTo: actor.email,
      })
    }

    const wasResent = Boolean(quotation.approvalSentAt)

    await prisma.$transaction(async (tx) => {
      await tx.quotation.update({
        where: { id: quotation.id },
        data: {
          approverEmail: managerEmail,
          approverUserId: approver.id,
          approvalFromEmail: actor.email,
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

    if (!quotation.approverEmail) {
      return { success: false, error: 'This approval link is no longer valid.' }
    }
    try {
      await resolveApprovalManager({
        managerEmail: quotation.approverEmail,
        organizationId: quotation.organizationId,
        blockedEmails: [quotation.approvalFromEmail ?? '', quotation.createdBy.email],
      })
    } catch {
      return { success: false, error: 'This approval link is no longer valid: the manager is not an active user with a manager role.' }
    }

    const decidedAt = new Date()
    const baseUrl = getAppUrl()

    // Determine the approver actor for audit/activity rows
    let approverActor: { id: string; name: string | null; email: string } | null = null
    if (quotation.approverUserId) {
      const user = await prisma.user.findUnique({
        where: { id: quotation.approverUserId },
        select: { id: true, name: true, email: true },
      })
      if (user) approverActor = user
    }

    let alreadyDecided = false
    try {
      await prisma.$transaction(async (tx) => {
        const updated = await tx.quotation.updateMany({
          where: {
            id: quotation.id,
            approvalTokenHash: tokenHash,
            status: 'REQUESTED',
          },
          data: decision === 'approve'
            ? {
                status: 'APPROVED',
                approvedById: approverActor?.id ?? null,
                approvedAt: decidedAt,
                approverEmail: null,
                approvalFromEmail: null,
                approvalTokenHash: null,
                approvalTokenExpiresAt: null,
                approvalSentAt: null,
                approvalDecisionAt: decidedAt,
              }
            : {
                status: 'REJECTED',
                rejectedReason: reason?.trim() ?? null,
                rejectedById: approverActor?.id ?? null,
                rejectedAt: decidedAt,
                approverEmail: null,
                approvalFromEmail: null,
                approvalTokenHash: null,
                approvalTokenExpiresAt: null,
                approvalSentAt: null,
                approvalDecisionAt: decidedAt,
              },
        })

        if (updated.count !== 1) {
          alreadyDecided = true
          throw new Error('QUOTATION_ALREADY_DECIDED')
        }

        // Write Activity row with approver as actor
        const actorName = approverActor?.name ?? `Manager ${quotation.approverEmail ?? ''}`
        const actorEmail = approverActor?.email ?? quotation.approverEmail ?? ''
        await tx.activity.create({
          data: {
            type: decision === 'approve' ? 'QUOTATION_APPROVED' : 'QUOTATION_REJECTED',
            description: `${actorName} ${decision === 'approve' ? 'approved' : 'rejected'} quotation ${quotation.quotationNumber}${decision === 'reject' ? `: ${reason}` : ''}`,
            organizationId: quotation.organizationId,
            actorId: approverActor?.id ?? quotation.createdBy.id,
            dealId: quotation.dealId,
          },
        })

        await tx.auditLog.create({
          data: {
            action: 'UPDATE',
            resource: 'Quotation',
            resourceId: quotation.id,
            metadata: { quotationNumber: quotation.quotationNumber, change: decision, reason: decision === 'reject' ? reason : null },
            organizationId: quotation.organizationId,
            actorId: approverActor?.id ?? quotation.createdBy.id,
          },
        })

        // Advance deal stage to APPROVED inside the same transaction for approve decisions
        if (decision === 'approve' && quotation.deal) {
          const dealActor: ChangeDealStageActor = {
            id: approverActor?.id ?? quotation.createdBy.id,
            name: approverActor?.name ?? quotation.createdBy.name ?? 'System',
            organizationId: quotation.organizationId,
            roles: ['ADMIN'],
          }
          const stageResult = await advanceDealStage({ dealId: quotation.deal.id, toStage: 'APPROVED', actor: dealActor, tx })
          if (!stageResult.success) {
            throw new Error(stageResult.error ?? 'Failed to advance deal stage to APPROVED.')
          }
        }
      })
    } catch (err) {
      if (alreadyDecided) {
        return { success: false, error: 'This approval link is no longer valid or has already been used.' }
      }
      throw err
    }

    const details = toDetails(quotation as unknown as QuotationApprovalRecord, null)
    const quotationUrl = `${baseUrl}/quotes/${quotation.id}`

    if (decision === 'approve') {
      const to = quotation.approvalFromEmail ?? quotation.createdBy.email
      if (to) {
        await sendEmail({
          to,
          subject: `Approved: Quotation ${details.quotationId} - ${details.customerName}`,
          html: `<h2>Quotation ${details.quotationId} approved</h2><p>Customer: ${escapeHtml(details.customerName)}</p><p>Total: ${details.total.toFixed(2)}</p><p>Approved by: ${escapeHtml(approverActor?.name ?? quotation.approverEmail ?? 'Manager')}</p><p>View: ${escapeHtml(quotationUrl)}</p>`,
          text: `Quotation ${details.quotationId} approved. Approved by: ${approverActor?.name ?? quotation.approverEmail ?? 'Manager'}. View: ${quotationUrl}`,
        })
      }
      return { success: true, status: 'APPROVED' }
    }

    const to = quotation.approvalFromEmail ?? quotation.createdBy.email
    if (to) {
      await sendEmail({
        to,
        subject: `Rejected: Quotation ${details.quotationId} - ${details.customerName}`,
        html: `<h2>Quotation ${details.quotationId} rejected</h2><p>Customer: ${escapeHtml(details.customerName)}</p><p>Reason: ${escapeHtml(reason ?? '')}</p><p>Rejected by: ${escapeHtml(approverActor?.name ?? quotation.approverEmail ?? 'Manager')}</p><p>View: ${escapeHtml(quotationUrl)}</p>`,
        text: `Quotation ${details.quotationId} rejected. Reason: ${reason ?? ''}. Rejected by: ${approverActor?.name ?? quotation.approverEmail ?? 'Manager'}. View: ${quotationUrl}`,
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
