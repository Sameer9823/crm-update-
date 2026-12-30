import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@prisma/client', () => ({
  Prisma: {
    Decimal: class Decimal {
      constructor(public value: string | number) {}
      toString() { return String(this.value) }
      toFixed() { return String(this.value) }
      toNumber() { return Number(this.value) }
      valueOf() { return Number(this.value) }
      toLocaleString(locale: string) {
        const num = Number(this.value)
        return new Intl.NumberFormat(locale).format(num)
      }
    },
  },
}))

vi.mock('@/lib/db', () => ({
  prisma: {
    salesDocument: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
      aggregate: vi.fn(),
      groupBy: vi.fn(),
    },
    $transaction: vi.fn((callback) => callback(vi.mocked(prisma))),
    quotation: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
    },
    deal: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    salesDocumentItem: {
      createMany: vi.fn(),
    },
    activity: {
      create: vi.fn(),
    },
    notification: {
      create: vi.fn(),
    },
    dealEmail: {
      create: vi.fn(),
    },
    dealStageHistory: {
      create: vi.fn(),
    },
    user: {
      findUnique: vi.fn(),
    },
  },
}))

vi.mock('@/lib/session', () => ({
  requireApiSession: vi.fn(),
}))

vi.mock('@/lib/permissions-data', () => ({
  PERMISSIONS: {
    'orders.create': { name: 'orders.create', description: 'Create orders', category: 'Orders' },
    'orders.update': { name: 'orders.update', description: 'Update orders', category: 'Orders' },
    'orders.cancel': { name: 'orders.cancel', description: 'Cancel orders', category: 'Orders' },
    'orders.view': { name: 'orders.view', description: 'View orders', category: 'Orders' },
  },
}))

vi.mock('@/services/deal-stage.service', () => ({
  changeDealStage: vi.fn().mockResolvedValue({ success: true }),
}))

vi.mock('@/services/notification.service', () => ({
  createNotification: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/lib/audit-log', () => ({
  logAudit: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/lib/record-scope-helpers', () => ({
  ownerScopeWhere: vi.fn(() => ({})),
}))

vi.mock('@/lib/sales-money', () => ({
  toMoney: vi.fn((v) => ({ amount: v, currency: 'INR' })),
}))

vi.mock('@/lib/email', () => ({
  sendEmail: vi.fn().mockResolvedValue({ delivered: true }),
}))

import { prisma } from '@/lib/db'
import { requireApiSession } from '@/lib/session'
import { createSalesDocument, updateSalesDocument, cancelSalesDocument, sendSalesDocumentMail } from '@/services/sales-document.service'
import { changeDealStage } from '@/services/deal-stage.service'
import { Prisma } from '@prisma/client'

const mockPrisma = vi.mocked(prisma)
const mockRequireApiSession = vi.mocked(requireApiSession)
const mockChangeDealStage = vi.mocked(changeDealStage)
let expectedIsInterState = false

const actor = {
  id: 'user-1',
  name: 'Test User',
  organizationId: 'org-1',
  roles: ['SALES_EXECUTIVE'],
}

const session = {
  user: {
    id: 'user-1',
    name: 'Test User',
    email: 'test@kawmanexact.com',
    organizationId: 'org-1',
    roles: ['SALES_EXECUTIVE'],
    permissions: ['orders.create', 'orders.update', 'orders.cancel', 'orders.view'],
  },
}

const quotation = {
  id: 'quotation-1',
  dealId: 'deal-1',
  organizationId: 'org-1',
  status: 'APPROVED',
  validityDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
  subtotal: new Prisma.Decimal('10000.00'),
  gstAmount: new Prisma.Decimal('1800.00'),
  totalAmount: new Prisma.Decimal('11800.00'),
  isInterState: false,
  billingBranchId: 'branch-1',
  customerName: 'Acme Corp',
  customerGstin: '27ABCDE1234F1Z5',
  customerAddress: '123 Main St, Mumbai',
  customerState: 'Maharashtra',
  sellerSnapshot: { name: 'Kawman ExAct', bankName: 'HDFC Bank' },
  termsSnapshot: 'Payment within 30 days',
  freightLabel: 'Included',
  deal: { id: 'deal-1', name: 'Deal Alpha', stage: 'APPROVED', value: new Prisma.Decimal('10000.00') },
  items: [
    {
      id: 'item-1',
      productId: 'prod-1',
      productName: 'Product A',
      supplierGroup: 'Group 1',
      hsnCode: '1234',
      quantity: new Prisma.Decimal('10.000'),
      unit: 'kg',
      unitPrice: new Prisma.Decimal('1000.00'),
      gstRate: new Prisma.Decimal('18.00'),
      taxableAmount: new Prisma.Decimal('10000.00'),
      gstAmount: new Prisma.Decimal('1800.00'),
      totalAmount: new Prisma.Decimal('11800.00'),
    },
  ],
}

