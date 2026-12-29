import 'server-only'

import { createHash, randomBytes } from 'crypto'
import { prisma } from '@/lib/db'
import { sendEmail } from '@/lib/email'
import { getSampleRequestDisplayId } from '@/lib/sample-request'
import { formatAddress } from '@/lib/address'
import type { SampleRequest, SampleStatus } from '@/generated/prisma'
import { ownerScopeWhere } from '@/lib/record-scope-helpers'
import type { ChangeDealStageActor } from '@/services/deal-stage.service'
import { getSampleTeamEmails } from '@/services/sample-request.service'
import { resolveApprovalManager } from '@/services/approver.validation'
import {
  SampleRequestApprovalTemplate,
  SampleRequestTeamTemplate,
  SampleRequestRejectedTemplate,
} from '@/lib/email/templates'
import type { SampleRequestDetails } from '@/lib/email/templates/sample-request-utils'

export const APPROVAL_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000

export interface SendApprovalMailInput {
  managerEmail: string
  teamEmails: string[]
  note?: string
}

export interface SendApprovalActor extends ChangeDealStageActor {
  permissions?: string[]
  department?: { id: string } | null
}

export type SendApprovalMailResult =
  | { success: true; warning?: string }
  | { success: false; error: string }

export type DecideApprovalResult =
  | { success: true; status: SampleStatus; warning?: string }
  | { success: false; error: string }

export interface ApprovalRequestRecord {
  id: string
  number: number
  organizationId: string
  customerName: string
  customerLocation: string | null
  customerAddress?: string | null
  contactName: string | null
  requestedDate: Date
  validityDate: Date
  expectedDeliveryDate: Date | null
  instructions: string | null
  deliveryAddress: string | null
  projectQuantity: unknown
  projectPrice: unknown
  managerEmail: string | null
  teamEmails: string[]
  approvalSentAt: Date | null
  approvalTokenExpiresAt: Date | null
  approvalDecisionAt: Date | null
  approvedAt: Date | null
  approvedByName: string | null
  approvalContentUpdatedAt: Date | null
  updatedAt: Date
  requestedById: string
  status: SampleStatus
  items: Array<{
    id: string
    productName: string
    quantity: unknown
    uom: string
    batchCount: number
    price: unknown
    amount: unknown
  }>
  deal: { owner: { id: string; name: string | null; email: string }; projectId: number | null } | null
  requestedBy: { id: string; name: string | null; email: string }
}

export type ApprovalPageData = ApprovalRequestRecord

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

function parseEmailList(value: string): string[] {
  const emails = value.split(',').map((entry) => entry.trim()).filter(Boolean)
  if (emails.length === 0) throw new Error('At least one email is required.')
  const invalid = emails.filter((email) => !EMAIL_PATTERN.test(email))
  if (invalid.length > 0) throw new Error(`Invalid email address: ${invalid[0]}`)
  return Array.from(new Set(emails))
}

function validateManagerEmail(email: string): string {
  const trimmed = email.trim()
  if (!EMAIL_PATTERN.test(trimmed)) throw new Error('Enter a valid manager email address.')
  return trimmed
}

export function getApprovalTotal(request: Pick<ApprovalRequestRecord, 'projectPrice' | 'items'>): number {
  const projectPrice = request.projectPrice != null ? Number(request.projectPrice) : 0
  if (projectPrice > 0) return projectPrice
  return request.items.reduce((sum, item) => sum + Number(item.amount ?? 0), 0)
}

function toDetails(request: ApprovalRequestRecord, note?: string | null): SampleRequestDetails {
  const total = getApprovalTotal(request)

  return {
    requestId: getSampleRequestDisplayId(request.number),
    customerName: request.customerName,
    customerLocation: request.customerLocation,
    customerAddress: formatAddress((request as any).company ?? (request as any).deal?.company ?? null),
    contactName: request.contactName,
    salesPersonName: request.deal?.owner?.name ?? request.requestedBy?.name ?? '-',
    requestedDate: request.requestedDate,
    validityDate: request.validityDate,
    expectedDeliveryDate: request.expectedDeliveryDate,
    items: request.items.map((item) => ({
      productName: item.productName,
      quantity: Number(item.quantity),
      uom: item.uom,
      batchCount: item.batchCount,
      price: item.price != null ? Number(item.price) : null,
      amount: item.amount != null ? Number(item.amount) : null,
    })),
    instructions: request.instructions,
    deliveryAddress: request.deliveryAddress,
    projectQuantity: request.projectQuantity != null ? Number(request.projectQuantity) : null,
    projectPrice: request.projectPrice != null ? Number(request.projectPrice) : null,
    total,
    note,
  }
}

async function loadRequest(requestId: string, actor?: ChangeDealStageActor): Promise<ApprovalRequestRecord | null> {
  const request = await prisma.sampleRequest.findFirst({
    where: {
      id: requestId,
      ...(actor ? { organizationId: actor.organizationId, ...ownerScopeWhere<Record<string, unknown>>(actor as any) } : {}),
    },
      include: {
        items: { orderBy: { createdAt: 'asc' } },
        deal: { include: { owner: { select: { id: true, name: true, email: true } }, company: { select: { address: true, city: true, state: true, country: true, pinCode: true } } } },
        requestedBy: { select: { id: true, name: true, email: true } },
        company: { select: { address: true, city: true, state: true, country: true, pinCode: true } },
      },
  })
  return request as unknown as ApprovalRequestRecord | null
}

