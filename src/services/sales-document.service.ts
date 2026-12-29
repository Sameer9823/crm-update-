import 'server-only'
import { prisma } from '@/lib/db'
import { requireApiSession } from '@/lib/session'
import { PERMISSIONS } from '@/lib/permissions-data'
import { changeDealStage, type ChangeDealStageActor } from '@/services/deal-stage.service'
import { createNotification } from '@/services/notification.service'
import { logAudit } from '@/lib/audit-log'
import { ownerScopeWhere } from '@/lib/record-scope-helpers'
import { toMoney } from '@/lib/sales-money'
import type { Prisma } from '@/generated/prisma'
import { generateDocumentPDF, type PDFDocumentData, type PDFItem } from '@/lib/pdf-builder'

export interface CreateSalesDocumentInput {
  quotationId: string
  type: 'SALES_ORDER' | 'PROFORMA_INVOICE'
  docDate: Date
  customerPoNumber?: string
  customerPoDate?: Date
  expectedDeliveryDate?: Date
  dueDate?: Date
  paymentTerms?: string
  deliveryAddress?: string
  remarks?: string
}

export interface UpdateSalesDocumentInput {
  id: string
  customerPoNumber?: string
  customerPoDate?: Date
  expectedDeliveryDate?: Date
  dueDate?: Date
  paymentTerms?: string
  deliveryAddress?: string
  remarks?: string
  docDate?: Date
}

export interface SalesDocumentWithItems {
  id: string
  organizationId: string
  dealId: string
  quotationId: string
  type: 'SALES_ORDER' | 'PROFORMA_INVOICE'
  seq: number
  number: string
  status: 'ISSUED' | 'CANCELLED'
  docDate: Date
  customerPoNumber: string | null
  customerPoDate: Date | null
  expectedDeliveryDate: Date | null
  dueDate: Date | null
  paymentTerms: string | null
  deliveryAddress: string | null
  remarks: string | null
  billingBranchId: string | null
  isInterState: boolean
  customerName: string
  customerGstin: string | null
  customerAddress: string | null
  customerState: string | null
  sellerSnapshot: Prisma.JsonValue | null
  termsSnapshot: string | null
  freightLabel: string | null
  taxableTotal: Prisma.Decimal
  gstTotal: Prisma.Decimal
  grandTotal: Prisma.Decimal
  createdById: string
  cancelledById: string | null
  cancelledAt: Date | null
  cancelledReason: string | null
  sentAt: Date | null
  createdAt: Date
  updatedAt: Date
  items: SalesDocumentItemWithProduct[]
  deal: { id: string; name: string; stage: string; value: Prisma.Decimal }
  quotation: { id: string; quotationNumber: string; status: string }
  createdBy: { id: string; name: string | null }
  cancelledBy: { id: string; name: string | null } | null
  billingBranch: { id: string; name: string } | null
}

export interface SalesDocumentItemWithProduct {
  id: string
  salesDocumentId: string
  productId: string | null
    productName: string
    hsnCode: string | null
  quantity: Prisma.Decimal
  uom: string
  unitPrice: Prisma.Decimal
  gstRate: Prisma.Decimal
  taxableAmount: Prisma.Decimal
  gstAmount: Prisma.Decimal
  totalAmount: Prisma.Decimal
  sort: number
  product: { id: string; name: string; variant: string | null; unit: string } | null
}

export interface SalesDocumentPageResult {
  documents: SalesDocumentWithItems[]
  total: number
  page: number
  pageSize: number
  pageCount: number
}

export interface SalesDocumentStatusCounts {
  issued: number
  cancelled: number
}

export interface SalesDocumentFilters {
  type?: 'SALES_ORDER' | 'PROFORMA_INVOICE' | 'ALL'
  status?: 'ISSUED' | 'CANCELLED' | 'ALL'
  createdById?: string
  period?: 'monthly' | 'yearly' | 'all'
  year?: number
  month?: number
  search?: string
}

async function assertPermission(permission: string) {
  const session = await requireApiSession()
  if (!(session.user.permissions as string[]).includes(permission)) {
    throw new Error('You do not have permission to do this.')
  }
  return session
}

