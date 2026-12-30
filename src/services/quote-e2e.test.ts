import { createHash } from 'crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  sendEmail: vi.fn(),
  findFirst: vi.fn(),
  findFirstUser: vi.fn(),
  update: vi.fn(),
  updateMany: vi.fn(),
  transaction: vi.fn(),
  advanceDealStage: vi.fn(),
  generateQuotePDF: vi.fn(),
  activityCreate: vi.fn(),
  dealEmailCreate: vi.fn(),
  logAudit: vi.fn(),
  createNotification: vi.fn(),
  userFindUnique: vi.fn(),
  resourceGrantFindMany: vi.fn(),
  auditLogCreate: vi.fn(),
}))

vi.mock('@/lib/db', () => ({
  prisma: {
    quotation: { findFirst: mocks.findFirst, update: mocks.update, updateMany: mocks.updateMany },
    user: { findUnique: mocks.userFindUnique, findFirst: mocks.findFirstUser },
    resourceGrant: { findMany: mocks.resourceGrantFindMany },
    activity: { create: mocks.activityCreate },
    dealEmail: { create: mocks.dealEmailCreate },
    auditLog: { create: mocks.auditLogCreate },
    $transaction: mocks.transaction,
  },
}))

vi.mock('@/lib/email', () => ({ sendEmail: mocks.sendEmail }))
vi.mock('@/lib/audit-log', () => ({ logAudit: mocks.logAudit }))
vi.mock('@/services/notification.service', () => ({ createNotification: mocks.createNotification }))

vi.mock('@/services/deal-stage.service', () => ({
  advanceDealStage: mocks.advanceDealStage,
}))

vi.mock('@/lib/quote-pdf', () => ({
  generateQuotePDF: mocks.generateQuotePDF,
}))

import { sendQuotationMail } from '@/services/quote.service'
import { sendForApproval, decideQuotationApproval } from '@/services/quote-approval.service'

const baseTime = new Date('2026-12-25T10:00:00.000Z')

function makeQuotation(overrides: Record<string, any> = {}) {
  return {
    id: 'quote-1',
    quotationNumber: 'QT-000123',
    organizationId: 'org-1',
    customerName: 'Acme Corp',
    customerLocation: 'Mumbai',
    contactName: 'John Doe',
    contactEmail: 'john@acme.com',
    salespersonName: 'Sales Rep',
    quotationDate: new Date('2026-12-01'),
    validityDate: new Date('2026-12-31'),
    deliveryDate: new Date('2026-12-20'),
    subtotal: 1000,
    gstAmount: 180,
    totalAmount: 1180,
    isInterState: false,
    sellerSnapshot: { name: 'Kawman ExAct', address: '123 MG Road', phone: '+91 22 1234 5678', email: 'sales@kawmanexact.com', gstin: '27ABCDE1234F1Z5' },
    termsSnapshot: 'Net 30',
    rejectedReason: null,
    approvalSentAt: null,
    approvalTokenExpiresAt: null,
    approvalDecisionAt: null,
    approverEmail: null,
    approvalFromEmail: null,
    approvalTokenHash: null,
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
    deal: { id: 'deal-1', name: 'Big deal', owner: { id: 'user-2', name: 'Sales', email: 'sales@example.com' } },
    createdBy: { id: 'user-1', name: 'Sales Rep', email: 'sales@example.com' },
    ...overrides,
  }
}

const actor = {
  id: 'user-3',
  name: 'Admin',
  organizationId: 'org-1',
  email: 'admin@example.com',
  roles: ['ADMIN'],
  permissions: ['quotes.approve', 'quotes.create'],
}

