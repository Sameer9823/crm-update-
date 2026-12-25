import 'server-only'

import { createHash, randomBytes } from 'crypto'
import { prisma } from '@/lib/db'
import { sendEmail } from '@/lib/email'
import { ownerScopeWhere } from '@/lib/record-scope-helpers'
import type { ChangeDealStageActor } from '@/services/deal-stage.service'
import { advanceDealStage } from '@/services/deal-stage.service'

export const APPROVAL_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000

export interface SendQuotationApprovalInput {
  approverUserId: string
  cc?: string[]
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
    if (quotation.status !== 'REQUESTED' && quotation.status !== 'DRAFT') {
      return { success: false, error: 'Only requested quotations can be sent for approval.' }
    }
    if (quotation.approvalDecisionAt) {
      return { success: false, error: 'This quotation has already been decided.' }
    }
    if (!actor.email) {
      return { success: false, error: 'Your email address is not set.' }
    }

    // Look up the chosen approver by user id
    const approver = await prisma.user.findUnique({
      where: { id: input.approverUserId },
      select: {
        id: true,
        name: true,
        email: true,
        status: true,
        organizationId: true,
        roles: true,
      },
    })
    if (!approver) {
      return { success: false, error: 'Approver not found.' }
    }
    if (approver.organizationId !== actor.organizationId) {
      return { success: false, error: 'Approver must belong to your organization.' }
    }
    if (approver.status !== 'ACTIVE') {
      return { success: false, error: 'Approver must be an active user.' }
    }
    // Check permission via resource grants for quotes.approve (SUPER_ADMIN exempt)
    const roleIds = (approver.roles as any[]).map((r: any) => r?.roleId).filter(Boolean)
    const grants = await prisma.resourceGrant.findMany({
      where: {
        role: { id: { in: roleIds } },
        permission: 'quotes.approve',
      },
    })
    const isSuperAdmin = (approver.roles as any[]).some((r: any) => {
      const roleName = typeof r === 'string' ? r : r?.name
      return roleName === 'SUPER_ADMIN'
    })
    const hasQuotesApprove = grants.length > 0 || isSuperAdmin
    if (!hasQuotesApprove) {
      return { success: false, error: 'Approver does not have quotation approval permission.' }
    }
    if (approver.id === actor.id) {
      return { success: false, error: 'You cannot approve your own quotation.' }
    }
    if (quotation.createdBy.id === approver.id) {
      return { success: false, error: 'Approver cannot be the quotation creator.' }
    }

    const managerEmail = approver.email
    if (!managerEmail) {
      return { success: false, error: 'Approver has no email address on file.' }
    }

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

