import 'server-only'

import { prisma } from '@/lib/db'
import { logAudit } from '@/lib/audit-log'
import { isUniqueConstraintError } from '@/lib/db-errors'
import type { Quotation, QuotationItem, QuotationStatus } from '@/generated/prisma'
import { ownerScopeWhere, contactOwnerScopeWhere } from '@/lib/record-scope-helpers'
import { sendEmail } from '@/lib/email'
import { QuotationMailTemplate } from '@/lib/email/templates/quotation-mail'
import { createNotification } from '@/services/notification.service'
import { advanceDealStage } from '@/services/deal-stage.service'
import type { ChangeDealStageActor } from '@/services/deal-stage.service'
import { recalculateForDb, determineInterState } from '@/lib/quote-calc'
import { assertLineItemsHaveActiveProducts } from '@/lib/line-item-products'
import { generateQuotePDF } from '@/lib/quote-pdf'
import { formatAddress } from '@/lib/address'
import { getStateCode } from '@/lib/state-codes'
import { getStateNameFromGstin } from '@/lib/gstin-state'

export interface QuotationWithRelations extends Quotation {
  items: QuotationItem[]
}

export async function getBillingBranches(organizationId: string) {
  return prisma.billingBranch.findMany({
    where: { organizationId, isActive: true },
    orderBy: { name: 'asc' },
    select: { id: true, name: true, state: true },
  })
}

export async function getTermsTemplates(organizationId: string) {
  return prisma.termsTemplate.findMany({
    where: { organizationId, isActive: true },
    orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
    select: { id: true, name: true, lines: true, isDefault: true },
  })
}

export interface CreateQuotationInput {
  dealId: string
  companyId?: string
  contactId?: string
  customerName: string
  customerLocation?: string
  customerGstin?: string
  customerAddress?: string
  customerState?: string
  contactName?: string
  contactEmail?: string
  contactPhone?: string
  salespersonName: string
  quotationDate: Date
  validityDate: Date
  deliveryDate?: Date
  contractType?: string
  freightLabel?: string
  billingBranchId?: string
  termsTemplateId?: string
  items: Array<{
    id?: string
    productId?: string
    productName: string
    hsnCode?: string
    quantity: number
    unit: string
    unitPrice: number
    gstRate: number
  }>
  termsSnapshot?: string
  // Delivery address choice
  deliveryAddressType?: string
  deliveryAddress?: string | null
  deliveryCity?: string | null
  deliveryState?: string | null
  deliveryCountry?: string | null
  deliveryPinCode?: string | null
  deliveryRecipientName?: string | null
  deliveryRecipientPhone?: string | null
}

export interface UpdateQuotationInput {
  companyId?: string | null
  contactId?: string | null
  customerName?: string
  customerLocation?: string
  customerGstin?: string
  customerAddress?: string
  customerState?: string
  contactName?: string
  contactEmail?: string
  contactPhone?: string
  salespersonName?: string
  quotationDate?: Date
  validityDate?: Date
  deliveryDate?: Date
  contractType?: string
  freightLabel?: string
  billingBranchId?: string
  termsTemplateId?: string
  items?: Array<{
    id?: string
    productId?: string
    productName: string
    hsnCode?: string
    quantity: number
    unit: string
    unitPrice: number
    gstRate: number
  }>
  termsSnapshot?: string
  // Delivery address choice
  deliveryAddressType?: string | null
  deliveryAddress?: string | null
  deliveryCity?: string | null
  deliveryState?: string | null
  deliveryCountry?: string | null
  deliveryPinCode?: string | null
  deliveryRecipientName?: string | null
  deliveryRecipientPhone?: string | null
}

export interface QuotationFilters {
  status?: QuotationStatus
  createdById?: string
  period?: 'all' | 'monthly' | 'yearly'
  year?: number
  month?: number
  search?: string
}

export interface QuotationPageResult {
  quotations: QuotationWithRelations[]
  total: number
  page: number
  pageSize: number
  pageCount: number
}

export interface QuotationStatusCounts {
  REQUESTED: number
  APPROVED: number
  REJECTED: number
  EXPIRED: number
  total: number
}

async function getBillingBranch(branchId: string, organizationId: string) {
  return prisma.billingBranch.findFirst({
    where: { id: branchId, organizationId },
  })
}

async function getTermsTemplate(templateId: string, organizationId: string) {
  return prisma.termsTemplate.findFirst({
    where: { id: templateId, organizationId },
  })
}

/**
 * A quote may link only records the user can see, plus the pair already on the
 * deal or quote. The contact must belong to the company.
 */