function getRecordScopeFilter<T extends Record<string, unknown> = Record<string, unknown>>(user: { roles?: string[]; departmentId?: string | null; id: string }): T {
  return ownerScopeWhere(user as any) as T
}

function formatNumber(seq: number, type: 'SALES_ORDER' | 'PROFORMA_INVOICE'): string {
  const prefix = type === 'SALES_ORDER' ? 'SO' : 'PI'
  return `${prefix}-${seq.toString().padStart(6, '0')}`
}

async function copyQuoteToSalesDocument(
  quotation: any,
  type: 'SALES_ORDER' | 'PROFORMA_INVOICE',
  input: CreateSalesDocumentInput,
  actor: { id: string; name: string | null; organizationId: string; roles: string[] },
  seq: number,
  tx: Prisma.TransactionClient
): Promise<{ document: any; items: any[] }> {
  const db = tx ?? prisma
  const number = formatNumber(seq, type)

  const deal = await db.deal.findFirst({
    where: { id: quotation.dealId, organizationId: actor.organizationId },
    select: { id: true, name: true, stage: true, value: true, ownerId: true }
  })

  if (!deal) throw new Error('Deal not found')

  const document = await db.salesDocument.create({
    data: {
      organizationId: actor.organizationId,
      dealId: quotation.dealId,
      quotationId: quotation.id,
      type,
      seq,
      number,
      status: 'ISSUED',
      docDate: input.docDate,
      customerPoNumber: input.customerPoNumber ?? null,
      customerPoDate: input.customerPoDate ?? null,
      expectedDeliveryDate: input.expectedDeliveryDate ?? null,
      dueDate: input.dueDate ?? null,
      paymentTerms: input.paymentTerms ?? null,
      deliveryAddress: input.deliveryAddress ?? null,
      remarks: input.remarks ?? null,
      billingBranchId: quotation.billingBranchId ?? null,
      isInterState: quotation.isInterState ?? false,
      customerName: quotation.customerName,
      customerGstin: quotation.customerGstin ?? null,
      customerAddress: quotation.customerAddress ?? null,
      customerState: quotation.customerState ?? null,
      sellerSnapshot: quotation.sellerSnapshot ?? null,
      termsSnapshot: quotation.termsSnapshot ?? null,
      freightLabel: quotation.freightLabel ?? null,
      taxableTotal: quotation.subtotal,
      gstTotal: quotation.gstAmount,
      grandTotal: quotation.totalAmount,
      createdById: actor.id,
    }
  })

  const items = await db.salesDocumentItem.createMany({
    data: quotation.items.map((item: any, index: number) => ({
      salesDocumentId: document.id,
      productId: item.productId ?? null,
      productName: item.productName,
      hsnCode: item.hsnCode ?? null,
      quantity: item.quantity,
      uom: item.unit,
      unitPrice: item.unitPrice,
      gstRate: item.gstRate,
      taxableAmount: item.taxableAmount,
      gstAmount: item.gstAmount,
      totalAmount: item.totalAmount,
      sort: index,
    }))
  })

  return { document, items: [] }
}

