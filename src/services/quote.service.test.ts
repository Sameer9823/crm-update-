import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  sendEmail: vi.fn(),
  findFirst: vi.fn(),
  update: vi.fn(),
  create: vi.fn(),
  activityCreate: vi.fn(),
  dealEmailCreate: vi.fn(),
  logAudit: vi.fn(),
  generateQuotePDF: vi.fn(),
  organizationFindUnique: vi.fn(),
  billingBranchFindFirst: vi.fn(),
  termsTemplateFindFirst: vi.fn(),
  dealFindUnique: vi.fn(),
  quotationFindUnique: vi.fn(),
  quotationItemDeleteMany: vi.fn(),
  quotationItemCreateMany: vi.fn(),
  productFindFirst: vi.fn(),
}))

vi.mock('@/lib/db', () => ({
  prisma: {
    quotation: { findFirst: mocks.findFirst, update: mocks.update, findUnique: mocks.quotationFindUnique },
    quotationItem: { deleteMany: mocks.quotationItemDeleteMany, createMany: mocks.quotationItemCreateMany },
    product: { findFirst: mocks.productFindFirst },
    activity: { create: mocks.activityCreate },
    dealEmail: { create: mocks.dealEmailCreate },
    organization: { findUnique: mocks.organizationFindUnique },
    billingBranch: { findFirst: mocks.billingBranchFindFirst },
    termsTemplate: { findFirst: mocks.termsTemplateFindFirst },
    deal: { findUnique: mocks.dealFindUnique },
    $transaction: vi.fn(async (callback: any) => callback({
      quotation: { update: mocks.update },
      quotationItem: { deleteMany: mocks.quotationItemDeleteMany, createMany: mocks.quotationItemCreateMany },
      activity: { create: mocks.activityCreate },
      dealEmail: { create: mocks.dealEmailCreate },
    })),
  },
}))

vi.mock('@/lib/email', () => ({ sendEmail: mocks.sendEmail }))

vi.mock('@/lib/audit-log', () => ({
  logAudit: mocks.logAudit,
}))

vi.mock('@/lib/quote-pdf', () => ({
  generateQuotePDF: mocks.generateQuotePDF,
}))

vi.mock('@/services/notification.service', () => ({
  createNotification: vi.fn(),
}))

import { sendQuotationMail, updateQuotation } from '@/services/quote.service'

const baseTime = new Date('2026-12-25T10:00:00.000Z')

function makeQuotation(overrides: Record<string, any> = {}) {
  return {
    id: 'quote-1',
    quotationNumber: 'QT-000123',
    customerName: 'Acme',
    customerLocation: 'Mumbai',
    contactName: 'John',
    contactEmail: 'john@acme.com',
    salespersonName: 'Sales',
    quotationDate: new Date('2026-12-01'),
    validityDate: new Date('2026-12-31'),
    deliveryDate: new Date('2026-12-20'),
    subtotal: 1000,
    gstAmount: 180,
    totalAmount: 1180,
    isInterState: false,
    status: 'REQUESTED',
    items: [
      {
        id: 'item-1',
        productId: null,
        productName: 'Widget',
        hsnCode: '1234',
        quantity: 2,
        unit: 'pcs',
        unitPrice: 500,
        gstRate: 18,
        taxableAmount: 1000,
        gstAmount: 180,
        totalAmount: 1180,
      },
    ],
    organizationId: 'org-1',
    createdById: 'user-1',
    dealId: 'deal-1',
    organization: { name: 'Kawman ExAct', gstin: '07AAACA1234A1Z5' },
    billingBranch: null,
    termsSnapshot: null,
    ...overrides,
  }
}

const actor = {
  id: 'user-3',
  name: 'Admin',
  email: 'admin@example.com',
  organizationId: 'org-1',
  roles: ['ADMIN'],
}