async function assertCustomerLink(
  actor: ChangeDealStageActor,
  link: { companyId?: string | null; contactId?: string | null },
  current: { companyId?: string | null; contactId?: string | null }
) {
  const { companyId, contactId } = link
  const company = companyId
    ? await prisma.company.findFirst({
        where: {
          id: companyId,
          organizationId: actor.organizationId,
          ...(companyId === current.companyId ? {} : ownerScopeWhere<Record<string, unknown>>(actor as any)),
        },
      })
    : null
  if (companyId && !company) throw new Error('Company not found')

  if (contactId) {
    const contact = await prisma.contact.findFirst({
      where: {
        id: contactId,
        organizationId: actor.organizationId,
        ...(contactId === current.contactId ? {} : contactOwnerScopeWhere<Record<string, unknown>>(actor as any)),
      },
    })
    if (!contact) throw new Error('Contact not found')
    const unchangedPair = contactId === current.contactId && companyId === current.companyId
    if (companyId && contact.companyId !== companyId && !unchangedPair) {
      throw new Error('Contact does not belong to the selected company')
    }
  }
  return company
}

function buildSellerSnapshot(organization: { name: string; logo?: string | null; address?: string | null; phone?: string | null; email?: string | null; gstin?: string | null } | null, branch: { name?: string | null; address?: string | null; state?: string | null; gstin?: string | null; bankAccountName?: string | null; bankName?: string | null; bankBranch?: string | null; bankAccountNo?: string | null; bankIfsc?: string | null } | null): any {
  return {
    name: branch?.name ?? organization?.name ?? null,
    logo: organization?.logo ?? null,
    address: branch?.address ?? organization?.address ?? null,
    state: branch?.state ?? null,
    phone: organization?.phone ?? null,
    email: organization?.email ?? null,
    gstin: branch?.gstin ?? organization?.gstin ?? null,
    bankAccountName: branch?.bankAccountName ?? null,
    bankName: branch?.bankName ?? null,
    bankBranch: branch?.bankBranch ?? null,
    bankAccountNo: branch?.bankAccountNo ?? null,
    bankIfsc: branch?.bankIfsc ?? null,
  }
}