export async function sendForApproval(
  requestId: string,
  input: SendApprovalMailInput,
  actor: SendApprovalActor
): Promise<SendApprovalMailResult> {
  try {
    const managerEmail = validateManagerEmail(input.managerEmail)
    const teamEmails = parseEmailList(input.teamEmails.join(','))

    const request = await loadRequest(requestId, actor)
    if (!request) return { success: false, error: 'Sample request not found or not accessible.' }
    if (request.status !== 'PENDING_APPROVAL' && request.status !== 'REQUESTED') {
      return { success: false, error: 'Only pending sample requests can be sent for approval.' }
    }
    if (request.approvalDecisionAt) {
      return { success: false, error: 'This request has already been decided.' }
    }

    await resolveApprovalManager({
      managerEmail,
      organizationId: request.organizationId,
      blockedEmails: [actor.email, request.requestedBy.email].filter((e): e is string => Boolean(e)),
    })

    const token = newToken()
    const tokenHash = hashToken(token)
    const expiresAt = new Date(Date.now() + APPROVAL_TOKEN_TTL_MS)
    const sentAt = new Date()
    const details = toDetails(request as any, input.note ?? null)
    const template = SampleRequestApprovalTemplate({
      ...details,
      managerEmail,
      approveUrl: confirmationUrl(token, 'approve'),
      rejectUrl: confirmationUrl(token, 'reject'),
    })

    const isRevised = Boolean(request.approvalContentUpdatedAt)
    const subjectPrefix = isRevised ? 'Revised: ' : ''
    const result = await sendEmail({
      to: managerEmail,
      subject: `${subjectPrefix}Approval needed: Sample Request ${details.requestId} - ${details.customerName}`,
      html: template.html,
      text: template.text,
      replyTo: request.requestedBy?.email || undefined,
    })

    if (!result.delivered) {
      return { success: false, error: 'The approval email could not be sent. Please check the email configuration and try again.' }
    }

    const nextStatus: SampleStatus = request.status === 'REQUESTED' ? 'PENDING_APPROVAL' : request.status
    const wasResent = Boolean(request.approvalSentAt)

    await prisma.$transaction(async (tx) => {
      await tx.sampleRequest.update({
        where: { id: request.id },
        data: {
          status: nextStatus,
          managerEmail,
          teamEmails,
          approvalTokenHash: tokenHash,
          approvalTokenExpiresAt: expiresAt,
          approvalSentAt: sentAt,
          approvalContentUpdatedAt: sentAt,
          approvalDecisionAt: null,
          updatedAt: sentAt,
        },
      })

      await tx.sampleRequestEvent.create({
        data: {
          sampleRequestId: request.id,
          organizationId: request.organizationId,
          fromStatus: request.status,
          toStatus: nextStatus,
          actorId: actor.id,
          actorName: actor.name ?? 'Unknown',
          note: `${wasResent ? 'Approval mail resent' : 'Approval mail sent'} to ${managerEmail}`,
        },
      })
    })

    return { success: true }
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Invalid email') || err instanceof Error && err.message === 'At least one email is required.') {
      return { success: false, error: err.message }
    }
    return { success: false, error: err instanceof Error ? err.message : 'Failed to send the approval email.' }
  }
}

