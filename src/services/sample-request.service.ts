import 'server-only'

import { resolveCc, resolveClientEmail } from '@/lib/sample-mail-recipients'

import { prisma } from '@/lib/db'
import { assertLineItemsHaveActiveProducts } from '@/lib/line-item-products'
import { logAudit } from '@/lib/audit-log'
import type { SampleStatus, SampleRequest, SampleItem, SampleRequestEvent, RoleType } from '@/generated/prisma'
import { ownerScopeWhere, sampleRequestOwnerScopeWhere } from '@/lib/record-scope-helpers'
import { assertCustomerLink } from '@/services/customer-link'
import { getRecordScope } from '@/lib/record-scope'
import { sendEmail } from '@/lib/email'
import { SampleRequestDispatchedTemplate } from '@/lib/email/templates'
import { getSampleRequestDisplayId } from '@/lib/sample-request'
import { canTransition } from '@/lib/sample-request'
import { isSampleApprovalRequired } from '@/lib/sample-request'
import { getDispatchDuration, parseDateOnly, toDateOnlyString, todayInIndia } from '@/lib/sample-request-dates'
import { SampleRequestTakenUpTemplate, SampleRequestDispatchDateChangedTemplate } from '@/lib/email/templates'
import type { SampleRequestDetails } from '@/lib/email/templates/sample-request-utils'
import type { ChangeDealStageActor } from '@/services/deal-stage.service'
import { advanceDealStage } from '@/services/deal-stage.service'
import { createNotification } from '@/services/notification.service'

export interface SampleRequestWithRelations extends SampleRequest {
  items: SampleItem[]
  events: SampleRequestEvent[]
}

export interface CreateSampleRequestInput {
  dealId: string
  companyId?: string
  contactId?: string
  customerName: string
  customerLocation?: string
  contactName?: string
  requestedDate: Date
  validityDate: Date
  expectedDeliveryDate?: Date
  instructions?: string
  deliveryAddress?: string
  deliveryAddressType?: string
  deliveryRecipientName?: string
  deliveryRecipientPhone?: string
  deliveryCountry?: string
  deliveryState?: string
  deliveryCity?: string
  deliveryPinCode?: string
  selfDelivery?: boolean
  projectQuantity?: number
  projectPrice?: number
  items: Array<{
    id?: string
    productId?: string
    productName: string
    quantity: number
    uom: string
    batchCount?: number
    price?: number | null
  }>
}

export interface UpdateSampleRequestInput {
  companyId?: string | null
  contactId?: string | null
  customerName?: string
  customerLocation?: string
  contactName?: string
  requestedDate?: Date
  validityDate?: Date
  expectedDeliveryDate?: Date
  instructions?: string
  deliveryAddress?: string
  deliveryAddressType?: string
  deliveryRecipientName?: string
  deliveryRecipientPhone?: string
  deliveryCountry?: string
  deliveryState?: string
  deliveryCity?: string
  deliveryPinCode?: string
  selfDelivery?: boolean
  projectQuantity?: number
  projectPrice?: number
    items?: Array<{
      id?: string
      productId?: string
      productName: string
      quantity: number
      uom: string
      batchCount?: number
      price?: number | null
    }>
}

export interface TakeUpSampleRequestInput {
  estimatedDispatchDate: Date | string
  remark?: string
}

export interface SampleRequestFilters {
  status?: SampleStatus
  requestedById?: string
  period?: 'all' | 'monthly' | 'yearly'
  year?: number
  month?: number
  product?: string
  search?: string
  groupName?: string
}

export interface SampleRequestPageResult {
  requests: SampleRequestWithRelations[]
  total: number
  page: number
  pageSize: number
  pageCount: number
}

export interface SampleStatusCounts {
  REQUESTED: number
  PENDING_APPROVAL: number
  APPROVED: number
  TEAM_IN_PROCESS: number
  DISPATCHED: number
  REACHED: number
  REJECTED: number
  CANCELLED: number
  total: number
}

export async function getSampleTeamEmails(organizationId: string): Promise<string[]> {
  const users = await prisma.user.findMany({
    where: {
      organizationId,
      roles: { some: { role: { name: 'SAMPLE_TEAM' } } },
      status: 'ACTIVE',
    },
    select: { email: true },
  })
  return users.map((u) => u.email).filter(Boolean) as string[]
}