export async function createQuotation(
  input: CreateQuotationInput,
  actor: ChangeDealStageActor
): Promise<QuotationWithRelations> {
  const { items, ...data } = input
  const quotationData = data as Omit<typeof data, 'items'>

  // Validate deal, company, contact belong to organization and are visible under record scope
  const deal = await prisma.deal.findFirst({
    where: {
      id: quotationData.dealId,
      organizationId: actor.organizationId,
      ...ownerScopeWhere<Record<string, unknown>>(actor as any),
    },
    include: { company: true, contact: true },
  })
  if (!deal) throw new Error('Deal not found or not accessible')

  const linkedCompany = await assertCustomerLink(actor, quotationData, deal)
  // The company being quoted decides the GST state; the deal's is the fallback.
  const billingCompany = linkedCompany ?? deal.company

  // Validate products: every new line needs an active in-org product
  await assertLineItemsHaveActiveProducts(actor.organizationId, items)

  // Validate dates
  if (data.validityDate < data.quotationDate) {
    throw new Error('Validity date must not be before quotation date')
  }

  // Validate line items
  for (const item of items) {
    if (item.quantity <= 0) throw new Error('Item quantity must be greater than 0')
    if (item.unitPrice < 0) throw new Error('Unit price cannot be negative')
    if (item.gstRate < 0 || item.gstRate > 28) throw new Error('GST rate must be between 0 and 28')
  }

  // Get billing branch for seller snapshot
  let billingBranch = null
  if (quotationData.billingBranchId) {
    billingBranch = await getBillingBranch(quotationData.billingBranchId, actor.organizationId)
    if (!billingBranch) throw new Error('Billing branch not found')
  }

  // Snapshot organisation details for reproducible documents
  const organization = await prisma.organization.findUnique({
    where: { id: actor.organizationId },
    select: { name: true, logo: true, address: true, phone: true, email: true, gstin: true },
  })

  // Get terms template for terms snapshot
  let termsTemplate = null
  if (quotationData.termsTemplateId) {
    termsTemplate = await getTermsTemplate(quotationData.termsTemplateId, actor.organizationId)
    if (!termsTemplate) throw new Error('Terms template not found')
  }

  // Determine the customer state used for GST: delivery state when a different
  // delivery address is chosen, otherwise the company/customer state.
  const deliveryAddressType = quotationData.deliveryAddressType ?? 'COMPANY'
  // Seller state: selected billing branch -> default/only billing branch -> org GSTIN
  let sellerState = billingBranch?.state ?? null
  if (!sellerState) {
    const defaultBranch = await prisma.billingBranch.findFirst({
      where: { organizationId: actor.organizationId, isActive: true },
      orderBy: { createdAt: 'asc' },
    })
    sellerState = defaultBranch?.state ?? null
    if (!sellerState) {
      const anyBranch = await prisma.billingBranch.findFirst({ where: { organizationId: actor.organizationId } })
      sellerState = anyBranch?.state ?? null
    }
  }
  if (!sellerState && organization?.gstin) {
    sellerState = getStateNameFromGstin(organization.gstin)
  }
  // Customer state: delivery -> company -> company GSTIN
  let resolvedCustomerState =
    deliveryAddressType === 'DIFFERENT' && quotationData.deliveryState
      ? quotationData.deliveryState
      : quotationData.customerState || (billingCompany?.state ?? quotationData.customerLocation)
  if (!resolvedCustomerState && billingCompany?.gstin) {
    resolvedCustomerState = getStateNameFromGstin(billingCompany.gstin) ?? undefined
  }
  const resolvedCustomerCountry =
    deliveryAddressType === 'DIFFERENT'
      ? quotationData.deliveryCountry ?? 'India'
      : billingCompany?.country ?? 'India'
  const sellerCode = getStateCode('India', sellerState)
  const customerCode = getStateCode(resolvedCustomerCountry, resolvedCustomerState)
  const { isInterState } = determineInterState(
    sellerCode ?? sellerState,
    customerCode ?? resolvedCustomerState,
    'India',
    resolvedCustomerCountry
  )

  // Recalculate totals server-side
  const lineInputs = items.map((item) => ({
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    gstRate: item.gstRate,
  }))
  const totals = recalculateForDb(lineInputs, isInterState)

  // Generate quotation number with retry on unique constraint (P2002)
  const QUOTATION_NUMBER_CONSTRAINT = 'Quotation_quotationNumber_key'
  let lastError: unknown
  let result: QuotationWithRelations | undefined = undefined
  for (let attempt = 0; attempt < 3; attempt++) {
    const maxSeq = await prisma.quotation.aggregate({
      where: { organizationId: actor.organizationId },
      _max: { seq: true },
    })
    const nextSeq = (maxSeq._max.seq ?? 0) + 1
    const quotationNumber = `QT-${String(nextSeq).padStart(6, '0')}`

    try {
      result = await prisma.$transaction(async (tx) => {
        const quotation = await tx.quotation.create({
          data: {
            dealId: quotationData.dealId,
            companyId: quotationData.companyId,
            contactId: quotationData.contactId,
            customerName: quotationData.customerName,
            customerLocation: quotationData.customerLocation,
            customerGstin: quotationData.customerGstin,
            customerAddress: quotationData.customerAddress,
            customerState: quotationData.customerState,
            contactName: quotationData.contactName,
            contactEmail: quotationData.contactEmail,
            contactPhone: quotationData.contactPhone,
            salespersonName: quotationData.salespersonName,
            quotationDate: quotationData.quotationDate,
            validityDate: quotationData.validityDate,
            deliveryDate: quotationData.deliveryDate,
            contractType: quotationData.contractType,
            freightLabel: quotationData.freightLabel,
            billingBranchId: quotationData.billingBranchId,
            termsTemplateId: quotationData.termsTemplateId,
            organizationId: actor.organizationId,
            createdById: actor.id,
            status: 'REQUESTED',
            subtotal: totals.subtotal,
            gstAmount: totals.gstAmount,
            totalAmount: totals.totalAmount,
            isInterState,
            sellerSnapshot: buildSellerSnapshot(organization, billingBranch),
            termsSnapshot: termsTemplate ? (termsTemplate.lines as string[]).join('\n') : null,
            requestedAt: new Date(),
            quotationNumber,
            deliveryAddressType: deliveryAddressType,
            deliveryAddress: quotationData.deliveryAddress ?? null,
            deliveryCity: quotationData.deliveryCity ?? null,
            deliveryState: quotationData.deliveryState ?? null,
            deliveryCountry: quotationData.deliveryCountry ?? null,
            deliveryPinCode: quotationData.deliveryPinCode ?? null,
            deliveryRecipientName: quotationData.deliveryRecipientName ?? null,
            deliveryRecipientPhone: quotationData.deliveryRecipientPhone ?? null,
            items: {
              create: totals.lines.map((line, index) => ({
                productId: items[index].productId,
                productName: items[index].productName,
                hsnCode: items[index].hsnCode,
                quantity: line.quantity,
                unit: items[index].unit,
                unitPrice: line.unitPrice,
                gstRate: line.gstRate,
                taxableAmount: line.taxableAmount,
                gstAmount: line.gstAmount,
                totalAmount: line.totalAmount,
              })),
            },
          } as any,
          include: { items: true },
        })

        await tx.activity.create({
          data: {
            type: 'QUOTATION_CREATED',
            description: `${actor.name} created quotation ${quotation.quotationNumber}`,
            organizationId: actor.organizationId,
            actorId: actor.id,
            dealId: quotationData.dealId,
          },
        })

        await logAudit({
          organizationId: actor.organizationId,
          actorId: actor.id,
          action: 'CREATE',
          resource: 'Quotation',
          resourceId: quotation.id,
          metadata: { quotationNumber: quotation.quotationNumber, dealId: data.dealId },
        })

        return quotation
      })
      break
    } catch (err) {
      lastError = err
      if (!isUniqueConstraintError(err, QUOTATION_NUMBER_CONSTRAINT) || attempt === 2) throw err
    }
  }

  if (!result) throw lastError

  // Notify approvers
  const approvers = await prisma.user.findMany({
    where: {
      organizationId: actor.organizationId,
      roles: { some: { role: { name: { in: ['SALES_MANAGER', 'MANAGER', 'ADMIN', 'SUPER_ADMIN'] } } } },
      status: 'ACTIVE',
    },
    select: { id: true, email: true, name: true },
  })

  for (const approver of approvers) {
    if (approver.email) {
      await createNotification({
        organizationId: actor.organizationId,
        userId: approver.id,
        type: 'DEAL_UPDATED',
        title: 'New Quotation Pending Approval',
        message: `Quotation ${result.quotationNumber} for ${result.customerName} requires your approval`,
        data: { quotationId: result.id },
        sendEmail: true,
      })
    }
  }

  const full = await prisma.quotation.findUnique({
    where: { id: result.id },
    include: { items: true },
  })

  return full!
}