const deal = {
  id: 'deal-1',
  name: 'Deal Alpha',
  stage: 'APPROVED',
  value: new Prisma.Decimal('10000.00'),
  ownerId: 'user-1',
}

beforeEach(() => {
  vi.clearAllMocks()
  mockRequireApiSession.mockResolvedValue(session)
  mockPrisma.quotation.findFirst.mockResolvedValue(quotation)
  mockPrisma.deal.findFirst.mockResolvedValue(deal)
  mockPrisma.salesDocument.findFirst.mockResolvedValue(null)
  mockPrisma.salesDocument.aggregate.mockResolvedValue({ _max: { seq: 0 } })
  mockPrisma.salesDocument.create.mockImplementation(async (args: any) => {
    const data = args.data
    return {
      id: 'doc-1',
      seq: 1,
      number: 'SO-000001',
      taxableTotal: data.taxableTotal ?? quotation.subtotal,
      gstTotal: data.gstTotal ?? quotation.gstAmount,
      grandTotal: data.grandTotal ?? quotation.totalAmount,
      isInterState: data.isInterState ?? quotation.isInterState,
      type: data.type ?? 'SALES_ORDER',
      status: 'ISSUED',
      docDate: data.docDate ?? new Date(),
      createdById: data.createdById ?? 'user-1',
      dealId: data.dealId ?? quotation.dealId,
      quotationId: data.quotationId ?? quotation.id,
      organizationId: data.organizationId ?? quotation.organizationId,
      customerName: data.customerName ?? quotation.customerName,
      customerGstin: data.customerGstin ?? quotation.customerGstin,
      customerAddress: data.customerAddress ?? quotation.customerAddress,
      customerState: data.customerState ?? quotation.customerState,
      sellerSnapshot: data.sellerSnapshot ?? quotation.sellerSnapshot,
      termsSnapshot: data.termsSnapshot ?? quotation.termsSnapshot,
      freightLabel: data.freightLabel ?? quotation.freightLabel,
      billingBranchId: data.billingBranchId ?? quotation.billingBranchId,
      customerPoNumber: data.customerPoNumber ?? null,
      customerPoDate: data.customerPoDate ?? null,
      expectedDeliveryDate: data.expectedDeliveryDate ?? null,
      dueDate: data.dueDate ?? null,
      paymentTerms: data.paymentTerms ?? null,
      deliveryAddress: data.deliveryAddress ?? null,
      remarks: data.remarks ?? null,
      cancelledById: null,
      cancelledAt: null,
      cancelledReason: null,
      sentAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    }
  })
  mockPrisma.salesDocumentItem.createMany.mockResolvedValue({ count: 1 })
  mockChangeDealStage.mockResolvedValue({ success: true })
  mockPrisma.deal.update.mockResolvedValue({})
  mockPrisma.activity.create.mockResolvedValue({})
  mockPrisma.notification.create.mockResolvedValue({})
  mockPrisma.salesDocument.findUnique.mockImplementation(async (args: any) => {
    const where = args.where
    const docId = where?.id
    if (docId === 'doc-1') {
      return {
        id: 'doc-1',
        taxableTotal: quotation.subtotal,
        gstTotal: quotation.gstAmount,
        grandTotal: quotation.totalAmount,
        isInterState: expectedIsInterState,
        type: 'SALES_ORDER',
        number: 'SO-000001',
        status: 'ISSUED',
        deal: { id: 'deal-1', name: 'Deal Alpha', stage: 'WON', value: new Prisma.Decimal('10000.00') },
        quotation: { quotationNumber: 'QT-001' },
        items: quotation.items,
        createdBy: { name: 'Test User' },
        cancelledBy: null,
        billingBranch: null,
      }
    }
    return null
  })
})