    const html = `
      <!DOCTYPE html>
      <html>
      <head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
      <body style="margin:0;padding:0;font-family:Arial,Helvetica,sans-serif;background:#F5F1EA;color:#0f172a">
      <table width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:640px;margin:24px auto;background:#ffffff;border:1px solid #cbd5e1;border-radius:8px;overflow:hidden">
        <tr>
          <td style="padding:24px 32px">
            <table width="100%" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td style="vertical-align:top;width:auto;padding-right:16px">
                  <img src="${escapeHtml(logoUrl)}" alt="Organisation logo" style="width:48px;height:auto;display:block;border-radius:4px">
                </td>
                <td style="vertical-align:top">
                  <div style="font-size:20px;font-weight:bold;color:#5A3420;line-height:1.2">${escapeHtml(sellerName)}</div>
                  ${sellerAddress ? `<div style="font-size:13px;color:#475569">${escapeHtml(sellerAddress)}</div>` : ''}
                  <div style="font-size:13px;color:#475569;display:flex;align-items:center;gap:8px">
                    ${sellerPhone ? `<span>${escapeHtml(sellerPhone)}</span>` : ''}
                    ${sellerPhone && sellerEmail ? `<span style="color:#64748b">·</span>` : ''}
                    ${sellerEmail ? `<span>${escapeHtml(sellerEmail)}</span>` : ''}
                  </div>
                  ${sellerGstin ? `<div style="font-size:12px;font-family:monospace;color:#475569">GSTIN: ${escapeHtml(sellerGstin)}</div>` : ''}
                </td>
                <td style="vertical-align:top;text-align:right;width:40%">
                  <div style="font-size:20px;font-weight:bold;color:#5A3420">QUOTATION</div>
                  <div style="font-size:13px;color:#0f172a;font-weight:bold"># QN: ${escapeHtml(details.quotationId)}</div>
                  <div style="font-size:13px;color:#475569"><span style="color:#64748b">Date:</span> ${escapeHtml(fmtDate(details.quotationDate))}</div>
                  <div style="font-size:13px;color:#475569"><span style="color:#64748b">Validity:</span> ${escapeHtml(fmtDate(details.validityDate))}</div>
                </td>
              </tr>
            </table>
            <hr style="border:none;border-top:2px solid #5A3420;margin:20px 0">

            <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:0">
              <tr>
                <td width="50%" style="vertical-align:top;padding-right:16px">
                  <div style="font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.5px;color:#64748b">Quote To</div>
                  <div style="font-size:15px;font-weight:600;color:#0f172a">${escapeHtml(details.customerName)}</div>
                  ${details.customerLocation ? `<div style="font-size:13px;color:#475569">${escapeHtml(details.customerLocation)}</div>` : ''}
                </td>
                <td width="50%" style="vertical-align:top;text-align:right">
                  ${details.salespersonName ? `<div style="font-size:13px;color:#475569"><span style="color:#64748b">Salesperson:</span> ${escapeHtml(details.salespersonName)}</div>` : ''}
                  ${details.customerState ? `<div style="font-size:13px;color:#475569"><span style="color:#64748b">State:</span> ${escapeHtml(details.customerState)}</div>` : ''}
                </td>
              </tr>
            </table>

            <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:20px;border:1px solid #cbd5e1;border-radius:6px;overflow:hidden">
              <thead>
                <tr style="background:#5A3420">
                  <th style="padding:8px 6px;text-align:left;font-size:11px;font-weight:bold;color:#ffffff;text-transform:uppercase">S.No</th>
                  <th style="padding:8px 6px;text-align:left;font-size:11px;font-weight:bold;color:#ffffff;text-transform:uppercase">Product</th>
                  <th style="padding:8px 6px;text-align:center;font-size:11px;font-weight:bold;color:#ffffff;text-transform:uppercase">HSN/SAC</th>
                  <th style="padding:8px 6px;text-align:center;font-size:11px;font-weight:bold;color:#ffffff;text-transform:uppercase">Quantity</th>
                  <th style="padding:8px 6px;text-align:center;font-size:11px;font-weight:bold;color:#ffffff;text-transform:uppercase">UOM</th>
                  <th style="padding:8px 6px;text-align:right;font-size:11px;font-weight:bold;color:#ffffff;text-transform:uppercase">Rate</th>
                  <th style="padding:8px 6px;text-align:center;font-size:11px;font-weight:bold;color:#ffffff;text-transform:uppercase">GST %</th>
                  <th style="padding:8px 6px;text-align:right;font-size:11px;font-weight:bold;color:#ffffff;text-transform:uppercase">GST Amount</th>
                  <th style="padding:8px 6px;text-align:right;font-size:11px;font-weight:bold;color:#ffffff;text-transform:uppercase">Amount</th>
                </tr>
              </thead>
              <tbody>
                ${details.items.map((item, index) => `
                  <tr style="border-bottom:1px solid #cbd5e1">
                    <td style="padding:8px 6px;font-size:13px;text-align:center">${index + 1}</td>
                    <td style="padding:8px 6px;font-size:13px">${escapeHtml(item.productName)}</td>
                    <td style="padding:8px 6px;font-size:13px;text-align:center">${escapeHtml(item.hsnCode ?? '—')}</td>
                    <td style="padding:8px 6px;font-size:13px;text-align:center">${item.quantity}</td>
                    <td style="padding:8px 6px;font-size:13px;text-align:center">${escapeHtml(item.unit)}</td>
                    <td style="padding:8px 6px;font-size:13px;text-align:right">${money(item.unitPrice)}</td>
                    <td style="padding:8px 6px;font-size:13px;text-align:center">${item.gstRate != null ? Number(item.gstRate) : '-'}%</td>
                    <td style="padding:8px 6px;font-size:13px;text-align:right">${money(item.gstAmount)}</td>
                    <td style="padding:8px 6px;font-size:13px;text-align:right">${money(item.totalAmount)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>

            <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:20px">
              <tr>
                <td width="70%"></td>
                <td width="30%" style="text-align:right">
                  <table cellpadding="0" cellspacing="0" border="0">
                    <tr>
                      <td style="padding:4px 0;font-size:13px;color:#475569">Subtotal</td>
                      <td style="padding:4px 0;font-size:13px;text-align:right">${money(details.subtotal)}</td>
                    </tr>
                    <tr>
                      <td style="padding:4px 0;font-size:13px;color:#475569">CGST</td>
                      <td style="padding:4px 0;font-size:13px;text-align:right">${(Number(details.gstAmount ?? 0) / 2).toFixed(2)}</td>
                    </tr>
                    <tr>
                      <td style="padding:4px 0;font-size:13px;color:#475569">SGST</td>
                      <td style="padding:4px 0;font-size:13px;text-align:right">${(Number(details.gstAmount ?? 0) / 2).toFixed(2)}</td>
                    </tr>
                    <tr style="border-top:1px solid #5A3420;font-weight:bold">
                      <td style="padding:4px 0;font-size:14px;color:#0f172a">Grand Total</td>
                      <td style="padding:4px 0;font-size:14px;text-align:right;color:#5A3420;font-weight:bold">${money(details.total)}</td>
                    </tr>
                  </table>
                </td>
              </tr>
            </table>

            ${details.termsSnapshot ? `
            <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:20px;border:1px solid #cbd5e1;border-radius:6px">
              <tr>
                <td style="padding:16px">
                  <div style="font-size:13px;font-weight:bold;color:#5A3420">Terms and Conditions</div>
                  <div style="font-size:13px;color:#475569;margin-top:8px">${escapeHtml(details.termsSnapshot)}</div>
                </td>
              </tr>
            </table>
            ` : ''}

            <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:28px">
              <tr>
                <td style="text-align:center">
                  <a href="${escapeHtml(approveUrl)}" style="display:inline-block;padding:12px 24px;background:#5A3420;color:#ffffff;text-decoration:none;border-radius:6px;font-size:14px;font-weight:600">Approve</a>
                  &nbsp;
                  <a href="${escapeHtml(rejectUrl)}" style="display:inline-block;padding:12px 24px;background:#dc2626;color:#ffffff;text-decoration:none;border-radius:6px;font-size:14px;font-weight:600">Reject</a>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
      </body>
      </html>
    `

    const text = `Approval needed: Quotation ${details.quotationId} - ${details.customerName}\n\nOpen the secure link to approve or reject.`

    const result = await sendEmail({
      to: managerEmail,
      cc: input.cc?.join(','),
      subject: `Approval needed: Quotation ${details.quotationId} - ${details.customerName}`,
      html,
      text,
      replyTo: actor.email,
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

      if (updated.count !== 1) return { ok: false }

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

      return { ok: true }
    })

    if (!outcome.ok) {
      return { success: false, error: 'This approval link is no longer valid or has already been used.' }
    }

    const details = toDetails(quotation as unknown as QuotationApprovalRecord, null)
    const quotationUrl = `${baseUrl}/quotes/${quotation.id}`

    if (decision === 'approve') {
      // Atomic: advance deal stage inside same transaction context via nested call
      let stageWarning: string | undefined
      if (quotation.deal) {
        const actor: ChangeDealStageActor = {
          id: approverActor?.id ?? quotation.createdBy.id,
          name: approverActor?.name ?? quotation.createdBy.name ?? 'System',
          organizationId: quotation.organizationId,
          roles: ['ADMIN'],
        }
        const stageResult = await advanceDealStage({ dealId: quotation.deal.id, toStage: 'APPROVED', actor })
        if (!stageResult.success) {
          stageWarning = stageResult.error ?? 'The deal stage did not move to APPROVED.'
        }
      }

      const to = quotation.approvalFromEmail ?? quotation.createdBy.email
      if (to) {
        await sendEmail({
          to,
          subject: `Approved: Quotation ${details.quotationId} - ${details.customerName}`,
          html: `<h2>Quotation ${details.quotationId} approved</h2><p>Customer: ${escapeHtml(details.customerName)}</p><p>Total: ${details.total.toFixed(2)}</p><p>Approved by: ${escapeHtml(approverActor?.name ?? quotation.approverEmail ?? 'Manager')}</p><p>View: ${escapeHtml(quotationUrl)}</p>`,
          text: `Quotation ${details.quotationId} approved. Approved by: ${approverActor?.name ?? quotation.approverEmail ?? 'Manager'}. View: ${quotationUrl}`,
        })
      }
      return { success: true, status: 'APPROVED', warning: stageWarning }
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