export async function updateQuotation(
  quotationId: string,
  input: UpdateQuotationInput,
  actor: ChangeDealStageActor
): Promise<QuotationWithRelations> {
  const { items: updateItems, ...updateDataRaw } = input
  const updateData = updateDataRaw as Omit<typeof updateDataRaw, 'items'>
  const existing = await prisma.quotation.findFirst({
    where: {
      id: quotationId,
      organizationId: actor.organizationId,
      ...ownerScopeWhere<Record<string, unknown>>(actor as any),
    },
    include: { items: true, company: true },
  })
  if (!existing) throw new Error('Quotation not found or not accessible')

  // Only allow editing in REQUESTED status
  if (existing.status !== 'REQUESTED') {
    throw new Error('Quotation can only be edited in REQUESTED status')
  }

  const { items, ...data } = input

  // Validate dates
  const quotationDate = data.quotationDate ?? existing.quotationDate
  const validityDate = data.validityDate ?? existing.validityDate
  if (validityDate < quotationDate) {
    throw new Error('Validity date must not be before quotation date')
  }

  // Validate line items if provided
  if (updateItems) {
    for (const item of updateItems) {
      if (item.quantity <= 0) throw new Error('Item quantity must be greater than 0')
      if (item.unitPrice < 0) throw new Error('Unit price cannot be negative')
      if (item.gstRate < 0 || item.gstRate > 28) throw new Error('GST rate must be between 0 and 28')
    }
    await assertLineItemsHaveActiveProducts(
      actor.organizationId,
      updateItems,
      existing.items.map((item) => ({
        id: item.id,
        productId: item.productId,
        productName: item.productName,
      }))
)
  }

  // Check the customer link only when it changes, so old quotes stay editable.
  const companyId = updateData.companyId === undefined ? existing.companyId : updateData.companyId
  const contactId = updateData.contactId === undefined ? existing.contactId : updateData.contactId
  let linkedCompany = existing.company
  if (companyId !== existing.companyId || contactId !== existing.contactId) {
    linkedCompany = await assertCustomerLink(actor, { companyId, contactId }, existing)
  }

  // Get billing branch for seller snapshot
  let billingBranch = null
  if (updateData.billingBranchId) {
    billingBranch = await getBillingBranch(updateData.billingBranchId, actor.organizationId)
    if (!billingBranch) throw new Error('Billing branch not found')
  } else if (existing.billingBranchId) {
    billingBranch = await getBillingBranch(existing.billingBranchId, actor.organizationId)
  }

  // Snapshot organisation details for reproducible documents
  const organization = await prisma.organization.findUnique({
    where: { id: actor.organizationId },
    select: { name: true, logo: true, address: true, phone: true, email: true, gstin: true },
  })

  // Get terms template for terms snapshot
  let termsTemplate = null
  if (updateData.termsTemplateId) {
    termsTemplate = await getTermsTemplate(updateData.termsTemplateId, actor.organizationId)
    if (!termsTemplate) throw new Error('Terms template not found')
  } else if (existing.termsTemplateId) {
    termsTemplate = await getTermsTemplate(existing.termsTemplateId, actor.organizationId)
  }

  // Determine inter-state (use existing customer state if not changing).
  // When a different delivery address is chosen, use its state for GST.
  const deal = await prisma.deal.findUnique({
    where: { id: existing.dealId },
    include: { company: true },
  })
  const billingCompany = linkedCompany ?? deal?.company
  const deliveryAddressType = updateData.deliveryAddressType ?? existing.deliveryAddressType ?? 'COMPANY'
  const resolvedDeliveryState = updateData.deliveryState ?? existing.deliveryState
  let resolvedCustomerState =
    deliveryAddressType === 'DIFFERENT' && resolvedDeliveryState
      ? resolvedDeliveryState
      : (updateData.customerState ?? existing.customerState) ||
        (billingCompany?.state ?? updateData.customerLocation ?? existing.customerLocation)
  if (!resolvedCustomerState && billingCompany?.gstin) {
    resolvedCustomerState = getStateNameFromGstin(billingCompany.gstin)
  }
  const resolvedCustomerCountry =
    deliveryAddressType === 'DIFFERENT'
      ? updateData.deliveryCountry ?? existing.deliveryCountry ?? 'India'
      : billingCompany?.country ?? 'India'
  // Seller state resolution
  let sellerState = billingBranch?.state ?? null
  if (!sellerState) {
    const org = await prisma.organization.findUnique({ where: { id: actor.organizationId }, select: { gstin: true } })
    if (org?.gstin) sellerState = getStateNameFromGstin(org.gstin)
  }
  const sellerCode = getStateCode('India', sellerState)
  const customerCode = getStateCode(resolvedCustomerCountry, resolvedCustomerState)
  const { isInterState } = determineInterState(
    sellerCode ?? billingBranch?.state,
    customerCode ?? resolvedCustomerState,
    'India',
    resolvedCustomerCountry
  )

  // Recalculate totals server-side
  const finalItems = updateItems ?? existing.items.map((i) => ({
    productId: i.productId ?? undefined,
    productName: i.productName,
    hsnCode: i.hsnCode ?? undefined,
    quantity: Number(i.quantity),
    unit: i.unit,
    unitPrice: Number(i.unitPrice),
    gstRate: Number(i.gstRate),
  }))
  const lineInputs = finalItems.map((item) => ({
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    gstRate: item.gstRate,
  }))
  const totals = recalculateForDb(lineInputs, isInterState)

  // Every edit to a requested quotation cancels any live approval link so the
  // customer must re-approve the revised content.
  const clearApproval = existing.status === 'REQUESTED' && Boolean(existing.approvalTokenHash)

  const result = await prisma.$transaction(async (tx) => {
    const quotation = await tx.quotation.update({
      where: { id: quotationId },
      data: {
        ...(updateData as any),
        // An empty id means "not linked": null clears it on edit, omitted on create.
        companyId: updateData.companyId || null,
        contactId: updateData.contactId || null,
        subtotal: totals.subtotal,
        gstAmount: totals.gstAmount,
        totalAmount: totals.totalAmount,
        isInterState,
        sellerSnapshot: buildSellerSnapshot(organization, billingBranch),
        termsSnapshot: termsTemplate ? (termsTemplate.lines as string[]).join('\n') : null,
        ...(clearApproval
          ? {
              approverEmail: null,
              approvalFromEmail: null,
              approvalTokenHash: null,
              approvalTokenExpiresAt: null,
              approvalSentAt: null,
            }
          : {}),
      },
      include: { items: true },
    })

    if (updateItems) {
      await tx.quotationItem.deleteMany({ where: { quotationId } })
      await tx.quotationItem.createMany({
        data: totals.lines.map((line, index) => ({
          quotationId,
          productId: finalItems[index].productId,
          productName: finalItems[index].productName,
          hsnCode: finalItems[index].hsnCode,
          quantity: line.quantity,
          unit: finalItems[index].unit,
          unitPrice: line.unitPrice,
          gstRate: line.gstRate,
          taxableAmount: line.taxableAmount,
          gstAmount: line.gstAmount,
          totalAmount: line.totalAmount,
        })),
      })
    }

    await tx.activity.create({
      data: {
        type: 'QUOTATION_UPDATED',
        description: `${actor.name} updated quotation ${existing.quotationNumber}`,
        organizationId: actor.organizationId,
        actorId: actor.id,
        dealId: existing.dealId,
      },
    })

    await logAudit({
      organizationId: actor.organizationId,
      actorId: actor.id,
      action: 'UPDATE',
      resource: 'Quotation',
      resourceId: quotationId,
      metadata: { quotationNumber: existing.quotationNumber },
    })

    return quotation
  })

  const full = await prisma.quotation.findUnique({
    where: { id: quotationId },
    include: { items: true },
  })

  return full!
}