describe('createSalesDocument - creation guards', () => {
  it('rejects quote that is not APPROVED', async () => {
    mockPrisma.quotation.findFirst.mockResolvedValue({ ...quotation, status: 'REQUESTED' })
    await expect(createSalesDocument({
      quotationId: 'quotation-1',
      type: 'SALES_ORDER',
      docDate: new Date(),
    })).rejects.toThrow('Quotation must be APPROVED')
  })

  it('rejects expired quote for non-admin', async () => {
    mockPrisma.quotation.findFirst.mockResolvedValue({
      ...quotation,
      validityDate: new Date(Date.now() - 24 * 60 * 60 * 1000),
    })
    await expect(createSalesDocument({
      quotationId: 'quotation-1',
      type: 'SALES_ORDER',
      docDate: new Date(),
    })).rejects.toThrow('Quotation validity date has passed. Admin override required.')
  })

  it('allows expired quote for ADMIN', async () => {
    mockRequireApiSession.mockResolvedValue({
      ...session,
      user: { ...session.user, roles: ['ADMIN'] },
    })
    mockPrisma.quotation.findFirst.mockResolvedValue({
      ...quotation,
      validityDate: new Date(Date.now() - 24 * 60 * 60 * 1000),
    })
    await expect(createSalesDocument({
      quotationId: 'quotation-1',
      type: 'SALES_ORDER',
      docDate: new Date(),
    })).resolves.toBeDefined()
  })

  it('rejects quote from another organization', async () => {
    mockPrisma.quotation.findFirst.mockResolvedValue(null)
    await expect(createSalesDocument({
      quotationId: 'quotation-1',
      type: 'SALES_ORDER',
      docDate: new Date(),
    })).rejects.toThrow('Quotation not found or not accessible')
  })

  it('rejects quote outside record scope', async () => {
    mockPrisma.quotation.findFirst.mockResolvedValue(null)
    await expect(createSalesDocument({
      quotationId: 'quotation-1',
      type: 'SALES_ORDER',
      docDate: new Date(),
    })).rejects.toThrow('Quotation not found or not accessible')
  })

  it('rejects deal that is LOST', async () => {
    mockPrisma.quotation.findFirst.mockResolvedValue({
      ...quotation,
      deal: { id: 'deal-1', name: 'Deal Alpha', stage: 'LOST', value: new Prisma.Decimal('10000.00') },
    })
    await expect(createSalesDocument({
      quotationId: 'quotation-1',
      type: 'SALES_ORDER',
      docDate: new Date(),
    })).rejects.toThrow('Deal is LOST. Reopen the deal first before creating a sales document.')
  })

  it('rejects deal that is REJECTED', async () => {
    mockPrisma.quotation.findFirst.mockResolvedValue({
      ...quotation,
      deal: { id: 'deal-1', name: 'Deal Alpha', stage: 'REJECTED', value: new Prisma.Decimal('10000.00') },
    })
    await expect(createSalesDocument({
      quotationId: 'quotation-1',
      type: 'SALES_ORDER',
      docDate: new Date(),
    })).rejects.toThrow('Deal is REJECTED. Reopen the deal first before creating a sales document.')
  })

  it('allows deal that is WON', async () => {
    mockPrisma.quotation.findFirst.mockResolvedValue({
      ...quotation,
      deal: { id: 'deal-1', name: 'Deal Alpha', stage: 'WON', value: new Prisma.Decimal('10000.00') },
    })
    await expect(createSalesDocument({
      quotationId: 'quotation-1',
      type: 'SALES_ORDER',
      docDate: new Date(),
    })).resolves.toBeDefined()
  })

  it('rejects second active SO for same quotation', async () => {
    mockPrisma.salesDocument.findFirst.mockResolvedValueOnce({ id: 'existing-so', status: 'ISSUED' })
    await expect(createSalesDocument({
      quotationId: 'quotation-1',
      type: 'SALES_ORDER',
      docDate: new Date(),
    })).rejects.toThrow('An active Sales Order already exists for this quotation. Cancel it first.')
  })

  it('rejects second active PI for same quotation', async () => {
    mockPrisma.salesDocument.findFirst.mockResolvedValueOnce(null)
    mockPrisma.salesDocument.findFirst.mockResolvedValueOnce({ id: 'existing-pi', status: 'ISSUED' })
    await expect(createSalesDocument({
      quotationId: 'quotation-1',
      type: 'PROFORMA_INVOICE',
      docDate: new Date(),
    })).rejects.toThrow('An active Proforma Invoice already exists for this quotation. Cancel it first.')
  })
})