describe('sendQuotationMail client send flow', () => {
  beforeEach(() => {
    mocks.findFirst.mockReset()
    mocks.update.mockReset()
    mocks.sendEmail.mockReset()
    mocks.generateQuotePDF.mockReset()
    mocks.activityCreate.mockReset()
    mocks.dealEmailCreate.mockReset()
    mocks.logAudit.mockReset()

    mocks.organizationFindUnique.mockReset()
    mocks.billingBranchFindFirst.mockReset()
    mocks.termsTemplateFindFirst.mockReset()
    mocks.dealFindUnique.mockReset()
    mocks.quotationFindUnique.mockReset()
    mocks.quotationItemDeleteMany.mockReset()
    mocks.quotationItemCreateMany.mockReset()

    mocks.update.mockResolvedValue({})
    mocks.sendEmail.mockResolvedValue({ delivered: true })
    mocks.generateQuotePDF.mockResolvedValue(new Uint8Array([1, 2, 3, 4]))
    mocks.organizationFindUnique.mockResolvedValue({ name: 'Kawman ExAct', gstin: null })
    mocks.billingBranchFindFirst.mockResolvedValue(null)
    mocks.termsTemplateFindFirst.mockResolvedValue(null)
    mocks.dealFindUnique.mockResolvedValue({ company: { state: 'Maharashtra', gstin: null, country: 'India' } })
    mocks.quotationFindUnique.mockResolvedValue(makeQuotation({ status: 'REQUESTED' }))
    mocks.quotationItemDeleteMany.mockResolvedValue({ count: 1 })
    mocks.quotationItemCreateMany.mockResolvedValue({ count: 1 })
  })

  it('blocks client mail when quotation is not APPROVED', async () => {
    mocks.findFirst.mockResolvedValue(makeQuotation({ status: 'REQUESTED' }))

    await expect(sendQuotationMail('quote-1', actor, 'john@acme.com'))
      .rejects.toThrow('only be sent to client after it is approved')

    expect(mocks.sendEmail).not.toHaveBeenCalled()
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('blocks client mail when quotation is REJECTED', async () => {
    mocks.findFirst.mockResolvedValue(makeQuotation({ status: 'REJECTED' }))

    await expect(sendQuotationMail('quote-1', actor, 'john@acme.com'))
      .rejects.toThrow('only be sent to client after it is approved')

    expect(mocks.sendEmail).not.toHaveBeenCalled()
  })

  it('blocks client mail when quotation is DRAFT', async () => {
    mocks.findFirst.mockResolvedValue(makeQuotation({ status: 'DRAFT' }))

    await expect(sendQuotationMail('quote-1', actor, 'john@acme.com'))
      .rejects.toThrow('only be sent to client after it is approved')

    expect(mocks.sendEmail).not.toHaveBeenCalled()
  })

  it('sends client mail with PDF attachment when APPROVED', async () => {
    mocks.findFirst.mockResolvedValue(makeQuotation({ status: 'APPROVED' }))

    await sendQuotationMail('quote-1', actor, 'john@acme.com', [], 'Quotation QT-000123', 'Please review')

    expect(mocks.generateQuotePDF).toHaveBeenCalledTimes(1)
    expect(mocks.sendEmail).toHaveBeenCalledTimes(1)
    const mail = mocks.sendEmail.mock.calls[0][0]
    expect(mail.to).toBe('john@acme.com')
    expect(mail.replyTo).toBe('admin@example.com')
    expect(mail.subject).toBe('Quotation QT-000123')
    expect(mail.attachments).toHaveLength(1)
    expect(mail.attachments[0].filename).toContain('.pdf')
    expect(mail.attachments[0].contentType).toBe('application/pdf')
    expect(mail.html).toContain('QT-000123')
    expect(mail.html).toContain('Acme')

    const update = mocks.update.mock.calls[0][0]
    expect(update.data.sentAt).toBeInstanceOf(Date)
  })

  it('does not set sentAt when email delivery fails', async () => {
    mocks.findFirst.mockResolvedValue(makeQuotation({ status: 'APPROVED' }))
    mocks.sendEmail.mockResolvedValue({ delivered: false })

    await expect(sendQuotationMail('quote-1', actor, 'john@acme.com'))
      .rejects.toThrow('could not be sent')

    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('uses contact email when toEmail is not provided', async () => {
    mocks.findFirst.mockResolvedValue(makeQuotation({ status: 'APPROVED' }))

    await sendQuotationMail('quote-1', actor)

    const mail = mocks.sendEmail.mock.calls[0][0]
    expect(mail.to).toBe('john@acme.com')
  })

  it('escapes values in email HTML', async () => {
    mocks.findFirst.mockResolvedValue(makeQuotation({
      status: 'APPROVED',
      customerName: 'Acme <script>alert("xss")</script>',
      quotationNumber: 'QT-000123',
    }))

    await sendQuotationMail('quote-1', actor, 'john@acme.com')

    const mail = mocks.sendEmail.mock.calls[0][0]
    expect(mail.html).not.toContain('<script>')
    expect(mail.html).toContain('&lt;script&gt;')
  })
})

describe('updateQuotation approval link cancellation', () => {
  beforeEach(() => {
    mocks.findFirst.mockReset()
    mocks.update.mockReset()
    mocks.quotationItemDeleteMany.mockReset()
    mocks.quotationItemCreateMany.mockReset()
    mocks.organizationFindUnique.mockReset()
    mocks.dealFindUnique.mockReset()
    mocks.billingBranchFindFirst.mockReset()
    mocks.termsTemplateFindFirst.mockReset()
    mocks.quotationFindUnique.mockReset()
    mocks.update.mockResolvedValue({})
    mocks.organizationFindUnique.mockResolvedValue({ name: 'Kawman ExAct', gstin: null })
    mocks.dealFindUnique.mockResolvedValue({ company: { state: 'Maharashtra', gstin: null, country: 'India' } })
    mocks.billingBranchFindFirst.mockResolvedValue(null)
    mocks.termsTemplateFindFirst.mockResolvedValue(null)
    mocks.quotationFindUnique.mockResolvedValue(makeQuotation({ status: 'REQUESTED' }))
    mocks.quotationItemDeleteMany.mockResolvedValue({ count: 1 })
    mocks.quotationItemCreateMany.mockResolvedValue({ count: 1 })
    mocks.productFindFirst.mockReset()
    mocks.productFindFirst.mockResolvedValue({ id: 'prod-1', isActive: true })
  })

  const liveApproval = {
    approvalTokenHash: 'token-hash',
    approvalTokenExpiresAt: new Date('2026-12-30T00:00:00Z'),
    approvalSentAt: new Date('2026-12-20T00:00:00Z'),
    approverEmail: 'manager@example.com',
    approvalFromEmail: 'salesperson@example.com',
  }

  it('cancels the approval link when line items or prices change', async () => {
    mocks.findFirst.mockResolvedValue(makeQuotation({ status: 'REQUESTED', ...liveApproval }))

    await updateQuotation('quote-1', {
      items: [
        { productId: 'prod-1', productName: 'New Widget', quantity: 3, unit: 'pcs', unitPrice: 700, gstRate: 18 },
      ],
    }, actor)

    const data = mocks.update.mock.calls[0][0].data
    expect(data.approvalTokenHash).toBeNull()
    expect(data.approvalTokenExpiresAt).toBeNull()
    expect(data.approvalSentAt).toBeNull()
    expect(data.approverEmail).toBeNull()
    expect(data.approvalFromEmail).toBeNull()
    expect(mocks.quotationItemDeleteMany).toHaveBeenCalledWith({ where: { quotationId: 'quote-1' } })
    expect(mocks.quotationItemCreateMany).toHaveBeenCalledTimes(1)
  })

  it('allows an unchanged legacy free-text line on update', async () => {
    mocks.findFirst.mockResolvedValue(makeQuotation({ status: 'REQUESTED' }))

    await updateQuotation('quote-1', {
      items: [
        { id: 'item-1', productId: undefined, productName: 'Widget', quantity: 2, unit: 'pcs', unitPrice: 500, gstRate: 18 },
      ],
    }, actor)

    expect(mocks.update).toHaveBeenCalled()
  })

  it('rejects a new free-text line on update', async () => {
    mocks.findFirst.mockResolvedValue(makeQuotation({ status: 'REQUESTED' }))

    await expect(updateQuotation('quote-1', {
      items: [
        { id: 'item-1', productId: undefined, productName: 'Widget', quantity: 2, unit: 'pcs', unitPrice: 500, gstRate: 18 },
        { productId: undefined, productName: 'Brand New Free Text', quantity: 1, unit: 'pcs', unitPrice: 10, gstRate: 18 },
      ],
    }, actor)).rejects.toThrow('Product is required for every line')
  })

  it('rejects changing a line to an inactive product on update', async () => {
    mocks.findFirst.mockResolvedValue(makeQuotation({ status: 'REQUESTED' }))
    mocks.productFindFirst.mockResolvedValue(null)

    await expect(updateQuotation('quote-1', {
      items: [
        { id: 'item-1', productId: 'inactive', productName: 'Widget', quantity: 2, unit: 'pcs', unitPrice: 500, gstRate: 18 },
      ],
    }, actor)).rejects.toThrow('Product inactive not found or is inactive')
  })

  it('cancels the approval link on any other edit', async () => {
    mocks.findFirst.mockResolvedValue(makeQuotation({ status: 'REQUESTED', ...liveApproval }))

    await updateQuotation('quote-1', { customerName: 'Updated Customer' }, actor)

    const data = mocks.update.mock.calls[0][0].data
    expect(data.approvalTokenHash).toBeNull()
    expect(data.approvalSentAt).toBeNull()
    expect(data.approverEmail).toBeNull()
  })
})