export async function approveQuotation(
  quotationId: string,
  actor: ChangeDealStageActor
): Promise<QuotationWithRelations> {
  const existing = await prisma.quotation.findFirst({
    where: {
      id: quotationId,
      organizationId: actor.organizationId,
      ...ownerScopeWhere<Record<string, unknown>>(actor as any),
    },
    include: { items: true, company: true },
  })
  if (!existing) throw new Error('Quotation not found or not accessible')

  if (existing.status !== 'REQUESTED') {
    throw new Error('Only REQUESTED quotations can be approved')
  }

  // Self-approval check (SUPER_ADMIN exempt)
  if (existing.createdById === actor.id && !actor.roles.includes('SUPER_ADMIN')) {
    throw new Error('Cannot approve your own quotation')
  }

  const result = await prisma.$transaction(async (tx) => {
    const quotation = await tx.quotation.update({
      where: { id: quotationId },
        data: {
          status: 'APPROVED',
          approvedById: actor.id,
          approvedAt: new Date(),
          approverEmail: null,
          approvalFromEmail: null,
          approvalTokenHash: null,
          approvalTokenExpiresAt: null,
          approvalSentAt: null,
          approvalDecisionAt: new Date(),
          ...(existing.quoteToSnapshot === null
            ? { quoteToSnapshot: formatAddress(existing.company) ?? null }
            : {}),
          ...(existing.deliverToSnapshot === null && existing.deliveryAddressType === 'DIFFERENT'
            ? {
                deliverToSnapshot: [
                  existing.deliveryAddress,
                  existing.deliveryCity,
                  existing.deliveryState,
                  existing.deliveryCountry,
                  existing.deliveryPinCode,
                ].filter(Boolean).join(', ') ?? null,
              }
            : {}),
        },
        include: { items: true },
    })

    await tx.activity.create({
      data: {
        type: 'QUOTATION_APPROVED',
        description: `${actor.name} approved quotation ${existing.quotationNumber}`,
        organizationId: actor.organizationId,
        actorId: actor.id,
        dealId: existing.dealId,
      },
    })

    await logAudit({
      organizationId: actor.organizationId,
      actorId: actor.id,
      action: 'UPDATE',
      resource: 'Quotation',
      resourceId: quotationId,
      metadata: { quotationNumber: existing.quotationNumber, dealId: existing.dealId, change: 'approved' },
    })

    // Atomic: advance deal stage inside the same transaction
    const stageResult = await advanceDealStage({
      dealId: existing.dealId,
      toStage: 'APPROVED',
      actor,
      note: `Quotation ${existing.quotationNumber} approved`,
      tx,
    })
    if (!stageResult.success) {
      throw new Error(stageResult.error ?? 'Failed to advance the deal to APPROVED.')
    }

    return quotation
  })

  // Notify creator
  const creator = await prisma.user.findUnique({ where: { id: existing.createdById } })
  if (creator) {
    await createNotification({
      organizationId: actor.organizationId,
      userId: existing.createdById,
      type: 'DEAL_UPDATED',
      title: 'Quotation Approved',
      message: `Your quotation ${existing.quotationNumber} has been approved`,
      data: { quotationId: existing.id },
      sendEmail: true,
    })
  }

  const full = await prisma.quotation.findUnique({
    where: { id: quotationId },
    include: { items: true },
  })

  return full!
}