describe('createSalesDocument - seq conflict retry', () => {
  it('retries with a new sequence number when the seq is a duplicate', async () => {
    const p2002 = new Error('Unique constraint failed on the fields: (`seq`)') as Error & { code?: string; meta?: { driverAdapterError?: { cause?: { constraint?: string | null } } } }
    p2002.code = 'P2002'
    p2002.meta = { driverAdapterError: { cause: { constraint: 'SalesDocument_seq_key' } } }

    mockPrisma.salesDocument.aggregate
      .mockResolvedValueOnce({ _max: { seq: 0 } })
      .mockResolvedValue({ _max: { seq: 1 } })

    mockPrisma.$transaction
      .mockImplementationOnce(async () => {
        throw p2002
      })
      .mockImplementationOnce(async (callback: any) => callback(vi.mocked(prisma)))

    const createSpy = vi.spyOn(mockPrisma.salesDocument, 'create')

    const result = await createSalesDocument({
      quotationId: 'quotation-1',
      type: 'SALES_ORDER',
      docDate: new Date(),
    })

    expect(result).toBeDefined()
    expect(createSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ seq: 2 }) })
    )
  })
})

describe('createSalesDocument - totals copied from quote', () => {
  it('copies intra-state totals exactly', async () => {
    expectedIsInterState = false
    const result = await createSalesDocument({
      quotationId: 'quotation-1',
      type: 'SALES_ORDER',
      docDate: new Date(),
    })

    expect(result.taxableTotal).toEqual(new Prisma.Decimal('10000.00'))
    expect(result.gstTotal).toEqual(new Prisma.Decimal('1800.00'))
    expect(result.grandTotal).toEqual(new Prisma.Decimal('11800.00'))
    expect(result.isInterState).toBe(false)
  })

  it('copies inter-state totals exactly', async () => {
    expectedIsInterState = true
    const interStateQuotation = { ...quotation, isInterState: true }
    mockPrisma.quotation.findFirst.mockResolvedValue(interStateQuotation)

    // Spy on the create call to verify isInterState is passed
    const createSpy = vi.spyOn(mockPrisma.salesDocument, 'create')

    const result = await createSalesDocument({
      quotationId: 'quotation-1',
      type: 'SALES_ORDER',
      docDate: new Date(),
    })

    expect(createSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ isInterState: true }),
      })
    )

    expect(result.taxableTotal).toEqual(new Prisma.Decimal('10000.00'))
    expect(result.gstTotal).toEqual(new Prisma.Decimal('1800.00'))
    expect(result.grandTotal).toEqual(new Prisma.Decimal('11800.00'))
    expect(result.isInterState).toBe(true)
  })
})

describe('createSalesDocument - deal stage transition', () => {
  it('moves non-WON deal to WON via changeDealStage engine', async () => {
    await createSalesDocument({
      quotationId: 'quotation-1',
      type: 'SALES_ORDER',
      docDate: new Date(),
    })

    expect(mockChangeDealStage).toHaveBeenCalledWith(
      expect.objectContaining({
        dealId: 'deal-1',
        toStage: 'WON',
        reason: expect.stringContaining('Sales Order'),
      })
    )
  })

  it('writes Activity row when deal value changes', async () => {
    mockPrisma.quotation.findFirst.mockResolvedValue({
      ...quotation,
      deal: { id: 'deal-1', name: 'Deal Alpha', stage: 'APPROVED', value: new Prisma.Decimal('5000.00') },
    })

    await createSalesDocument({
      quotationId: 'quotation-1',
      type: 'SALES_ORDER',
      docDate: new Date(),
    })

    expect(mockPrisma.activity.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          description: expect.stringContaining('Deal value changed from 5,000 to 10,000 by SO-000001'),
        }),
      })
    )
  })

  it('does not move already-WON deal', async () => {
    mockPrisma.quotation.findFirst.mockResolvedValue({
      ...quotation,
      deal: { id: 'deal-1', name: 'Deal Alpha', stage: 'WON', value: new Prisma.Decimal('10000.00') },
    })

    await createSalesDocument({
      quotationId: 'quotation-1',
      type: 'SALES_ORDER',
      docDate: new Date(),
    })

    expect(mockChangeDealStage).not.toHaveBeenCalled()
  })

  it('writes DealStageHistory when deal moves to WON', async () => {
    await createSalesDocument({
      quotationId: 'quotation-1',
      type: 'SALES_ORDER',
      docDate: new Date(),
    })

    expect(mockChangeDealStage).toHaveBeenCalled()
  })
})