async function sendSampleRequestNotification(
  organizationId: string,
  request: SampleRequestWithRelations,
  actor: ChangeDealStageActor,
  dealUrl: string
): Promise<void> {
  const teamEmails = await getSampleTeamEmails(organizationId)
  const fallbackEmail = process.env.SAMPLE_TEAM_EMAIL

  const recipients = teamEmails.length > 0 ? teamEmails : (fallbackEmail ? [fallbackEmail] : [])

  if (recipients.length === 0) {
    console.warn('[SAMPLE_REQUEST] No sample team emails found, skipping notification')
    return
  }

  const actorUser = await prisma.user.findUnique({ where: { id: actor.id }, select: { email: true } })
  const replyTo = actorUser?.email ? `${actor.name ?? 'Sample team'} <${actorUser.email}>` : undefined

  const html = `
    <h2>New Sample Request: ${getSampleRequestDisplayId(request.number)}</h2>
    <p><strong>Customer:</strong> ${escapeHtml(request.customerName)}</p>
    <p><strong>Deal:</strong> <a href="${escapeHtml(dealUrl)}">${escapeHtml(request.dealId)}</a></p>
    <p><strong>Requested by:</strong> ${escapeHtml(actor.name ?? 'Unknown')}</p>
    <p><strong>Validity:</strong> ${request.validityDate.toLocaleDateString()}</p>
    <p><strong>Items:</strong></p>
    <ul>
      ${request.items.map((item) => `<li>${escapeHtml(item.productName)} - ${item.quantity} ${item.uom}</li>`).join('')}
    </ul>
  `

  for (const to of recipients) {
    await sendEmail({
      to,
      subject: `New Sample Request: ${getSampleRequestDisplayId(request.number)}`,
      html,
      replyTo,
    })
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}

function calculateAmount(quantity: number, price?: number, batchCount: number = 1): number | null {
  if (price === undefined || price === null) return null
  return Math.round(quantity * batchCount * price * 100) / 100
}

interface SampleRequestWithMailRelations extends SampleRequestWithRelations {
  deal?: { owner?: { id: string; name: string | null; email: string | null } | null } | null
  requestedBy?: { id: string; name: string | null; email: string | null } | null
  contact?: { id: string; name: string | null; email: string | null } | null
}

interface SampleRequestMailResult {
  warning?: string
}

function assertDispatchDateNotPast(date: Date): void {
  if (getDispatchDuration(date, todayInIndia()).days < 0) {
    throw new Error('Estimated dispatch date cannot be in the past')
  }
}

async function loadSampleRequestForMail(
  requestId: string,
  actor: ChangeDealStageActor
): Promise<SampleRequestWithMailRelations | null> {
  return prisma.sampleRequest.findFirst({
    where: {
      id: requestId,
      organizationId: actor.organizationId,
      ...sampleRequestOwnerScopeWhere<Record<string, unknown>>(actor as any),
    },
    include: {
      items: { orderBy: { createdAt: 'asc' } },
      deal: { include: { owner: { select: { id: true, name: true, email: true, phone: true } } } },
      requestedBy: { select: { id: true, name: true, email: true } },
      contact: { select: { id: true, name: true, email: true } },
    },
  }) as Promise<SampleRequestWithMailRelations | null>
}

function getSampleRequestMailRecipients(request: SampleRequestWithMailRelations): { to?: string; cc?: string } {
  const contactEmail = request.contact?.email ?? undefined
  const ownerEmail = request.deal?.owner?.email ?? undefined
  const requesterEmail = request.requestedBy?.email ?? undefined
  // Prefer deal owner, then contact, then requester
  const to = ownerEmail || contactEmail || requesterEmail
  const ccList: string[] = []
  if (contactEmail && contactEmail !== to) ccList.push(contactEmail)
  if (requesterEmail && requesterEmail !== to && requesterEmail !== contactEmail) ccList.push(requesterEmail)
  const cc = ccList.length ? ccList.join(',') : undefined
  return { to, cc }
}

function getDispatchMailRecipients(request: SampleRequestWithMailRelations): { to?: string; cc?: string } {
  const deal = request.deal as (typeof request.deal & { email?: string | null; email2?: string | null; contactPerson?: string | null }) | null
  const to = resolveClientEmail({
    requestContactEmail: request.contact?.email,
    requestContactName: request.contactName,
    dealContactPerson: deal?.contactPerson,
    dealEmail: deal?.email,
    dealEmail2: deal?.email2,
    companyContacts: (request as any).company?.contacts,
  }) ?? undefined
  const cc = resolveCc({ dealOwnerEmail: deal?.owner?.email, requesterEmail: request.requestedBy?.email }, to ?? null)
  return { to: to ?? undefined, cc: cc.length ? cc.join(',') : undefined }
}

function getSampleRequestDetails(request: SampleRequestWithMailRelations): SampleRequestDetails {
  const itemTotal = request.items.reduce((sum, item) => sum + Number(item.amount ?? 0), 0)
  const projectPrice = request.projectPrice != null ? Number(request.projectPrice) : 0
  const total = projectPrice > 0 ? projectPrice : itemTotal

  return {
    requestId: getSampleRequestDisplayId(request.number),
    customerName: request.customerName,
    customerLocation: request.customerLocation,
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
  }
}

function getRequestUrl(request: SampleRequestWithMailRelations): string {
  return `${process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'}/samples/${request.id}`
}

async function notifyDispatchDateChange(
  request: SampleRequestWithMailRelations,
  oldEstimatedDispatchDate: Date | string | null,
  newEstimatedDispatchDate: Date | string,
  remark: string
): Promise<void> {
  const oldLabel = oldEstimatedDispatchDate ? toDateOnlyString(new Date(oldEstimatedDispatchDate)) : 'not set'
  const newLabel = toDateOnlyString(new Date(newEstimatedDispatchDate))
  const message = `Estimated dispatch date for sample request ${getSampleRequestDisplayId(request.number)} changed from ${oldLabel} to ${newLabel}.${remark ? ` Remark: ${remark}.` : ''} View: ${getRequestUrl(request)}`
  const recipients = new Map<string, string>()
  const ownerId = request.deal?.owner?.id
  const requesterId = request.requestedBy?.id
  if (ownerId) recipients.set(ownerId, request.deal?.owner?.name ?? 'Deal owner')
  if (requesterId) recipients.set(requesterId, request.requestedBy?.name ?? 'Requester')

  for (const [userId, name] of recipients) {
    try {
      await createNotification({
        organizationId: request.organizationId,
        userId,
        type: 'SAMPLE_UPDATE',
        title: 'Sample dispatch date changed',
        message,
        data: {
          sampleRequestId: request.id,
          oldEstimatedDispatchDate: oldLabel,
          newEstimatedDispatchDate: newLabel,
          remark,
          requestUrl: getRequestUrl(request),
        },
        sendEmail: false,
      })
    } catch {
      // Notifications are best-effort; the date change must not be rolled back.
    }
  }
}

async function sendTakenUpMail(
  request: SampleRequestWithMailRelations,
  input: { estimatedDispatchDate: Date | string; remark?: string },
  actor: ChangeDealStageActor
): Promise<SampleRequestMailResult> {
  const { to, cc } = getSampleRequestMailRecipients(request)
  if (!to) return { warning: 'No sales person or requester email is available to notify.' }

  const duration = getDispatchDuration(input.estimatedDispatchDate)
  const template = SampleRequestTakenUpTemplate({
    ...getSampleRequestDetails(request),
    takenUpBy: actor.name ?? 'Sample team',
    estimatedDispatchDate: input.estimatedDispatchDate,
    durationLabel: duration.label,
    note: input.remark ?? null,
    requestUrl: getRequestUrl(request),
  })

  const sent = await sendEmail({
    to,
    cc,
    subject: `Sample in process: ${getSampleRequestDisplayId(request.number)} - ${request.customerName}`,
    html: template.html,
    text: template.text,
  })

  if (!sent.delivered) {
    return { warning: 'The sample request was taken up, but the notification email could not be sent. Use Resend to try again.' }
  }
  return {}
}

async function sendDispatchDateChangeMail(
  request: SampleRequestWithMailRelations,
  oldEstimatedDispatchDate: Date | string | null,
  newEstimatedDispatchDate: Date | string,
  remark: string,
  actor: ChangeDealStageActor
): Promise<SampleRequestMailResult> {
  const { to, cc } = getSampleRequestMailRecipients(request)
  if (!to) return { warning: 'No sales person or requester email is available to notify.' }

  const template = SampleRequestDispatchDateChangedTemplate({
    ...getSampleRequestDetails(request),
    changedBy: actor.name ?? 'Sample team',
    oldEstimatedDispatchDate,
    newEstimatedDispatchDate,
    remark,
    requestUrl: getRequestUrl(request),
  })

  const sent = await sendEmail({
    to,
    cc,
    subject: `Sample dispatch date updated: ${getSampleRequestDisplayId(request.number)} - ${request.customerName}`,
    html: template.html,
    text: template.text,
  })

  if (!sent.delivered) {
    return { warning: 'The estimated dispatch date was updated, but the notification email could not be sent. Use Resend to try again.' }
  }
  return {}
}

export async function createSampleRequest(
  input: CreateSampleRequestInput,
  actor: ChangeDealStageActor
): Promise<SampleRequestWithRelations> {
  const { items, ...data } = input

  // Validate deal, company, contact belong to organization and are visible under record scope
  const deal = await prisma.deal.findFirst({
    where: {
      id: data.dealId,
      organizationId: actor.organizationId,
      ...ownerScopeWhere<Record<string, unknown>>(actor as any),
    },
  })
  if (!deal) throw new Error('Deal not found or not accessible')
  if (deal.organizationId !== actor.organizationId) throw new Error('Deal not found or not accessible')
  if (getRecordScope(actor as any) === 'OWN' && deal.ownerId !== actor.id) throw new Error('Deal not found or not accessible')

  await assertCustomerLink(actor, data, deal)

  // Validate dates
  if (data.validityDate < data.requestedDate) {
    throw new Error('Validity date must not be before requested date')
  }

  // Validate quantities
  for (const item of items) {
    if (item.quantity <= 0) {
      throw new Error('Item quantity must be greater than 0')
    }
    if (item.batchCount != null && item.batchCount <= 0) {
      throw new Error('Number of batches must be greater than 0')
    }
  }

  // Validate products: every new line needs an active in-org product
  await assertLineItemsHaveActiveProducts(actor.organizationId, items)

  const initialStatus: SampleStatus = isSampleApprovalRequired() ? 'PENDING_APPROVAL' : 'REQUESTED'

  const result = await prisma.$transaction(async (tx) => {
    const request = await tx.sampleRequest.create({
      data: {
        ...data,
        organizationId: actor.organizationId,
        requestedById: actor.id,
        status: initialStatus,
        items: {
          create: items.map((item) => ({
            productId: item.productId,
      productName: item.productName,
      quantity: item.quantity,
            uom: item.uom,
batchCount: item.batchCount ?? 1,
          price: item.price,
          amount: calculateAmount(item.quantity, item.price ?? undefined, item.batchCount ?? 1),
          })),
        },
      },
      include: { items: true },
    })

    await tx.sampleRequestEvent.create({
      data: {
        sampleRequestId: request.id,
        organizationId: actor.organizationId,
        fromStatus: null,
        toStatus: initialStatus,
        actorId: actor.id,
        actorName: actor.name ?? 'Unknown',
        note: isSampleApprovalRequired() ? 'Sample request created; pending manager approval' : 'Sample request created',
      },
    })

    await tx.activity.create({
      data: {
        type: 'SAMPLE_REQUEST_CREATED',
        description: `${actor.name} created sample request ${getSampleRequestDisplayId(request.number)}`,
        organizationId: actor.organizationId,
        actorId: actor.id,
        dealId: data.dealId,
      },
    })

    return request
  })

  // Send email notification (non-blocking)
  const dealUrl = `/deals/${data.dealId}`
  if (isSampleApprovalRequired()) {
    console.log('[SAMPLE_REQUEST] Approval required; no mail sent automatically')
  } else {
    try {
      await sendSampleRequestNotification(actor.organizationId, { ...result, items: result.items, events: [] }, actor, dealUrl)
      await prisma.sampleRequest.update({
        where: { id: result.id },
        data: { teamNotifiedAt: new Date() },
      })
    } catch (err) {
      console.error('[SAMPLE_REQUEST] Failed to send team notification:', err)
      // Mail failure does not roll back the request
    }
  }

  // Advance deal stage to REQUESTED
  await advanceDealStage({
    dealId: data.dealId,
    toStage: 'REQUESTED',
    actor,
    note: `Sample request ${getSampleRequestDisplayId(result.number)} created`,
  })

  // Fetch with items for return
  const full = await prisma.sampleRequest.findUnique({
    where: { id: result.id },
    include: { items: true, events: true },
  })

  return full!
}

/**
 * `undefined` leaves a column alone, '' and null are both empty, dates are day-only and decimals arrive as objects.
 * The form submits an empty number box as 0, so 0 and an empty column are the same value.
 */
function isFieldChanged(stored: unknown, incoming: unknown): boolean {
  if (incoming === undefined) return false
  const norm = (v: unknown) =>
    v === null || v === undefined || v === '' ? null : v instanceof Date ? v.toISOString().slice(0, 10) : v
  const next = norm(incoming)
  const prev = norm(stored)
  if (typeof next === 'number') return Number(prev ?? 0) !== next
  return prev !== next
}

/** Line items as a comparable value. Rows have no saved order, so the order is ignored. */
function itemsKey(items: Array<{ productId?: string | null; productName: string; quantity: unknown; uom?: string | null; batchCount?: number | null; price?: unknown }>): string {
  return JSON.stringify(
    items
      .map((i) => JSON.stringify([i.productId || null, i.productName, Number(i.quantity), i.uom ?? null, i.batchCount ?? 1, Number(i.price ?? 0)]))
      .sort(),
  )
}

export async function updateSampleRequest(
  requestId: string,
  input: UpdateSampleRequestInput,
  actor: ChangeDealStageActor
): Promise<SampleRequestWithRelations> {
  const existing = await prisma.sampleRequest.findFirst({
    where: {
      id: requestId,
      organizationId: actor.organizationId,
      ...sampleRequestOwnerScopeWhere<Record<string, unknown>>(actor as any),
    },
    include: { items: true },
  })
  if (!existing) throw new Error('Sample request not found or not accessible')
  if (existing.organizationId !== actor.organizationId) throw new Error('Sample request not found or not accessible')
  if (getRecordScope(actor as any) === 'OWN' && existing.requestedById !== actor.id) throw new Error('Sample request not found or not accessible')

  // Only allow editing before the sample team takes over the request
  if (existing.status !== 'APPROVED' && existing.status !== 'REQUESTED' && existing.status !== 'PENDING_APPROVAL') {
    throw new Error('Sample request can only be edited in REQUESTED or PENDING_APPROVAL status')
  }

  const { items, ...data } = input

  // Only a real change sends the request back for approval.
  const fieldChanged = Object.entries(data).some(([key, value]) => isFieldChanged((existing as any)[key], value))
  const itemsChanged = items !== undefined && itemsKey(items) !== itemsKey(existing.items)
  const changed = fieldChanged || itemsChanged

  // Validate dates
  const requestedDate = data.requestedDate ?? existing.requestedDate
  const validityDate = data.validityDate ?? existing.validityDate
  if (validityDate < requestedDate) {
    throw new Error('Validity date must not be before requested date')
  }

  // Validate quantities
  if (items) {
    for (const item of items) {
      if (item.quantity <= 0) {
        throw new Error('Item quantity must be greater than 0')
      }
      if (item.batchCount != null && item.batchCount <= 0) {
        throw new Error('Number of batches must be greater than 0')
      }
    }
    await assertLineItemsHaveActiveProducts(
      actor.organizationId,
      items,
      existing.items.map((item) => ({
        id: item.id,
        productId: item.productId,
        productName: item.productName,
      }))
    )
  }

  // Check the customer link only when it changes, so old requests stay editable.
  const companyId = data.companyId === undefined ? existing.companyId : data.companyId
  const contactId = data.contactId === undefined ? existing.contactId : data.contactId
  if (companyId !== existing.companyId || contactId !== existing.contactId) {
    await assertCustomerLink(actor, { companyId, contactId }, existing)
  }

  // Nothing to write: leaving the row alone also keeps a sent approval link from looking out of date.
  if (!changed) {
    const unchanged = await prisma.sampleRequest.findUnique({
      where: { id: requestId },
      include: { items: true, events: true },
    })
    return unchanged!
  }

  await prisma.$transaction(async (tx) => {
    // Update the request and reset its approval
    const updateData: any = { ...data }
    updateData.status = 'PENDING_APPROVAL'
    updateData.approvedAt = null
    updateData.approvedByName = null
    updateData.approvalSentAt = null
    updateData.approvalDecisionAt = null
    updateData.teamNotifiedAt = null
    updateData.approvalTokenHash = null
    updateData.approvalTokenExpiresAt = null
    const request = await tx.sampleRequest.update({
      where: { id: requestId },
      data: updateData,
      include: { items: true },
    })

    // Replace items if provided
    if (items) {
      await tx.sampleItem.deleteMany({ where: { sampleRequestId: requestId } })
      await tx.sampleItem.createMany({
        data: items.map((item) => ({
          sampleRequestId: requestId,
          productId: item.productId,
          productName: item.productName,
          quantity: item.quantity,
          uom: item.uom,
          batchCount: item.batchCount ?? 1,
          price: item.price,
          amount: calculateAmount(item.quantity, item.price ?? undefined, item.batchCount ?? 1),
        })),
      })
    }

    await tx.sampleRequestEvent.create({
      data: {
        sampleRequestId: requestId,
        organizationId: actor.organizationId,
        fromStatus: existing.status,
        toStatus: 'PENDING_APPROVAL',
        actorId: actor.id,
        actorName: actor.name ?? 'Unknown',
        note: 'Sample request updated; re-approval required',
      },
    })

    await tx.activity.create({
      data: {
        type: 'SAMPLE_REQUEST_UPDATED',
        description: `${actor.name} updated sample request ${getSampleRequestDisplayId(existing.number)}`,
        organizationId: actor.organizationId,
        actorId: actor.id,
        dealId: existing.dealId,
      },
    })

  })

  const full = await prisma.sampleRequest.findUnique({
    where: { id: requestId },
    include: { items: true, events: true },
  })

  return full!
}

export async function takeUpSampleAction(
  requestId: string,
  input: TakeUpSampleRequestInput,
  actor: ChangeDealStageActor
): Promise<SampleRequestWithRelations & { mailWarning?: string }> {
  const existing = await loadSampleRequestForMail(requestId, actor)
  if (!existing) throw new Error('Sample request not found or not accessible')

  const dispatchDate = parseDateOnly(toDateOnlyString(input.estimatedDispatchDate))
  if (!dispatchDate) throw new Error('Invalid estimated dispatch date')
  assertDispatchDateNotPast(dispatchDate)

  const validation = canTransition(existing.status, 'TEAM_IN_PROCESS', actor.roles as RoleType[])
  if (!validation.ok) throw new Error(validation.error)

  await prisma.$transaction(async (tx) => {
    const request = await tx.sampleRequest.update({
      where: { id: requestId },
      data: {
        status: 'TEAM_IN_PROCESS',
        estimatedDispatchDate: dispatchDate,
      },
      include: { items: true },
    })

    await tx.sampleRequestEvent.create({
      data: {
        sampleRequestId: requestId,
        organizationId: actor.organizationId,
        fromStatus: existing.status,
        toStatus: 'TEAM_IN_PROCESS',
        actorId: actor.id,
        actorName: actor.name ?? 'Unknown',
        note: `Sample request taken up by sample team; estimated dispatch ${toDateOnlyString(dispatchDate)}`,
      },
    })

    await tx.activity.create({
      data: {
        type: 'SAMPLE_REQUEST_TAKEN_UP',
        description: `${actor.name} took up sample request ${getSampleRequestDisplayId(existing.number)} (estimated dispatch ${toDateOnlyString(dispatchDate)})`,
        organizationId: actor.organizationId,
        actorId: actor.id,
        dealId: existing.dealId,
      },
    })

    return request
  })

  let mail: SampleRequestMailResult = {}
  try {
    mail = await sendTakenUpMail(existing, input, actor)
  } catch {
    mail = { warning: 'The sample request was taken up, but the notification email could not be sent. Use Resend to try again.' }
  }

  const full = await prisma.sampleRequest.findUnique({
    where: { id: requestId },
    include: { items: true, events: true },
  })

  return { ...full!, mailWarning: mail.warning }
}

export async function changeSampleDispatchDateAction(
  requestId: string,
  input: { estimatedDispatchDate: Date | string; remark: string },
  actor: ChangeDealStageActor
): Promise<SampleRequestWithRelations & { mailWarning?: string }> {
  const existing = await loadSampleRequestForMail(requestId, actor)
  if (!existing) throw new Error('Sample request not found or not accessible')

  if (existing.status !== 'TEAM_IN_PROCESS') {
    throw new Error('Estimated dispatch date can only be changed while the sample is in process')
  }

  const allowedRoles: RoleType[] = ['SAMPLE_TEAM', 'ADMIN', 'SUPER_ADMIN']
  if (!allowedRoles.some((role) => actor.roles.includes(role))) {
    throw new Error('Insufficient permissions to change the estimated dispatch date')
  }

  const newDate = parseDateOnly(toDateOnlyString(input.estimatedDispatchDate))
  if (!newDate) throw new Error('Invalid estimated dispatch date')
  assertDispatchDateNotPast(newDate)

  const oldDate = existing.estimatedDispatchDate
  const remark = input.remark.trim()
  if (!remark) throw new Error('Remark is required')

  await prisma.$transaction(async (tx) => {
    const request = await tx.sampleRequest.update({
      where: { id: requestId, estimatedDispatchDate: oldDate },
      data: { estimatedDispatchDate: newDate },
      include: { items: true },
    })

    await tx.sampleRequestEvent.create({
      data: {
        sampleRequestId: requestId,
        organizationId: actor.organizationId,
        fromStatus: 'TEAM_IN_PROCESS',
        toStatus: 'TEAM_IN_PROCESS',
        actorId: actor.id,
        actorName: actor.name ?? 'Unknown',
        note: `Estimated dispatch date changed from ${oldDate ? toDateOnlyString(oldDate) : 'null'} to ${toDateOnlyString(newDate)}: ${remark}`,
      },
    })

    await tx.activity.create({
      data: {
        type: 'SAMPLE_REQUEST_DISPATCH_DATE_CHANGED',
        description: `${actor.name} changed the estimated dispatch date for sample request ${getSampleRequestDisplayId(existing.number)} from ${oldDate ? toDateOnlyString(oldDate) : 'not set'} to ${toDateOnlyString(newDate)}`,
        organizationId: actor.organizationId,
        actorId: actor.id,
        dealId: existing.dealId,
      },
    })

    return request
  }).catch((error) => {
      if (error && typeof error === 'object' && 'code' in error && (error as { code?: string }).code === 'P2025') {
        throw new Error('The estimated dispatch date was changed by someone else. Refresh and try again.')
      }
      throw error
    })

  await notifyDispatchDateChange(existing, oldDate, newDate, remark)

  let mail: SampleRequestMailResult = {}
  try {
    mail = await sendDispatchDateChangeMail(existing, oldDate, newDate, remark, actor)
  } catch {
    mail = { warning: 'The estimated dispatch date was updated, but the notification email could not be sent. Use Resend to try again.' }
  }

  const full = await prisma.sampleRequest.findUnique({
    where: { id: requestId },
    include: { items: true, events: true },
  })

  return { ...full!, mailWarning: mail.warning }
}

export async function resendTakeUpMailAction(
  requestId: string,
  actor: ChangeDealStageActor
): Promise<{ success: boolean; warning?: string; error?: string }> {
  const existing = await loadSampleRequestForMail(requestId, actor)
  if (!existing) return { success: false, error: 'Sample request not found or not accessible' }
  if (existing.status !== 'TEAM_IN_PROCESS') return { success: false, error: 'The sample request is no longer in process' }
  if (!existing.estimatedDispatchDate) return { success: false, error: 'No estimated dispatch date is set for this request' }

  try {
    const mail = await sendTakenUpMail(existing, { estimatedDispatchDate: existing.estimatedDispatchDate }, actor)
    return { success: true, warning: mail.warning }
  } catch {
    return { success: false, error: 'The notification email could not be sent. Please check the email configuration and try again.' }
  }
}

export async function resendDispatchDateChangeMailAction(
  requestId: string,
  actor: ChangeDealStageActor
): Promise<{ success: boolean; warning?: string; error?: string }> {
  const existing = await loadSampleRequestForMail(requestId, actor)
  if (!existing) return { success: false, error: 'Sample request not found or not accessible' }

  const event = await prisma.sampleRequestEvent.findFirst({
    where: {
      sampleRequestId: requestId,
      organizationId: actor.organizationId,
      note: { startsWith: 'Estimated dispatch date changed from' },
    },
    orderBy: { createdAt: 'desc' },
  })
  if (!event) return { success: false, error: 'No dispatch date change was found to resend' }

  const match = event.note?.match(/^Estimated dispatch date changed from (null|\d{4}-\d{2}-\d{2}) to (\d{4}-\d{2}-\d{2}): ([\s\S]*)$/)
  if (!match) return { success: false, error: 'The dispatch date change details are no longer available' }

  const oldDate = match[1] === 'null' ? null : new Date(`${match[1]}T00:00:00.000Z`)
  const newDate = new Date(`${match[2]}T00:00:00.000Z`)
  const remark = match[3]

  try {
    const mail = await sendDispatchDateChangeMail(existing, oldDate, newDate, remark, {
      id: actor.id,
      name: event.actorName || actor.name,
      organizationId: actor.organizationId,
      roles: actor.roles,
    })
    return { success: true, warning: mail.warning }
  } catch {
    return { success: false, error: 'The notification email could not be sent. Please check the email configuration and try again.' }
  }
}

export async function dispatchSampleAction(
  requestId: string,
  dispatchData: { docketNo: string; courierName: string; transportMode: string; dispatchedAt: Date; to?: string; cc?: string },
  actor: ChangeDealStageActor
): Promise<SampleRequestWithRelations & { mailWarning?: string }> {
  const existing = await prisma.sampleRequest.findFirst({
    where: {
      id: requestId,
      organizationId: actor.organizationId,
      ...sampleRequestOwnerScopeWhere<Record<string, unknown>>(actor as any),
    },
    include: {
      items: true,
      deal: { include: { owner: { select: { id: true, name: true, email: true, phone: true } } } },
      requestedBy: { select: { id: true, name: true, email: true } },
      contact: { select: { id: true, name: true, email: true } },
    },
  })
  if (!existing) throw new Error('Sample request not found or not accessible')

  // Validate dispatch data before transition
  const selfDelivery = existing.selfDelivery
  const hasDispatchFields = selfDelivery
    ? Boolean(dispatchData.transportMode?.trim())
    : Boolean(dispatchData.docketNo?.trim() && dispatchData.courierName?.trim() && dispatchData.transportMode?.trim())

  const validation = canTransition(existing.status, 'DISPATCHED', actor.roles as RoleType[], {
    hasDispatchFields,
    selfDelivery,
  })
  if (!validation.ok) throw new Error(validation.error)

  const result = await prisma.$transaction(async (tx) => {
    const request = await tx.sampleRequest.update({
      where: { id: requestId },
      data: {
        status: 'DISPATCHED',
        docketNo: dispatchData.docketNo,
        courierName: dispatchData.courierName,
        transportMode: dispatchData.transportMode,
        dispatchedAt: dispatchData.dispatchedAt,
        dispatchedById: actor.id,
      },
      include: { items: true },
    })

    await tx.sampleRequestEvent.create({
      data: {
        sampleRequestId: requestId,
        organizationId: actor.organizationId,
        fromStatus: existing.status,
        toStatus: 'DISPATCHED',
        actorId: actor.id,
        actorName: actor.name ?? 'Unknown',
        note: `Dispatched via ${dispatchData.courierName} (${dispatchData.transportMode}) - Docket: ${dispatchData.docketNo}`,
      },
    })

    await tx.activity.create({
      data: {
        type: 'SAMPLE_REQUEST_DISPATCHED',
        description: `${actor.name} dispatched sample request ${getSampleRequestDisplayId(existing.number)}`,
        organizationId: actor.organizationId,
        actorId: actor.id,
        dealId: existing.dealId,
      },
    })

    return request
  })

  // Notify the client contact; CC the sales person and requester (when different).
  let mailWarning: string | undefined
  const recipients = getDispatchMailRecipients(existing as any)
  const to = dispatchData.to ?? recipients.to
  const cc = dispatchData.cc ?? recipients.cc

  if (to) {
    const template = SampleRequestDispatchedTemplate({
      requestId: getSampleRequestDisplayId(existing.number),
      customerName: existing.customerName,
      customerLocation: existing.customerLocation,
      contactName: existing.contactName,
      salesPersonName: existing.deal?.owner?.name ?? existing.requestedBy?.name ?? '-',
      salesPersonPhone: existing.deal?.owner?.phone ?? null,
      salesPersonEmail: existing.deal?.owner?.email ?? null,
      requestedDate: existing.requestedDate,
      validityDate: existing.validityDate,
      expectedDeliveryDate: existing.expectedDeliveryDate,
      items: existing.items.map((item) => ({
        productName: item.productName,
        quantity: Number(item.quantity),
        uom: item.uom,
        batchCount: item.batchCount,
        price: item.price != null ? Number(item.price) : null,
        amount: item.amount != null ? Number(item.amount) : null,
      })),
      instructions: existing.instructions,
      deliveryAddress: existing.deliveryAddress,
      projectQuantity: existing.projectQuantity != null ? Number(existing.projectQuantity) : null,
      projectPrice: existing.projectPrice != null ? Number(existing.projectPrice) : null,
      courierName: dispatchData.courierName,
      docketNo: dispatchData.docketNo,
      transportMode: dispatchData.transportMode,
      dispatchedAt: dispatchData.dispatchedAt,
    })

    const sent = await sendEmail({
      to,
      cc,
      subject: `Your sample has been dispatched - ${getSampleRequestDisplayId(existing.number)} | Kawman ExAct`,
      html: template.html,
      text: template.text,
    })

    if (!sent.delivered) {
      console.warn('[SAMPLE_REQUEST] Dispatch notification could not be sent; the dispatch was still recorded')
      mailWarning = 'The dispatch was recorded, but the notification email could not be sent. Use Resend to try again.'
    }
  } else {
      mailWarning = 'No client contact email is available to notify. The dispatch was recorded without sending mail.'
  }

  // In-app notification
  if (existing.requestedBy?.email) {
    await createNotification({
      organizationId: actor.organizationId,
      userId: existing.requestedById,
      type: 'DEAL_UPDATED',
      title: 'Sample Request Dispatched',
      message: `Your sample request ${getSampleRequestDisplayId(existing.number)} has been dispatched`,
      data: { sampleRequestId: existing.id, docketNo: dispatchData.docketNo },
      sendEmail: false,
    })
  }

  const full = await prisma.sampleRequest.findUnique({
    where: { id: requestId },
    include: { items: true, events: true },
  })

  return { ...full!, mailWarning }
}

export async function resendDispatchSampleMail(
  requestId: string,
  actor: ChangeDealStageActor
): Promise<{ success: boolean; warning?: string; error?: string }> {
  const existing = await prisma.sampleRequest.findFirst({
    where: { id: requestId, organizationId: actor.organizationId, ...sampleRequestOwnerScopeWhere<Record<string, unknown>>(actor as any) },
    include: {
      items: true,
      deal: { include: { owner: { select: { id: true, name: true, email: true, phone: true } } } },
      requestedBy: { select: { id: true, name: true, email: true } },
      contact: { select: { id: true, name: true, email: true } },
    },
  })
  if (!existing) return { success: false, error: 'Sample request not found or not accessible' }
  if (existing.status !== 'DISPATCHED') return { success: false, error: 'This request has not been dispatched.' }

  const recipients = getDispatchMailRecipients(existing as any)
  const to = recipients.to
  const cc = recipients.cc

  if (!to) return { success: false, warning: 'No client contact email is available to notify.' }

  const template = SampleRequestDispatchedTemplate({
    requestId: getSampleRequestDisplayId(existing.number),
    customerName: existing.customerName,
    contactName: existing.contactName,
    salesPersonName: existing.deal?.owner?.name ?? existing.requestedBy?.name ?? '-',
    salesPersonPhone: existing.deal?.owner?.phone ?? null,
    salesPersonEmail: existing.deal?.owner?.email ?? null,
    requestedDate: existing.requestedDate,
    validityDate: existing.validityDate,
    expectedDeliveryDate: existing.expectedDeliveryDate,
    items: existing.items.map((item) => ({
      productName: item.productName,
      quantity: Number(item.quantity),
      uom: item.uom,
      batchCount: item.batchCount,
      price: item.price != null ? Number(item.price) : null,
      amount: item.amount != null ? Number(item.amount) : null,
    })),
    instructions: existing.instructions,
    deliveryAddress: existing.deliveryAddress,
    projectQuantity: existing.projectQuantity != null ? Number(existing.projectQuantity) : null,
    projectPrice: existing.projectPrice != null ? Number(existing.projectPrice) : null,
    courierName: existing.courierName ?? '-',
    docketNo: existing.docketNo ?? '-',
    transportMode: existing.transportMode ?? '-',
    dispatchedAt: existing.dispatchedAt ?? new Date(),
  })

  const sent = await sendEmail({
    to,
    cc,
    subject: `Your sample has been dispatched - ${getSampleRequestDisplayId(existing.number)} | Kawman ExAct`,
    html: template.html,
    text: template.text,
  })

  if (!sent.delivered) {
    return { success: false, warning: 'The notification email could not be sent. Please check the email configuration and try again.' }
  }
  return { success: true }
}

export async function markSampleReachedAction(
  requestId: string,
  actor: ChangeDealStageActor
): Promise<SampleRequestWithRelations> {
  const existing = await prisma.sampleRequest.findFirst({
    where: {
      id: requestId,
      organizationId: actor.organizationId,
      ...sampleRequestOwnerScopeWhere<Record<string, unknown>>(actor as any),
    },
  })
  if (!existing) throw new Error('Sample request not found or not accessible')

  const validation = canTransition(existing.status, 'REACHED', actor.roles as RoleType[])
  if (!validation.ok) throw new Error(validation.error)

  const result = await prisma.$transaction(async (tx) => {
    const request = await tx.sampleRequest.update({
      where: { id: requestId },
      data: {
        status: 'REACHED',
        reachedAt: new Date(),
      },
      include: { items: true },
    })

    await tx.sampleRequestEvent.create({
      data: {
        sampleRequestId: requestId,
        organizationId: actor.organizationId,
        fromStatus: existing.status,
        toStatus: 'REACHED',
        actorId: actor.id,
        actorName: actor.name ?? 'Unknown',
        note: 'Sample marked as reached',
      },
    })

    await tx.activity.create({
      data: {
        type: 'SAMPLE_REQUEST_REACHED',
        description: `${actor.name} marked sample request ${getSampleRequestDisplayId(existing.number)} as reached`,
        organizationId: actor.organizationId,
        actorId: actor.id,
        dealId: existing.dealId,
      },
    })

    return request
  })

  // Advance deal stage to IN_PROCESS with REACHED sub-status
  await advanceDealStage({
    dealId: existing.dealId,
    toStage: 'IN_PROCESS',
    subStatus: 'REACHED',
    actor,
    note: `Sample request ${getSampleRequestDisplayId(result.number)} marked reached`,
  })

  const full = await prisma.sampleRequest.findUnique({
    where: { id: requestId },
    include: { items: true, events: true },
  })

  return full!
}

export async function rejectSampleAction(
  requestId: string,
  reason: string,
  actor: ChangeDealStageActor
): Promise<SampleRequestWithRelations> {
  const existing = await prisma.sampleRequest.findFirst({
    where: {
      id: requestId,
      organizationId: actor.organizationId,
      ...sampleRequestOwnerScopeWhere<Record<string, unknown>>(actor as any),
    },
    include: { items: true },
  })
  if (!existing) throw new Error('Sample request not found or not accessible')

  const validation = canTransition(existing.status, 'REJECTED', actor.roles as RoleType[], { hasReason: Boolean(reason?.trim()) })
  if (!validation.ok) throw new Error(validation.error)

  const result = await prisma.$transaction(async (tx) => {
    const request = await tx.sampleRequest.update({
      where: { id: requestId },
      data: {
        status: 'REJECTED',
        rejectedReason: reason,
      },
      include: { items: true },
    })

    await tx.sampleRequestEvent.create({
      data: {
        sampleRequestId: requestId,
        organizationId: actor.organizationId,
        fromStatus: existing.status,
        toStatus: 'REJECTED',
        actorId: actor.id,
        actorName: actor.name ?? 'Unknown',
        note: `Rejected: ${reason}`,
      },
    })

    await tx.activity.create({
      data: {
        type: 'SAMPLE_REQUEST_REJECTED',
        description: `${actor.name} rejected sample request ${getSampleRequestDisplayId(existing.number)}`,
        organizationId: actor.organizationId,
        actorId: actor.id,
        dealId: existing.dealId,
      },
    })

    return request
  })

  const full = await prisma.sampleRequest.findUnique({
    where: { id: requestId },
    include: { items: true, events: true },
  })

  return full!
}

export async function cancelSampleAction(
  requestId: string,
  reason: string,
  actor: ChangeDealStageActor
): Promise<SampleRequestWithRelations> {
  const existing = await prisma.sampleRequest.findFirst({
    where: {
      id: requestId,
      organizationId: actor.organizationId,
      ...sampleRequestOwnerScopeWhere<Record<string, unknown>>(actor as any),
    },
    include: { items: true },
  })
  if (!existing) throw new Error('Sample request not found or not accessible')

  const validation = canTransition(existing.status, 'CANCELLED', actor.roles as RoleType[], { hasReason: Boolean(reason?.trim()) })
  if (!validation.ok) throw new Error(validation.error)

  const result = await prisma.$transaction(async (tx) => {
    const request = await tx.sampleRequest.update({
      where: { id: requestId },
      data: {
        status: 'CANCELLED',
        cancelledReason: reason,
      },
      include: { items: true },
    })

    await tx.sampleRequestEvent.create({
      data: {
        sampleRequestId: requestId,
        organizationId: actor.organizationId,
        fromStatus: existing.status,
        toStatus: 'CANCELLED',
        actorId: actor.id,
        actorName: actor.name ?? 'Unknown',
        note: `Cancelled: ${reason}`,
      },
    })

    await tx.activity.create({
      data: {
        type: 'SAMPLE_REQUEST_CANCELLED',
        description: `${actor.name} cancelled sample request ${getSampleRequestDisplayId(existing.number)}`,
        organizationId: actor.organizationId,
        actorId: actor.id,
        dealId: existing.dealId,
      },
    })

    return request
  })

  const full = await prisma.sampleRequest.findUnique({
    where: { id: requestId },
    include: { items: true, events: true },
  })

  return full!
}

export async function getSampleRequestsPage(
  filters: SampleRequestFilters = {},
  page = 1,
  pageSize = 25,
  actor: ChangeDealStageActor
): Promise<SampleRequestPageResult> {
  const pageNum = Math.max(1, page)
  const size = Math.min(100, Math.max(1, pageSize))

  const where: Record<string, unknown> = {
    organizationId: actor.organizationId,
    ...sampleRequestOwnerScopeWhere<Record<string, unknown>>(actor as any),
  }

  if (filters.status) where.status = filters.status
  if (filters.requestedById) where.requestedById = filters.requestedById

  if (filters.period && filters.period !== 'all') {
    const now = new Date()
    let startDate: Date
    if (filters.period === 'monthly') {
      const year = filters.year ?? now.getFullYear()
      const month = filters.month ?? now.getMonth()
      startDate = new Date(year, month, 1)
    } else {
      const year = filters.year ?? now.getFullYear()
      startDate = new Date(year, 0, 1)
    }
    where.createdAt = { gte: startDate }
  }

  if (filters.product) {
    where.items = { some: { productName: { contains: filters.product, mode: 'insensitive' } } }
  }

  if (filters.groupName) {
    where.items = { some: { supplierGroup: { contains: filters.groupName, mode: 'insensitive' } } }
  }

  if (filters.search) {
    const search = filters.search.trim()
    where.OR = [
      { customerName: { contains: search, mode: 'insensitive' } },
      { contactName: { contains: search, mode: 'insensitive' } },
      { instructions: { contains: search, mode: 'insensitive' } },
    ]
  }

  const [requests, total] = await Promise.all([
    prisma.sampleRequest.findMany({
      where,
      include: {
        items: true,
        events: true,
        requestedBy: { select: { id: true, name: true, email: true } },
        deal: {
          select: {
            id: true, name: true, projectId: true, contactPerson: true, email: true, email2: true,
            contact: { select: { email: true } },
            owner: { select: { name: true, email: true } },
          },
        },
        company: {
          select: {
            id: true, name: true, address: true, city: true, state: true, country: true, pinCode: true,
            contacts: { select: { name: true, email: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      skip: (pageNum - 1) * size,
      take: size,
    }),
    prisma.sampleRequest.count({ where }),
  ])

  return {
    requests: requests as SampleRequestWithRelations[],
    total,
    page: pageNum,
    pageSize: size,
    pageCount: Math.ceil(total / size),
  }
}

export async function getSampleStatusCounts(
  filters: SampleRequestFilters = {},
  actor: ChangeDealStageActor
): Promise<SampleStatusCounts> {
  const where: Record<string, unknown> = {
    organizationId: actor.organizationId,
    ...sampleRequestOwnerScopeWhere<Record<string, unknown>>(actor as any),
  }

  if (filters.period && filters.period !== 'all') {
    const now = new Date()
    let startDate: Date
    if (filters.period === 'monthly') {
      const year = filters.year ?? now.getFullYear()
      const month = filters.month ?? now.getMonth()
      startDate = new Date(year, month, 1)
    } else {
      const year = filters.year ?? now.getFullYear()
      startDate = new Date(year, 0, 1)
    }
    where.createdAt = { gte: startDate }
  }

  if (filters.product) {
    where.items = { some: { productName: { contains: filters.product, mode: 'insensitive' } } }
  }

  if (filters.groupName) {
    where.items = { some: { supplierGroup: { contains: filters.groupName, mode: 'insensitive' } } }
  }

  const grouped = await prisma.sampleRequest.groupBy({
    by: ['status'],
    where,
    _count: { _all: true },
  })

  const counts: SampleStatusCounts = {
    REQUESTED: 0,
    PENDING_APPROVAL: 0,
    APPROVED: 0,
    TEAM_IN_PROCESS: 0,
    DISPATCHED: 0,
    REACHED: 0,
    REJECTED: 0,
    CANCELLED: 0,
    total: 0,
  }

  for (const g of grouped) {
    counts[g.status as keyof SampleStatusCounts] = g._count._all
    counts.total += g._count._all
  }

  return counts
}

export async function getSampleRequestsForDeal(dealId: string, actor: ChangeDealStageActor): Promise<SampleRequestWithRelations[]> {
  return prisma.sampleRequest.findMany({
    where: {
      dealId,
      organizationId: actor.organizationId,
      ...sampleRequestOwnerScopeWhere<Record<string, unknown>>(actor as any),
      status: { notIn: ['CANCELLED', 'REJECTED'] },
    },
    include: {
      items: true,
      events: true,
      deal: {
        select: {
          id: true, name: true, projectId: true, contactPerson: true, email: true, email2: true,
          contact: { select: { email: true } },
          owner: { select: { name: true, email: true } },
        },
      },
      contact: { select: { name: true, email: true } },
      company: { select: { contacts: { select: { name: true, email: true } } } },
    },
    orderBy: { createdAt: 'desc' },
  }) as Promise<SampleRequestWithRelations[]>
}