export async function rejectQuotation(
  quotationId: string,
  reason: string,
  actor: ChangeDealStageActor
): Promise<QuotationWithRelations> {
  const existing = await prisma.quotation.findFirst({
    where: {
      id: quotationId,
      organizationId: actor.organizationId,
      ...ownerScopeWhere<Record<string, unknown>>(actor as any),
    },
    include: { items: true, company: true },
  })
  if (!existing) throw new Error('Quotation not found or not accessible')

  if (existing.status !== 'REQUESTED') {
    throw new Error('Only REQUESTED quotations can be rejected')
  }

  if (!reason.trim()) {
    throw new Error('Rejection reason is required')
  }

  const result = await prisma.$transaction(async (tx) => {
    const quotation = await tx.quotation.update({
      where: { id: quotationId },
        data: {
          status: 'REJECTED',
          rejectedById: actor.id,
          rejectedAt: new Date(),
          rejectedReason: reason,
          approverEmail: null,
          approvalFromEmail: null,
          approvalTokenHash: null,
          approvalTokenExpiresAt: null,
          approvalSentAt: null,
          approvalDecisionAt: new Date(),
        },
        include: { items: true },
    })

    await tx.activity.create({
      data: {
        type: 'QUOTATION_REJECTED',
        description: `${actor.name} rejected quotation ${existing.quotationNumber}: ${reason}`,
        organizationId: actor.organizationId,
        actorId: actor.id,
        dealId: existing.dealId,
      },
    })

    await logAudit({
      organizationId: actor.organizationId,
      actorId: actor.id,
      action: 'UPDATE',
      resource: 'Quotation',
      resourceId: quotationId,
      metadata: { quotationNumber: existing.quotationNumber, change: 'rejected', reason },
    })

    return quotation
  })

  // Notify creator
  const creator = await prisma.user.findUnique({ where: { id: existing.createdById } })
  if (creator) {
    await createNotification({
      organizationId: actor.organizationId,
      userId: existing.createdById,
      type: 'DEAL_UPDATED',
      title: 'Quotation Rejected',
      message: `Your quotation ${existing.quotationNumber} has been rejected: ${reason}`,
      data: { quotationId: existing.id, reason },
      sendEmail: true,
    })
  }

  const full = await prisma.quotation.findUnique({
    where: { id: quotationId },
    include: { items: true },
  })

  return full!
}