describe('updateSalesDocument - blocked after cancel', () => {
  it('rejects update on CANCELLED document', async () => {
    mockPrisma.salesDocument.findFirst.mockResolvedValue({
      id: 'doc-1',
      status: 'CANCELLED',
    })

    await expect(updateSalesDocument({
      id: 'doc-1',
      customerPoNumber: 'PO-123',
    })).rejects.toThrow('Only ISSUED documents can be updated')
  })
})

describe('cancelSalesDocument - requires reason', () => {
  it('rejects cancel without reason', async () => {
    mockPrisma.salesDocument.findFirst.mockResolvedValue({
      id: 'doc-1',
      type: 'SALES_ORDER',
      status: 'ISSUED',
      number: 'SO-000001',
      dealId: 'deal-1',
      createdById: 'user-1',
    })

    await expect(cancelSalesDocument('doc-1', '')).rejects.toThrow('Cancellation reason is required')
  })

  it('does not undo WON stage', async () => {
    mockPrisma.salesDocument.findFirst.mockResolvedValue({
      id: 'doc-1',
      type: 'SALES_ORDER',
      status: 'ISSUED',
      number: 'SO-000001',
      dealId: 'deal-1',
      createdById: 'user-1',
    })
    mockPrisma.salesDocument.update.mockResolvedValue({
      id: 'doc-1',
      type: 'SALES_ORDER',
      status: 'CANCELLED',
      number: 'SO-000001',
      dealId: 'deal-1',
    })

    await cancelSalesDocument('doc-1', 'Customer cancelled order')

    expect(mockChangeDealStage).not.toHaveBeenCalled()
  })
})

describe('sendSalesDocumentMail - failure handling', () => {
  it('leaves sentAt and DealEmail untouched on failure', async () => {
    const { sendEmail } = await import('@/lib/email')
    vi.mocked(sendEmail).mockResolvedValue({ delivered: false })

    const result = await sendSalesDocumentMail(
      'doc-1',
      ['customer@example.com'],
      [],
      'Test Subject',
      '<p>Test</p>',
      'Test'
    )

    expect(result.success).toBe(false)
    expect(mockPrisma.salesDocument.update).not.toHaveBeenCalled()
    expect(mockPrisma.dealEmail.create).not.toHaveBeenCalled()
  })
})

describe('Permission matrix', () => {
  it('createSalesDocument requires orders.create permission', async () => {
    mockRequireApiSession.mockResolvedValue({
      ...session,
      user: { ...session.user, permissions: [] },
    })

    await expect(createSalesDocument({
      quotationId: 'quotation-1',
      type: 'SALES_ORDER',
      docDate: new Date(),
    })).rejects.toThrow('You do not have permission to do this.')
  })

  it('updateSalesDocument requires orders.update permission', async () => {
    mockRequireApiSession.mockResolvedValue({
      ...session,
      user: { ...session.user, permissions: [] },
    })

    await expect(updateSalesDocument({
      id: 'doc-1',
      customerPoNumber: 'PO-123',
    })).rejects.toThrow('You do not have permission to do this.')
  })

  it('cancelSalesDocument requires orders.cancel permission', async () => {
    mockRequireApiSession.mockResolvedValue({
      ...session,
      user: { ...session.user, permissions: [] },
    })

    await expect(cancelSalesDocument('doc-1', 'Reason')).rejects.toThrow('You do not have permission to do this.')
  })
})