export async function createSalesDocument(input: CreateSalesDocumentInput): Promise<SalesDocumentWithItems> {
  const session = await assertPermission(PERMISSIONS['orders.create'].name)
  const actor: ChangeDealStageActor = {
    id: session.user.id,
    name: session.user.name,
    organizationId: session.user.organizationId,
    roles: session.user.roles ?? [],
  }

  const quotation = await prisma.quotation.findFirst({
    where: {
      id: input.quotationId,
      organizationId: session.user.organizationId,
      ...getRecordScopeFilter(session.user),
    },
    include: {
      items: true,
      deal: { select: { id: true, name: true, stage: true, value: true, ownerId: true } },
    },
  })

  if (!quotation) throw new Error('Quotation not found or not accessible')
  if (quotation.status !== 'APPROVED') throw new Error('Quotation must be APPROVED')
  if (quotation.validityDate < new Date()) {
    const isAdmin = (session.user.roles ?? []).some((r) => ['ADMIN', 'SUPER_ADMIN'].includes(r))
    if (!isAdmin) throw new Error('Quotation validity date has passed. Admin override required.')
  }

  const existingSO = await prisma.salesDocument.findFirst({
    where: { quotationId: input.quotationId, type: 'SALES_ORDER', status: 'ISSUED' },
    select: { id: true },
  })
  const existingPI = await prisma.salesDocument.findFirst({
    where: { quotationId: input.quotationId, type: 'PROFORMA_INVOICE', status: 'ISSUED' },
    select: { id: true },
  })
  if (input.type === 'SALES_ORDER' && existingSO) {
    throw new Error('An active Sales Order already exists for this quotation. Cancel it first.')
  }
  if (input.type === 'PROFORMA_INVOICE' && existingPI) {
    throw new Error('An active Proforma Invoice already exists for this quotation. Cancel it first.')
  }

  const deal = quotation.deal
  if (deal.stage === 'LOST' || deal.stage === 'REJECTED') {
    throw new Error(`Deal is ${deal.stage}. Reopen the deal first before creating a sales document.`)
  }

  let lastError: unknown
  let result: SalesDocumentWithItems | undefined = undefined
  for (let attempt = 0; attempt < 3; attempt++) {
    const maxSeq = await prisma.salesDocument.aggregate({
      where: { organizationId: session.user.organizationId },
      _max: { seq: true },
    })
    const nextSeq = (maxSeq._max.seq ?? 0) + 1

    try {
      result = await prisma.$transaction(async (tx) => {
        const { document } = await copyQuoteToSalesDocument(quotation, input.type, input, actor, nextSeq, tx)

        if (deal.stage !== 'WON') {
          const stageResult = await changeDealStage({
            dealId: deal.id,
            toStage: 'WON',
            reason: `Marked Won via ${input.type === 'SALES_ORDER' ? 'Sales Order' : 'Proforma Invoice'} ${document.number}`,
            actor,
            tx,
          })
          if (!stageResult.success) {
            throw new Error(`Failed to advance deal to WON: ${stageResult.error}`)
          }
        }

        const dealValueDiff = deal.value !== document.taxableTotal.toNumber()
        if (dealValueDiff) {
          await tx.deal.update({
            where: { id: deal.id },
            data: { value: document.taxableTotal },
          })
          await tx.activity.create({
            data: {
              type: 'DEAL_UPDATED',
              description: `Deal value changed from ${Number(deal.value).toLocaleString('en-IN')} to ${document.taxableTotal.toNumber().toLocaleString('en-IN')} by ${document.number}`,
              organizationId: actor.organizationId,
              actorId: actor.id,
              dealId: deal.id,
            },
          })
        }

        await tx.notification.create({
          data: {
            type: 'DEAL_UPDATED',
            title: `${input.type} Created`,
            message: `${input.type === 'SALES_ORDER' ? 'Sales Order' : 'Proforma Invoice'} ${document.number} created for ${deal.name}`,
            data: { dealId: deal.id, documentId: document.id, documentNumber: document.number },
            isRead: false,
            organizationId: actor.organizationId,
            userId: deal.ownerId,
          },
        })

        const fullDocument = await tx.salesDocument.findUnique({
          where: { id: document.id },
          include: {
            items: {
              include: { product: { select: { id: true, name: true, variant: true, unit: true } } },
              orderBy: { sort: 'asc' },
            },
            deal: { select: { id: true, name: true, stage: true, value: true, ownerId: true } },
            quotation: { select: { id: true, quotationNumber: true, status: true } },
            createdBy: { select: { id: true, name: true } },
            cancelledBy: { select: { id: true, name: true } },
            billingBranch: { select: { id: true, name: true } },
          },
        })

        return fullDocument!
      })
      break
    } catch (err) {
      lastError = err
      const isSeqConflict =
        err != null &&
        (err as { code?: string }).code === 'P2002' &&
        Array.isArray((err as { meta?: { target?: unknown } }).meta?.target) &&
        ((err as { meta?: { target?: unknown } }).meta?.target as unknown[]).includes('seq')
      if (!isSeqConflict || attempt === 2) throw err
    }
  }

  if (!result) throw lastError

  await logAudit({
    organizationId: session.user.organizationId,
    actorId: session.user.id,
    action: 'CREATE',
    resource: 'SalesDocument',
    resourceId: result.id,
    metadata: {
      type: input.type,
      number: result.number,
      dealId: deal.id,
      quotationId: input.quotationId,
      grandTotal: result.grandTotal.toNumber(),
    },
  })

  return result
}