describe('E2E: quotation approval → deal stage advance → client mail flow', () => {
  beforeEach(() => {
    mocks.findFirst.mockReset()
    mocks.update.mockReset()
    mocks.updateMany.mockReset()
    mocks.transaction.mockReset()
    mocks.sendEmail.mockReset()
    mocks.advanceDealStage.mockReset()
    mocks.generateQuotePDF.mockReset()
    mocks.activityCreate.mockReset()
    mocks.dealEmailCreate.mockReset()
    mocks.logAudit.mockReset()
    mocks.createNotification.mockReset()
    mocks.userFindUnique.mockReset()
    mocks.resourceGrantFindMany.mockReset()
    mocks.auditLogCreate.mockReset()

    mocks.update.mockResolvedValue({})
    mocks.sendEmail.mockResolvedValue({ delivered: true })
    mocks.generateQuotePDF.mockResolvedValue(new Uint8Array([37, 80, 68, 70]))
    mocks.activityCreate.mockResolvedValue({})
    mocks.dealEmailCreate.mockResolvedValue({})
    mocks.logAudit.mockResolvedValue(undefined)
    mocks.createNotification.mockResolvedValue(undefined)
    mocks.auditLogCreate.mockResolvedValue({})
    mocks.userFindUnique.mockResolvedValue({
      id: 'user-approver',
      name: 'Manager',
      email: 'manager@example.com',
      status: 'ACTIVE',
      organizationId: 'org-1',
      roles: [{ id: 'role-1', roleId: 'role-1', role: { id: 'role-1', name: 'ADMIN' } }],
    })
    mocks.findFirstUser.mockResolvedValue({
      id: 'user-approver',
      name: 'Manager',
      email: 'manager@example.com',
      status: 'ACTIVE',
      organizationId: 'org-1',
      roles: [{ id: 'role-1', roleId: 'role-1', role: { id: 'role-1', name: 'ADMIN' } }],
    })
    mocks.resourceGrantFindMany.mockResolvedValue([{ roleId: 'role-1', permission: 'quotes.approve' }])
    mocks.transaction.mockImplementation(async (callback: any) => callback({
      quotation: { update: mocks.update, updateMany: mocks.updateMany },
      activity: { create: mocks.activityCreate },
      auditLog: { create: mocks.auditLogCreate },
    }))
  })

  it('full flow: REQUESTED → send for approval → manager approves → deal APPROVED → client mail with PDF', async () => {
    // Step 1: Quotation exists in REQUESTED status
    const quotation = makeQuotation({ status: 'REQUESTED' })
    mocks.findFirst.mockResolvedValue(quotation)

    // Step 2: Send for approval (tokenized mail to manager)
    const sent = await sendForApproval('quote-1', {
      managerEmail: 'manager@example.com',
      note: 'Please review this quotation',
    }, actor)

    expect(sent.success).toBe(true)
    expect(mocks.sendEmail).toHaveBeenCalledTimes(1)
    const approvalMail = mocks.sendEmail.mock.calls[0][0]
    expect(approvalMail.to).toBe('manager@example.com')
    expect(approvalMail.replyTo).toBe('admin@example.com')
    expect(approvalMail.subject).toContain('Approval needed: Quotation QT-000123')

    // Extract the approval token from the HTML
    const tokenMatch = approvalMail.html.match(/\/quotes\/approval\/([A-Za-z0-9_-]+)/)
    expect(tokenMatch).toBeTruthy()
    const token = tokenMatch![1]

    // Verify token hash was stored (not plaintext)
    const updateCalls = mocks.update.mock.calls
    const lastUpdate = updateCalls[updateCalls.length - 1]
    expect(lastUpdate[0].data.approverEmail).toBe('manager@example.com')
    expect(lastUpdate[0].data.approvalFromEmail).toBe('admin@example.com')
    expect(lastUpdate[0].data.approvalTokenHash).toBe(createHash('sha256').update(token).digest('hex'))
    expect(lastUpdate[0].data.approvalTokenHash).not.toBe(token)

    // Step 3: Manager approves via token → deal advances to APPROVED
    mocks.findFirst.mockResolvedValue(makeQuotation({
      status: 'REQUESTED',
      approverEmail: 'manager@example.com',
      approvalTokenHash: createHash('sha256').update(token).digest('hex'),
      approvalTokenExpiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    }))
    mocks.updateMany.mockResolvedValue({ count: 1 })
    mocks.transaction.mockImplementation(async (callback: any) => callback({
      quotation: { update: mocks.update, updateMany: mocks.updateMany },
      deal: { findUnique: mocks.findFirst },
      activity: { create: mocks.activityCreate },
      auditLog: { create: mocks.auditLogCreate },
    }))
    mocks.advanceDealStage.mockResolvedValue({ success: true })

    const decided = await decideQuotationApproval(token, 'approve')
    expect(decided.success).toBe(true)
    expect(decided.status).toBe('APPROVED')

    // Verify deal stage advancement was called
    expect(mocks.advanceDealStage).toHaveBeenCalledWith(expect.objectContaining({
      dealId: 'deal-1',
      toStage: 'APPROVED',
    }))

    // Verify approval notification sent to sender
    const approvalNotification = mocks.sendEmail.mock.calls[mocks.sendEmail.mock.calls.length - 1]
    expect(approvalNotification[0].to).toBe('sales@example.com')
    expect(approvalNotification[0].subject).toContain('Approved: Quotation QT-000123')

    // Step 4: Client mail was BLOCKED before approval
    mocks.sendEmail.mockClear()
    mocks.findFirst.mockResolvedValue(makeQuotation({ status: 'REQUESTED' }))
    await expect(sendQuotationMail('quote-1', actor, 'john@acme.com'))
      .rejects.toThrow('only be sent to client after it is approved')
    expect(mocks.sendEmail).not.toHaveBeenCalled()

    // Step 5: Now that quotation is APPROVED, client mail is allowed
    mocks.sendEmail.mockClear()
    mocks.findFirst.mockResolvedValue(makeQuotation({ status: 'APPROVED' }))

    await sendQuotationMail('quote-1', actor, 'john@acme.com', [], 'Quotation QT-000123', 'Please review')

    // PDF was generated
    expect(mocks.generateQuotePDF).toHaveBeenCalledTimes(1)

    // Email sent with PDF attachment
    expect(mocks.sendEmail).toHaveBeenCalled()
    const clientMail = mocks.sendEmail.mock.calls[mocks.sendEmail.mock.calls.length - 1][0]
    expect(clientMail.to).toBe('john@acme.com')
    expect(clientMail.replyTo).toBe('admin@example.com')
    expect(clientMail.subject).toBe('Quotation QT-000123')
    expect(clientMail.attachments).toHaveLength(1)
    expect(clientMail.attachments[0].filename).toContain('.pdf')
    expect(clientMail.attachments[0].contentType).toBe('application/pdf')
    expect(clientMail.attachments[0].content).toBeInstanceOf(Buffer)

    // sentAt was set on the quotation
    const sentUpdate = mocks.update.mock.calls[mocks.update.mock.calls.length - 1]
    expect(sentUpdate[0].data.sentAt).toBeInstanceOf(Date)
  })

  it('E2E reject flow: REQUESTED → send for approval → manager rejects → deal stays unchanged', async () => {
    // Send for approval
    const quotation = makeQuotation({ status: 'REQUESTED' })
    mocks.findFirst.mockResolvedValue(quotation)

    const sent = await sendForApproval('quote-1', {
      managerEmail: 'manager@example.com',
    }, actor)
    expect(sent.success).toBe(true)

    const tokenMatch = mocks.sendEmail.mock.calls[0][0].html.match(/\/quotes\/approval\/([A-Za-z0-9_-]+)/)
    const token = tokenMatch![1]

    // Manager rejects
    mocks.findFirst.mockResolvedValue(makeQuotation({
      status: 'REQUESTED',
      approverEmail: 'manager@example.com',
      approvalTokenHash: createHash('sha256').update(token).digest('hex'),
      approvalTokenExpiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    }))
    mocks.updateMany.mockResolvedValue({ count: 1 })
    mocks.transaction.mockImplementation(async (callback: any) => callback({
      quotation: { update: mocks.update, updateMany: mocks.updateMany },
      deal: { findUnique: mocks.findFirst },
      activity: { create: mocks.activityCreate },
      auditLog: { create: mocks.auditLogCreate },
    }))

    const decided = await decideQuotationApproval(token, 'reject', 'Price too high')
    expect(decided.success).toBe(true)
    expect(decided.status).toBe('REJECTED')

    // Deal stage was NOT advanced (no advanceDealStage call for reject)
    expect(mocks.advanceDealStage).not.toHaveBeenCalled()

    // Rejection notification sent to sender
    const rejectMail = mocks.sendEmail.mock.calls[mocks.sendEmail.mock.calls.length - 1][0]
    expect(rejectMail.to).toBe('sales@example.com')
    expect(rejectMail.subject).toContain('Rejected: Quotation QT-000123')
    expect(rejectMail.html).toContain('Price too high')

    // Client mail still blocked after rejection
    mocks.sendEmail.mockClear()
    mocks.findFirst.mockResolvedValue(makeQuotation({ status: 'REJECTED' }))
    await expect(sendQuotationMail('quote-1', actor, 'john@acme.com'))
      .rejects.toThrow('only be sent to client after it is approved')
  })

  it('E2E: self-approval blocked — manager email matches actor email', async () => {
    const quotation = makeQuotation({ status: 'REQUESTED' })
    mocks.findFirst.mockResolvedValue(quotation)
    mocks.userFindUnique.mockResolvedValue({
      id: 'user-3',
      name: 'Admin',
      email: 'admin@example.com',
      status: 'ACTIVE',
      organizationId: 'org-1',
      roles: [{ id: 'role-1', roleId: 'role-1', role: { id: 'role-1', name: 'ADMIN' } }],
    })

    const sent = await sendForApproval('quote-1', {
      managerEmail: 'admin@example.com', // same as actor.id
    }, actor)

    expect(sent.success).toBe(false)
    expect(sent.error).toContain('Manager email')
    expect(mocks.sendEmail).not.toHaveBeenCalled()
  })

  it('E2E: creator email cannot be manager', async () => {
    const quotation = makeQuotation({ status: 'REQUESTED' })
    mocks.findFirst.mockResolvedValue(quotation)
    mocks.userFindUnique.mockResolvedValue({
      id: 'user-1',
      name: 'Sales Rep',
      email: 'sales@example.com',
      status: 'ACTIVE',
      organizationId: 'org-1',
      roles: [{ id: 'role-1', roleId: 'role-1', role: { id: 'role-1', name: 'ADMIN' } }],
    })

    const sent = await sendForApproval('quote-1', {
      managerEmail: 'sales@example.com', // same as createdBy.id
    }, actor)

    expect(sent.success).toBe(false)
    expect(sent.error).toContain('quotation creator')
    expect(mocks.sendEmail).not.toHaveBeenCalled()
  })
})