export async function decideApproval(
  token: string,
  decision: 'approve' | 'reject',
  reason?: string
): Promise<DecideApprovalResult> {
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
    const request = await prisma.sampleRequest.findFirst({
      where: { approvalTokenHash: tokenHash },
      include: {
items: { orderBy: { createdAt: 'asc' } },
        deal: { include: { owner: { select: { id: true, name: true, email: true } } } },
        requestedBy: { select: { id: true, name: true, email: true } },
      },
    })

    if (!request) return { success: false, error: 'This approval link is invalid or has already been used.' }
    if (!request.approvalTokenExpiresAt || request.approvalTokenExpiresAt.getTime() <= Date.now()) {
      return { success: false, error: 'This approval link has expired. Please ask the sender to send a new approval email.' }
    }
    if (request.status === 'CANCELLED') {
      return { success: false, error: 'This sample request was cancelled.' }
    }
    if (request.status !== 'PENDING_APPROVAL') {
      return { success: false, error: 'This request has already been decided.' }
    }
    if (request.approvalDecisionAt) {
      return { success: false, error: 'This request has already been decided.' }
    }
    if (!request.approvalContentUpdatedAt || request.updatedAt > request.approvalContentUpdatedAt) {
      return { success: false, error: 'This request was edited after the approval email was sent. Please ask the sender to resend the approval email.' }
    }
    if (!request.managerEmail) {
      return { success: false, error: 'This approval link is no longer valid.' }
    }
    try {
      await resolveApprovalManager({
        managerEmail: request.managerEmail,
        organizationId: request.organizationId,
        blockedEmails: [request.requestedBy.email],
      })
    } catch {
      return { success: false, error: 'This approval link is no longer valid: the manager is not an active user with a manager role.' }
    }

    const decidedAt = new Date()
    const approverName = `Manager ${request.managerEmail}`
    const baseUrl = getAppUrl()

    const outcome = await prisma.$transaction(async (tx): Promise<{ ok: boolean }> => {
      const updated = await tx.sampleRequest.updateMany({
        where: {
          id: request.id,
          approvalTokenHash: tokenHash,
          status: 'PENDING_APPROVAL',
        },
        data: decision === 'approve'
          ? {
              status: 'APPROVED',
              approvalDecisionAt: decidedAt,
              approvedAt: decidedAt,
              approvedByName: approverName,
              approvalTokenHash: null,
              approvalTokenExpiresAt: null,
              teamNotifiedAt: decidedAt,
            }
          : {
              status: 'REJECTED',
              rejectedReason: reason?.trim() ?? null,
              rejectedByName: approverName,
              rejectedAt: decidedAt,
              approvalDecisionAt: decidedAt,
              approvalTokenHash: null,
              approvalTokenExpiresAt: null,
            },
      })

      if (updated.count !== 1) return { ok: false }

      await tx.sampleRequestEvent.create({
        data: {
          sampleRequestId: request.id,
          organizationId: request.organizationId,
          fromStatus: 'PENDING_APPROVAL',
          toStatus: decision === 'approve' ? 'APPROVED' : 'REJECTED',
          actorId: request.requestedById,
          actorName: approverName,
          note: decision === 'approve'
            ? 'Approved by manager via email'
            : `Rejected by manager via email: ${reason?.trim()}`,
        },
      })

      return { ok: true }
    })

    if (!outcome.ok) {
      return { success: false, error: 'This approval link is no longer valid or has already been used.' }
    }

    const details = toDetails(request as any, null)
    const requestUrl = `${baseUrl}/samples/${request.id}`

    if (decision === 'approve') {
      const teamEmails = request.teamEmails?.length ? request.teamEmails : await getSampleTeamEmails(request.organizationId)
      if (teamEmails.length === 0) {
        return { success: true, status: 'APPROVED', warning: 'Approved, but no team emails were available to notify.' }
      }

      const template = SampleRequestTeamTemplate({
        ...details,
        approverName,
        approvedAt: decidedAt,
        requestUrl,
      })

      const sent = await sendEmail({
        to: teamEmails.join(','),
        subject: `Approved: prepare Sample Request ${details.requestId} - ${details.customerName}`,
        html: template.html,
        text: template.text,
      })

      if (!sent.delivered) {
        return { success: true, status: 'APPROVED', warning: 'Approved, but the team notification email could not be sent.' }
      }
      return { success: true, status: 'APPROVED' }
    }

    const to = request.deal?.owner?.email || request.requestedBy?.email
    const cc = request.deal?.owner?.email && request.requestedBy?.email && request.deal.owner.email !== request.requestedBy.email
      ? request.requestedBy.email
      : undefined

    if (!to) {
      return { success: true, status: 'REJECTED', warning: 'Rejected, but no sales person email was available to notify.' }
    }

    const template = SampleRequestRejectedTemplate({
      ...details,
      rejectedByName: approverName,
      rejectedAt: decidedAt,
      reason: reason?.trim() ?? '',
      requestUrl,
    })

    const sent = await sendEmail({
      to,
      cc,
      subject: `Rejected: Sample Request ${details.requestId} - ${details.customerName}`,
      html: template.html,
      text: template.text,
    })

    if (!sent.delivered) {
      return { success: true, status: 'REJECTED', warning: 'Rejected, but the sales person notification email could not be sent.' }
    }
    return { success: true, status: 'REJECTED' }
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to record the decision.' }
  }
}

export async function getApprovalRequestByToken(token: string): Promise<ApprovalPageData | null> {
  const trimmed = token.trim()
  if (!trimmed) return null
  const request = await prisma.sampleRequest.findFirst({
    where: { approvalTokenHash: hashToken(trimmed) },
    include: {
      items: { orderBy: { createdAt: 'asc' } },
      deal: { include: { owner: { select: { id: true, name: true, email: true } }, company: { select: { address: true, city: true, state: true, country: true, pinCode: true } } } },
      requestedBy: { select: { id: true, name: true, email: true } },
      company: { select: { address: true, city: true, state: true, country: true, pinCode: true } },
    },
  })
  if (!request) return null
  const customerAddress = formatAddress((request as any).company ?? (request as any).deal?.company ?? null)
  return { ...request, customerAddress } as unknown as ApprovalPageData
}

export function isApprovalStale(request: {
  approvalSentAt: Date | null
  approvalDecisionAt: Date | null
  approvalContentUpdatedAt: Date | null
  updatedAt: Date
}): boolean {
  return request.approvalSentAt !== null
    && request.approvalDecisionAt === null
    && (request.approvalContentUpdatedAt === null || request.updatedAt > request.approvalContentUpdatedAt)
}