export async function updateSalesDocument(input: UpdateSalesDocumentInput): Promise<SalesDocumentWithItems> {
  const session = await assertPermission(PERMISSIONS['orders.update'].name)

  const existing = await prisma.salesDocument.findFirst({
    where: {
      id: input.id,
      organizationId: session.user.organizationId,
      ...getRecordScopeFilter(session.user),
    },
    select: { id: true, status: true, createdById: true },
  })

  if (!existing) throw new Error('Sales document not found or not accessible')
  if (existing.status !== 'ISSUED') throw new Error('Only ISSUED documents can be updated')

  const data: Prisma.SalesDocumentUpdateInput = {}
  if (input.customerPoNumber !== undefined) data.customerPoNumber = input.customerPoNumber ?? null
  if (input.customerPoDate !== undefined) data.customerPoDate = input.customerPoDate ?? null
  if (input.expectedDeliveryDate !== undefined) data.expectedDeliveryDate = input.expectedDeliveryDate ?? null
  if (input.dueDate !== undefined) data.dueDate = input.dueDate ?? null
  if (input.paymentTerms !== undefined) data.paymentTerms = input.paymentTerms ?? null
  if (input.deliveryAddress !== undefined) data.deliveryAddress = input.deliveryAddress ?? null
  if (input.remarks !== undefined) data.remarks = input.remarks ?? null
  if (input.docDate !== undefined) data.docDate = input.docDate ?? null

  const result = await prisma.salesDocument.update({
    where: { id: input.id },
    data,
    include: {
      items: {
        include: { product: { select: { id: true, name: true, variant: true, unit: true } } },
        orderBy: { sort: 'asc' },
      },
      deal: { select: { id: true, name: true, stage: true, value: true } },
      quotation: { select: { id: true, quotationNumber: true, status: true } },
      createdBy: { select: { id: true, name: true } },
      cancelledBy: { select: { id: true, name: true } },
      billingBranch: { select: { id: true, name: true } },
    },
  })

  await logAudit({
    organizationId: session.user.organizationId,
    actorId: session.user.id,
    action: 'UPDATE',
    resource: 'SalesDocument',
    resourceId: result.id,
    metadata: { number: result.number, changes: Object.keys(data) },
  })

  return result
}

export async function cancelSalesDocument(id: string, cancelledReason: string): Promise<SalesDocumentWithItems> {
  const session = await assertPermission(PERMISSIONS['orders.cancel'].name)

  if (!cancelledReason?.trim()) throw new Error('Cancellation reason is required')

  const existing = await prisma.salesDocument.findFirst({
    where: {
      id,
      organizationId: session.user.organizationId,
      ...getRecordScopeFilter(session.user),
    },
    select: { id: true, status: true, number: true, dealId: true, createdById: true },
  })

  if (!existing) throw new Error('Sales document not found or not accessible')
  if (existing.status === 'CANCELLED') throw new Error('Document already cancelled')

  const result = await prisma.salesDocument.update({
    where: { id },
    data: {
      status: 'CANCELLED',
      cancelledById: session.user.id,
      cancelledAt: new Date(),
      cancelledReason: cancelledReason.trim(),
    },
    include: {
      items: {
        include: { product: { select: { id: true, name: true, variant: true, unit: true } } },
        orderBy: { sort: 'asc' },
      },
      deal: { select: { id: true, name: true, stage: true, value: true } },
      quotation: { select: { id: true, quotationNumber: true, status: true } },
      createdBy: { select: { id: true, name: true } },
      cancelledBy: { select: { id: true, name: true } },
      billingBranch: { select: { id: true, name: true } },
    },
  })

  await prisma.notification.create({
    data: {
      type: 'DEAL_UPDATED',
      title: `${result.type} Cancelled`,
      message: `${result.type === 'SALES_ORDER' ? 'Sales Order' : 'Proforma Invoice'} ${result.number} cancelled. Note: Deal remains Won; an admin can reopen if needed.`,
      data: { dealId: result.dealId, documentId: result.id, documentNumber: result.number },
      isRead: false,
      organizationId: session.user.organizationId,
      userId: existing.createdById,
    },
  })

  await logAudit({
    organizationId: session.user.organizationId,
    actorId: session.user.id,
    action: 'UPDATE',
    resource: 'SalesDocument',
    resourceId: result.id,
    metadata: { number: result.number, cancelledReason: cancelledReason.trim() },
  })

  return result
}

