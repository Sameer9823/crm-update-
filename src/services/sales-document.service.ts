import 'server-only'
import { prisma } from '@/lib/db'
import { requireApiSession } from '@/lib/session'
import { PERMISSIONS } from '@/lib/permissions-data'
import { changeDealStage, type ChangeDealStageActor } from '@/services/deal-stage.service'
import { createNotification } from '@/services/notification.service'
import { logAudit } from '@/lib/audit-log'
import { ownerScopeWhere } from '@/lib/record-scope-helpers'
import { toMoney, type Money } from '@/lib/sales-money'
import type { Prisma } from '@/generated/prisma'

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
  supplierGroup: string | null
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

function getRecordScopeFilter(user: { roles?: string[]; departmentId?: string | null; id: string }): Prisma.DealWhereInput {
  return ownerScopeWhere(user as any)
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
  seq: number
): Promise<{ document: any; items: any[] }> {
  const number = formatNumber(seq, type)

  const deal = await prisma.deal.findFirst({
    where: { id: quotation.dealId, organizationId: actor.organizationId },
    select: { id: true, name: true, stage: true, value: true }
  })

  if (!deal) throw new Error('Deal not found')

  const document = await prisma.salesDocument.create({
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

  const items = await prisma.salesDocumentItem.createMany({
    data: quotation.items.map((item: any, index: number) => ({
      salesDocumentId: document.id,
      productId: item.productId ?? null,
      productName: item.productName,
      supplierGroup: item.supplierGroup ?? null,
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
      deal: { select: { id: true, name: true, stage: true, value: true } },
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

  const maxSeq = await prisma.salesDocument.aggregate({
    where: { organizationId: session.user.organizationId },
    _max: { seq: true },
  })
  const nextSeq = (maxSeq._max.seq ?? 0) + 1

  const result = await prisma.$transaction(async (tx) => {
    const { document } = await copyQuoteToSalesDocument(quotation, input.type, input, actor, nextSeq)

    if (deal.stage !== 'WON') {
      const stageResult = await changeDealStage({
        dealId: deal.id,
        toStage: 'WON',
        reason: `Marked Won via ${input.type === 'SALES_ORDER' ? 'Sales Order' : 'Proforma Invoice'} ${document.number}`,
        actor,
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
          description: `Deal value changed from ${deal.value.toLocaleString('en-IN')} to ${document.taxableTotal.toNumber().toLocaleString('en-IN')} by ${document.number}`,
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
        deal: { select: { id: true, name: true, stage: true, value: true } },
        quotation: { select: { id: true, quotationNumber: true, status: true } },
        createdBy: { select: { id: true, name: true } },
        cancelledBy: { select: { id: true, name: true } },
        billingBranch: { select: { id: true, name: true } },
      },
    })

    return fullDocument!
  })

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
): Promise<{ success: boolean; error?: string }> {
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
    attachments: [{ filename: `${doc.number}.pdf`, content: pdfBuffer, contentType: 'application/pdf' }],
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

  return { success: true }
}

async function generateSalesDocumentPDF(doc: any): Promise<Uint8Array> {
  const { jsPDF } = await import('jspdf')
  const autoTable = (await import('jspdf-autotable')).default

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const pageWidth = pdf.internal.pageSize.getWidth()
  const margin = 15
  let y = margin

  const primaryColor: [number, number, number] = [101, 67, 33]
  const textColor: [number, number, number] = [51, 51, 51]
  const lightTextColor: [number, number, number] = [102, 102, 102]
  const borderColor: [number, number, number] = [200, 200, 200]

  const addText = (text: string, x: number, y: number, options?: { size?: number; color?: [number, number, number]; bold?: boolean; align?: 'left' | 'center' | 'right' }) => {
    pdf.setFontSize(options?.size ?? 10)
    pdf.setTextColor(...(options?.color ?? textColor))
    pdf.setFont('helvetica', options?.bold ? 'bold' : 'normal')
    pdf.text(text, x, y, { align: options?.align ?? 'left' })
  }

  const drawLine = (y: number, color: [number, number, number] = borderColor) => {
    pdf.setDrawColor(...color)
    pdf.setLineWidth(0.3)
    pdf.line(margin, y, pageWidth - margin, y)
  }

  const formatCurrency = (amount: Prisma.Decimal | number) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(Number(amount))
  }

  const formatDate = (date: Date | string) => {
    return new Date(date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
  }

  const escapeText = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;')

  // Header
  addText(doc.type === 'SALES_ORDER' ? 'SALES ORDER' : 'PROFORMA INVOICE', pageWidth - margin, y + 8, { align: 'right', size: 16, color: primaryColor, bold: true })
  y += 20

  // Document number and dates
  addText(`${doc.type === 'SALES_ORDER' ? 'SO' : 'PI'} No: ${doc.number}`, pageWidth - margin, y, { align: 'right', size: 9 })
  y += 5
  addText(`Date: ${formatDate(doc.docDate)}`, pageWidth - margin, y, { align: 'right', size: 9 })
  y += 5
  if (doc.customerPoNumber) {
    addText(`Customer PO: ${doc.customerPoNumber}`, pageWidth - margin, y, { align: 'right', size: 9 })
    y += 5
  }
  if (doc.customerPoDate) {
    addText(`PO Date: ${formatDate(doc.customerPoDate)}`, pageWidth - margin, y, { align: 'right', size: 9 })
    y += 5
  }
  if (doc.expectedDeliveryDate) {
    addText(`Delivery Date: ${formatDate(doc.expectedDeliveryDate)}`, pageWidth - margin, y, { align: 'right', size: 9 })
    y += 5
  }
  if (doc.dueDate) {
    addText(`Due Date: ${formatDate(doc.dueDate)}`, pageWidth - margin, y, { align: 'right', size: 9 })
    y += 5
  }

  y += 5
  drawLine(y, primaryColor)
  y += 5

  // Customer block
  addText('BILL TO', margin, y, { size: 11, color: primaryColor, bold: true })
  y += 7
  addText(escapeText(doc.customerName), margin, y, { size: 10, bold: true })
  y += 5
  if (doc.customerGstin) {
    addText(`GSTIN: ${escapeText(doc.customerGstin)}`, margin, y)
    y += 5
  }
  if (doc.customerAddress) {
    addText(`Address: ${escapeText(doc.customerAddress)}`, margin, y)
    y += 5
  }
  if (doc.customerState) {
    addText(`State: ${escapeText(doc.customerState)}`, margin, y)
    y += 5
  }

  y += 5
  drawLine(y)
  y += 5

  // Reference
  addText('REFERENCE', margin, y, { size: 11, color: primaryColor, bold: true })
  y += 7
  if (doc.deal?.name) {
    addText(`Deal: ${escapeText(doc.deal.name)}`, margin, y)
    y += 5
  }
  if (doc.quotation?.quotationNumber) {
    addText(`From Quotation: ${escapeText(doc.quotation.quotationNumber)}`, margin, y)
    y += 5
  }
  if (doc.paymentTerms) {
    addText(`Payment Terms: ${escapeText(doc.paymentTerms)}`, margin, y)
    y += 5
  }
  if (doc.freightLabel) {
    addText(`Freight: ${escapeText(doc.freightLabel)}`, margin, y)
    y += 5
  }

  y += 5
  drawLine(y)
  y += 5

  // Items table
  const tableData = doc.items.map((item: any, index: number) => [
    (index + 1).toString(),
    escapeText(item.productName),
    escapeText(item.hsnCode ?? '—'),
    Number(item.quantity).toLocaleString('en-IN', { minimumFractionDigits: 3, maximumFractionDigits: 3 }),
    escapeText(item.uom),
    formatCurrency(item.unitPrice),
    `${item.gstRate}%`,
    formatCurrency(item.taxableAmount),
    formatCurrency(item.gstAmount),
    formatCurrency(item.totalAmount),
  ])

  autoTable(pdf, {
    startY: y,
    head: [['SNo', 'Product', 'HSN/SAC', 'Qty', 'UOM', 'Rate', 'GST%', 'Taxable', 'GST Amt', 'Amount']],
    body: tableData,
    theme: 'striped',
    headStyles: { fillColor: primaryColor, textColor: [255, 255, 255], fontSize: 8, fontStyle: 'bold', halign: 'center' },
    bodyStyles: { fontSize: 7.5, textColor: textColor, halign: 'center', cellPadding: 2 },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      1: { cellWidth: 35, halign: 'left' },
      2: { cellWidth: 20, halign: 'center' },
      3: { cellWidth: 15, halign: 'center' },
      4: { cellWidth: 15, halign: 'center' },
      5: { cellWidth: 20, halign: 'right' },
      6: { cellWidth: 15, halign: 'center' },
      7: { cellWidth: 22, halign: 'right' },
      8: { cellWidth: 22, halign: 'right' },
      9: { cellWidth: 22, halign: 'right' },
    },
    margin: { left: margin, right: margin },
    tableLineColor: borderColor,
    tableLineWidth: 0.2,
  })

  y = (pdf as any).lastAutoTable.finalY + 10

  // Totals
  const rightX = pageWidth - margin
  const labelX = rightX - 60

  addText('Taxable Total', labelX, y, { align: 'right' })
  addText(formatCurrency(doc.taxableTotal), rightX, y, { align: 'right' })
  y += 6

  if (doc.isInterState) {
    addText('IGST', labelX, y, { align: 'right' })
    addText(formatCurrency(doc.gstTotal), rightX, y, { align: 'right' })
    y += 6
  } else {
    const halfGst = Number(doc.gstTotal) / 2
    const cgst = Math.floor(halfGst * 100) / 100
    const sgst = Number(doc.gstTotal.toFixed(2)) - cgst
    addText('CGST', labelX, y, { align: 'right' })
    addText(formatCurrency(cgst), rightX, y, { align: 'right' })
    y += 6
    addText('SGST', labelX, y, { align: 'right' })
    addText(formatCurrency(sgst), rightX, y, { align: 'right' })
    y += 6
  }

  if (doc.freightLabel) {
    addText('Freight', labelX, y, { align: 'right' })
    addText(escapeText(doc.freightLabel), rightX, y, { align: 'right' })
    y += 6
  }

  drawLine(y - 2, primaryColor)
  y += 4

  addText('GRAND TOTAL', labelX, y, { align: 'right', size: 12, bold: true, color: primaryColor })
  addText(formatCurrency(doc.grandTotal), rightX, y, { align: 'right', size: 12, bold: true, color: primaryColor })
  y += 12

  // Terms
  if (doc.termsSnapshot) {
    drawLine(y, primaryColor)
    y += 5
    addText('TERMS AND CONDITIONS', margin, y, { size: 11, color: primaryColor, bold: true })
    y += 7
    const termsLines = doc.termsSnapshot.split('\n')
    for (const line of termsLines) {
      if (line.trim()) {
        const splitLines = pdf.splitTextToSize(line.trim(), pageWidth - 2 * margin - 10)
        for (const splitLine of splitLines) {
          if (y > pdf.internal.pageSize.getHeight() - 20) {
            pdf.addPage()
            y = margin
          }
          addText(splitLine, margin + 5, y, { size: 9 })
          y += 5
        }
      }
    }
    y += 5
    drawLine(y, primaryColor)
    y += 5
  }

  // Footer
  const pageCount = pdf.getNumberOfPages()
  for (let i = 1; i <= pageCount; i++) {
    pdf.setPage(i)
    pdf.setFontSize(7)
    pdf.setTextColor(...lightTextColor)
    pdf.text('This is a digitally generated document', pageWidth / 2, pdf.internal.pageSize.getHeight() - 10, { align: 'center' })
  }

  return new Uint8Array(pdf.output('arraybuffer'))
}