export async function sendQuotationMail(
  quotationId: string,
  actor: ChangeDealStageActor,
  toEmail?: string,
  cc?: string[],
  subject?: string,
  message?: string
): Promise<void> {
  const existing = await prisma.quotation.findFirst({
    where: {
      id: quotationId,
      organizationId: actor.organizationId,
      ...ownerScopeWhere<Record<string, unknown>>(actor as any),
    },
    include: { items: true, organization: true, billingBranch: true, company: true },
  })
  if (!existing) throw new Error('Quotation not found or not accessible')

  if (existing.status !== 'APPROVED') {
    throw new Error('Quotation can only be sent to client after it is approved')
  }

  const to = toEmail ?? existing.contactEmail
  if (!to) throw new Error('Recipient email is required to send quotation')

  // Populate address snapshots on first send so the sent quotation keeps its
  // saved address even if the company address changes later.
  if (existing.quoteToSnapshot === null || (existing.deliverToSnapshot === null && existing.deliveryAddressType === 'DIFFERENT')) {
    await prisma.quotation.update({
      where: { id: quotationId },
      data: {
        ...(existing.quoteToSnapshot === null
          ? { quoteToSnapshot: formatAddress(existing.company) ?? null }
          : {}),
        ...(existing.deliverToSnapshot === null && existing.deliveryAddressType === 'DIFFERENT'
          ? {
              deliverToSnapshot: [
                existing.deliveryAddress,
                existing.deliveryCity,
                existing.deliveryState,
                existing.deliveryCountry,
                existing.deliveryPinCode,
              ].filter(Boolean).join(', ') ?? null,
            }
          : {}),
      },
    })
  }

  const organization = existing.organization
  const billingBranch = existing.billingBranch

  const pdfBuffer = await generateQuotePDF({
    quotation: existing,
    organization: {
      name: organization?.name ?? null,
      logo: organization?.logo ?? null,
      address: organization?.address ?? null,
      phone: organization?.phone ?? null,
      email: organization?.email ?? null,
      gstin: organization?.gstin ?? null,
      bankAccountName: billingBranch?.bankAccountName ?? null,
      bankName: billingBranch?.bankName ?? null,
      bankBranch: billingBranch?.bankBranch ?? null,
      bankAccountNo: billingBranch?.bankAccountNo ?? null,
      bankIfsc: billingBranch?.bankIfsc ?? null,
    },
    billingBranch,
    termsSnapshot: existing.termsSnapshot ?? null,
  })

  const emailSubject = subject ?? `Quotation ${existing.quotationNumber} - ${existing.customerName}`
  const emailMessage = message ?? `Please find the quotation ${existing.quotationNumber} attached.`

  const { html, text } = QuotationMailTemplate({
    quotationNumber: existing.quotationNumber,
    customerName: existing.customerName,
    totalAmount: Number(existing.totalAmount),
    message: emailMessage,
    quoteTo: existing.quoteToSnapshot ?? existing.customerAddress ?? null,
    deliverTo:
      existing.deliveryAddressType === 'DIFFERENT'
        ? existing.deliverToSnapshot ??
          formatAddress({
            address: existing.deliveryAddress,
            city: existing.deliveryCity,
            state: existing.deliveryState,
            country: existing.deliveryCountry,
            pinCode: existing.deliveryPinCode,
          })
        : null,
  })

  const result = await sendEmail({
    to,
    cc: cc?.join(','),
    replyTo: actor.email ?? undefined,
    subject: emailSubject,
    html,
    text: emailMessage,
    attachments: [{
      filename: `Quotation-${existing.quotationNumber}.pdf`,
      content: Buffer.from(pdfBuffer),
      contentType: 'application/pdf',
    }],
  })

  if (!result.delivered) {
    throw new Error('The quotation email could not be sent. Please check the email configuration and try again.')
  }

  await prisma.quotation.update({
    where: { id: quotationId },
    data: { sentAt: new Date() },
  })

  await prisma.activity.create({
    data: {
      type: 'QUOTATION_SENT',
      description: `${actor.name} sent quotation ${existing.quotationNumber} to ${to}`,
      organizationId: actor.organizationId,
      actorId: actor.id,
      dealId: existing.dealId,
    },
  })

  await prisma.dealEmail.create({
    data: {
      id: crypto.randomUUID(),
      dealId: existing.dealId,
      type: 'QUOTATION',
      to,
      cc: cc?.join(',') ?? null,
      subject: emailSubject,
      content: `Quotation ${existing.quotationNumber} sent to ${to}`,
      attachmentIds: [],
      sentById: actor.id,
      sentByName: actor.name ?? 'Unknown',
    },
  })

  await logAudit({
    organizationId: actor.organizationId,
    actorId: actor.id,
    action: 'UPDATE',
    resource: 'Quotation',
    resourceId: quotationId,
    metadata: { quotationNumber: existing.quotationNumber, change: 'sent', to, cc: cc ?? [] },
  })
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export async function getQuotationsPage(
  filters: QuotationFilters = {},
  page = 1,
  pageSize = 25,
  actor: ChangeDealStageActor
): Promise<QuotationPageResult> {
  const pageNum = Math.max(1, page)
  const size = Math.min(100, Math.max(1, pageSize))

  const where: Record<string, unknown> = {
    organizationId: actor.organizationId,
    ...ownerScopeWhere<Record<string, unknown>>(actor as any),
  }

  if (filters.status) where.status = filters.status
  if (filters.createdById) where.createdById = filters.createdById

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

  if (filters.search) {
    const search = filters.search.trim()
    where.OR = [
      { quotationNumber: { contains: search, mode: 'insensitive' } },
      { customerName: { contains: search, mode: 'insensitive' } },
      { contactName: { contains: search, mode: 'insensitive' } },
    ]
  }

  const [quotations, total] = await Promise.all([
    prisma.quotation.findMany({
      where,
      include: { items: true },
      orderBy: { createdAt: 'desc' },
      skip: (pageNum - 1) * size,
      take: size,
    }),
    prisma.quotation.count({ where }),
  ])

  return {
    quotations: quotations as QuotationWithRelations[],
    total,
    page: pageNum,
    pageSize: size,
    pageCount: Math.ceil(total / size),
  }
}

export async function getQuotationStatusCounts(
  filters: QuotationFilters = {},
  actor: ChangeDealStageActor
): Promise<QuotationStatusCounts> {
  const where: Record<string, unknown> = {
    organizationId: actor.organizationId,
    ...ownerScopeWhere<Record<string, unknown>>(actor as any),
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

  if (filters.search) {
    const search = filters.search.trim()
    where.OR = [
      { quotationNumber: { contains: search, mode: 'insensitive' } },
      { customerName: { contains: search, mode: 'insensitive' } },
      { contactName: { contains: search, mode: 'insensitive' } },
    ]
  }

  const grouped = await prisma.quotation.groupBy({
    by: ['status'],
    where,
    _count: { _all: true },
  })

  const counts: QuotationStatusCounts = {
    REQUESTED: 0,
    APPROVED: 0,
    REJECTED: 0,
    EXPIRED: 0,
    total: 0,
  }

  for (const g of grouped) {
    counts[g.status as keyof QuotationStatusCounts] = g._count._all
    counts.total += g._count._all
  }

  return counts
}

export async function getQuotationsForDeal(dealId: string, actor: ChangeDealStageActor): Promise<QuotationWithRelations[]> {
  return prisma.quotation.findMany({
    where: {
      dealId,
      organizationId: actor.organizationId,
      ...ownerScopeWhere<Record<string, unknown>>(actor as any),
    },
    include: { items: true },
    orderBy: { createdAt: 'desc' },
  })
}

export async function getQuotationById(id: string, actor?: { organizationId: string; id: string; roles?: string[] }): Promise<QuotationWithRelations | null> {
  const where: any = { id }
  if (actor) {
    where.organizationId = actor.organizationId
    const scope = ownerScopeWhere(actor as any)
    if (scope && Object.keys(scope).length > 0) {
      Object.assign(where, scope)
    }
  }
  return prisma.quotation.findUnique({
    where,
    include: {
      items: true,
      deal: { select: { id: true, name: true, stage: true, value: true } },
      organization: { select: { name: true, logo: true, address: true, phone: true, email: true, gstin: true } },
      company: { select: { id: true, name: true, address: true, city: true, state: true, country: true, pinCode: true, gstin: true } },
    },
  })
}

export function getQuotationNumberDisplay(seq: number): string {
  return `QN-${String(seq).padStart(6, '0')}`
}