export async function getSalesDocument(id: string): Promise<SalesDocumentWithItems | null> {
  const session = await requireApiSession()

  const doc = await prisma.salesDocument.findFirst({
    where: {
      id,
      organizationId: session.user.organizationId,
      ...getRecordScopeFilter(session.user),
    },
    include: {
      items: {
        include: { product: { select: { id: true, name: true, variant: true, unit: true } } },
        orderBy: { sort: 'asc' },
      },
      deal: { select: { id: true, name: true, stage: true, value: true } },
      quotation: { select: { id: true, quotationNumber: true, status: true } },
      createdBy: { select: { id: true, name: true } },
      cancelledBy: { select: { id: true, name: true } },
      billingBranch: { select: { id: true, name: true } },
    },
  })

  return doc
}

export async function getSalesDocumentsPage(
  type: 'SALES_ORDER' | 'PROFORMA_INVOICE',
  filters: SalesDocumentFilters = {},
  page = 1,
  pageSize = 25,
  actor: ChangeDealStageActor
): Promise<SalesDocumentPageResult> {
  const pageNum = Math.max(1, page)
  const size = Math.min(100, Math.max(1, pageSize))

  const where: Prisma.SalesDocumentWhereInput = {
    organizationId: actor.organizationId,
    ...getRecordScopeFilter(actor),
    type,
  }

  if (filters.status && filters.status !== 'ALL') where.status = filters.status
  if (filters.createdById) where.createdById = filters.createdById
  if (filters.search) {
    const search = filters.search.trim()
    where.OR = [
      { number: { contains: search, mode: 'insensitive' } },
      { customerName: { contains: search, mode: 'insensitive' } },
      { deal: { name: { contains: search, mode: 'insensitive' } } },
    ]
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

  const [documents, total] = await Promise.all([
    prisma.salesDocument.findMany({
      where,
      include: {
        items: {
          include: { product: { select: { id: true, name: true, variant: true, unit: true } } },
          orderBy: { sort: 'asc' },
        },
        deal: { select: { id: true, name: true, stage: true, value: true } },
        quotation: { select: { id: true, quotationNumber: true, status: true } },
        createdBy: { select: { id: true, name: true } },
        cancelledBy: { select: { id: true, name: true } },
        billingBranch: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
      skip: (pageNum - 1) * size,
      take: size,
    }),
    prisma.salesDocument.count({ where }),
  ])

  return {
    documents,
    total,
    page: pageNum,
    pageSize: size,
    pageCount: Math.max(1, Math.ceil(total / size)),
  }
}

export async function getSalesDocumentStatusCounts(
  type: 'SALES_ORDER' | 'PROFORMA_INVOICE',
  actor: ChangeDealStageActor
): Promise<SalesDocumentStatusCounts> {
  const [issued, cancelled] = await Promise.all([
    prisma.salesDocument.count({
      where: {
        organizationId: actor.organizationId,
        type,
        status: 'ISSUED',
        ...getRecordScopeFilter(actor),
      },
    }),
    prisma.salesDocument.count({
      where: {
        organizationId: actor.organizationId,
        type,
        status: 'CANCELLED',
        ...getRecordScopeFilter(actor),
      },
    }),
  ])

  return { issued, cancelled }
}

export async function sendSalesDocumentMail(
  id: string,
  to: string[],
  cc: string[],
  subject: string,
  html: string,
  text: string
): Promise<{ success: boolean; error?: string; documentNumber?: string }> {
  const session = await requireApiSession()

  if (!(session.user.permissions as string[]).includes(PERMISSIONS['orders.create'].name)) {
    return { success: false, error: 'Insufficient permissions' }
  }

  const doc = await prisma.salesDocument.findFirst({
    where: {
      id,
      organizationId: session.user.organizationId,
      ...getRecordScopeFilter(session.user),
    },
    include: {
      deal: { select: { id: true, name: true } },
      createdBy: { select: { id: true, name: true, email: true } },
    },
  })

  if (!doc) return { success: false, error: 'Document not found' }

  const { sendEmail } = await import('@/lib/email')
  const pdfBuffer = await generateSalesDocumentPDF(doc)

  const result = await sendEmail({
    to: to.join(','),
    cc: cc.join(','),
    subject,
    html,
    text,
    attachments: [{ filename: `${doc.number}.pdf`, content: Buffer.from(pdfBuffer), contentType: 'application/pdf' }],
    replyTo: session.user.email,
  })

  if (!result.delivered) {
    return { success: false, error: 'Failed to send email' }
  }

  await prisma.salesDocument.update({
    where: { id },
    data: { sentAt: new Date() },
  })

  await prisma.dealEmail.create({
    data: {
      id: crypto.randomUUID(),
      dealId: doc.dealId,
      type: doc.type === 'SALES_ORDER' ? 'SALES_ORDER' : 'PROFORMA_INVOICE',
      to: to.join(','),
      cc: cc.join(','),
      subject,
      content: text,
      attachmentIds: [],
      sentById: session.user.id,
      sentByName: session.user.name ?? 'Unknown',
    },
  })

  await logAudit({
    organizationId: session.user.organizationId,
    actorId: session.user.id,
    action: 'CREATE',
    resource: 'DealEmail',
    resourceId: doc.dealId,
    metadata: {
      type: doc.type === 'SALES_ORDER' ? 'SALES_ORDER' : 'PROFORMA_INVOICE',
      to: to.join(','),
      cc: cc.join(','),
      subject,
    },
  })

  return { success: true, documentNumber: doc.number }
}

async function generateSalesDocumentPDF(doc: any): Promise<Uint8Array> {
  const pdfData: PDFDocumentData = {
    type: doc.type,
    number: doc.number,
    docDate: doc.docDate,
    customerName: doc.customerName,
    customerGstin: doc.customerGstin,
    customerAddress: doc.customerAddress,
    customerState: doc.customerState,
    customerPoNumber: doc.customerPoNumber,
    customerPoDate: doc.customerPoDate,
    expectedDeliveryDate: doc.expectedDeliveryDate,
    dueDate: doc.dueDate,
    paymentTerms: doc.paymentTerms,
    deliveryAddress: doc.deliveryAddress,
    freightLabel: doc.freightLabel,
    isInterState: doc.isInterState,
    taxableTotal: doc.taxableTotal,
    gstTotal: doc.gstTotal,
    grandTotal: doc.grandTotal,
    termsSnapshot: doc.termsSnapshot,
    sellerSnapshot: doc.sellerSnapshot,
    dealName: doc.deal?.name,
    quotationNumber: doc.quotation?.quotationNumber,
    items: doc.items.map((item: any) => ({
      productName: item.productName,
      hsnCode: item.hsnCode,
      quantity: item.quantity,
      uom: item.uom,
      unitPrice: item.unitPrice,
      gstRate: item.gstRate,
      taxableAmount: item.taxableAmount,
      gstAmount: item.gstAmount,
      totalAmount: item.totalAmount,
    })),
    organization: {
      name: 'Kawman ExAct',
      logo: undefined,
      address: undefined,
      phone: undefined,
      email: undefined,
      gstin: undefined,
    },
  }

  return generateDocumentPDF(pdfData)
}

export async function getSalesDocumentsForDeal(
  dealId: string,
  actor: ChangeDealStageActor
): Promise<any[]> {
  return prisma.salesDocument.findMany({
    where: {
      dealId,
      organizationId: actor.organizationId,
      ...getRecordScopeFilter(actor),
    },
    include: {
      quotation: { select: { id: true, quotationNumber: true } },
      createdBy: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: 'desc' },
  })
}