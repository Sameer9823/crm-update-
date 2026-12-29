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
  userFindUnique: vi.fn(),
  resourceGrantFindMany: vi.fn(),
  activityCreate: vi.fn(),
  auditLogCreate: vi.fn(),
}))

vi.mock('@/lib/db', () => ({
  prisma: {
    quotation: { findFirst: mocks.findFirst, update: mocks.update, updateMany: mocks.updateMany },
    user: { findUnique: mocks.userFindUnique, findFirst: mocks.findFirstUser },
    resourceGrant: { findMany: mocks.resourceGrantFindMany },
    activity: { create: mocks.activityCreate },
    auditLog: { create: mocks.auditLogCreate },
    $transaction: mocks.transaction,
  },
}))

vi.mock('@/lib/email', () => ({ sendEmail: mocks.sendEmail }))

vi.mock('@/services/deal-stage.service', () => ({
  advanceDealStage: mocks.advanceDealStage,
}))

import {
  decideQuotationApproval,
  getAppUrl,
  getQuotationApprovalByToken,
  sendForApproval,
} from '@/services/quote-approval.service'

const baseTime = new Date('2026-12-25T10:00:00.000Z')

function makeQuotation(overrides: Record<string, any> = {}) {
  return {
    id: 'quote-1',
    quotationNumber: 'QT-000123',
    organizationId: 'org-1',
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
    sellerSnapshot: {},
    termsSnapshot: 'Net 30',
    rejectedReason: null,
    approvalSentAt: baseTime,
    approvalTokenExpiresAt: new Date(baseTime.getTime() + 7 * 24 * 60 * 60 * 1000),
    approvalDecisionAt: null,
    approverEmail: 'manager@example.com',
    approvalFromEmail: 'sales@example.com',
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
    createdBy: { id: 'user-1', name: 'Sales', email: 'sales@example.com' },
    ...overrides,
  }
}

const actor = {
  id: 'user-3',
  name: 'Admin',
  organizationId: 'org-1',
  email: 'admin@example.com',
  roles: ['ADMIN'],
  permissions: ['quotes.approve'],
}

describe('quotation approval mail flow', () => {
  beforeEach(() => {
    mocks.findFirst.mockReset()
    mocks.update.mockReset()
    mocks.updateMany.mockReset()
    mocks.transaction.mockReset()
    mocks.sendEmail.mockReset()
    mocks.advanceDealStage.mockReset()
    mocks.userFindUnique.mockReset()
    mocks.findFirstUser.mockReset()
    mocks.resourceGrantFindMany.mockReset()
    mocks.activityCreate.mockReset()
    mocks.auditLogCreate.mockReset()
    mocks.findFirst.mockReset()

    mocks.update.mockImplementation(async ({ data }: any) => data)
    mocks.updateMany.mockResolvedValue({ count: 1 })
    mocks.advanceDealStage.mockResolvedValue({ success: true })
    mocks.transaction.mockImplementation(async (callback: any) => callback({
      quotation: { update: mocks.update, updateMany: mocks.updateMany },
      activity: { create: mocks.activityCreate },
      auditLog: { create: mocks.auditLogCreate },
    }))
    mocks.sendEmail.mockResolvedValue({ delivered: true })
    mocks.userFindUnique.mockResolvedValue({
      id: 'user-approver',
      name: 'Manager',
      email: 'manager@example.com',
      status: 'ACTIVE',
      organizationId: 'org-1',
      roles: [{ id: 'role-1', roleId: 'role-1', role: { id: 'role-1', name: 'ADMIN' } }],
    })
    mocks.resourceGrantFindMany.mockResolvedValue([{ roleId: 'role-1', permission: 'quotes.approve' }])
    mocks.activityCreate.mockResolvedValue({})
    mocks.auditLogCreate.mockResolvedValue({})
  })

  it('sends a tokenized mail and stores a hashed one-use token', async () => {
    mocks.findFirst.mockResolvedValue(makeQuotation())
    mocks.findFirstUser.mockResolvedValue({
      id: 'user-approver',
      name: 'Manager',
      email: 'manager@example.com',
      status: 'ACTIVE',
      organizationId: 'org-1',
      roles: [{ id: 'role-1', roleId: 'role-1', role: { id: 'role-1', name: 'ADMIN' } }],
    })

    const sent = await sendForApproval('quote-1', {
      managerEmail: 'manager@example.com',
      note: 'Please review',
    }, actor)

    expect(sent.success).toBe(true)
    expect(mocks.sendEmail).toHaveBeenCalledTimes(1)
    const mail = mocks.sendEmail.mock.calls[0][0]
    expect(mail.to).toBe('manager@example.com')
    expect(mail.replyTo).toBe('admin@example.com')
    expect(mail.subject).toContain('Approval needed: Quotation QT-000123 - Acme')

    const token = mail.html.match(/\/quotes\/approval\/([A-Za-z0-9_-]+)/)?.[1]
    expect(token).toBeTruthy()

    const update = mocks.update.mock.calls[0][0]
    expect(update.data.approverEmail).toBe('manager@example.com')
    expect(update.data.approverUserId).toBe('user-approver')
    expect(update.data.approvalFromEmail).toBe('admin@example.com')
    expect(update.data.approvalTokenHash).toBe(createHash('sha256').update(token).digest('hex'))
    expect(update.data.approvalTokenHash).not.toBe(token)
    expect(new Date(update.data.approvalTokenExpiresAt).getTime()).toBeGreaterThan(Date.now())
  })

  it('blocks self-approval when approver is the logged-in user', async () => {
    mocks.findFirst.mockResolvedValue(makeQuotation())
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

    const sent = await sendForApproval('quote-1', {
      managerEmail: 'admin@example.com',
    }, actor)

    expect(sent.success).toBe(false)
    expect(sent.error).toContain('Manager email')
    expect(mocks.sendEmail).not.toHaveBeenCalled()
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('blocks approver who is the quotation creator', async () => {
    mocks.findFirst.mockResolvedValue(makeQuotation())
    mocks.userFindUnique.mockResolvedValue({
      id: 'user-1',
      name: 'Sales',
      email: 'sales@example.com',
      status: 'ACTIVE',
      organizationId: 'org-1',
      roles: [{ id: 'role-1', roleId: 'role-1', role: { id: 'role-1', name: 'ADMIN' } }],
    })

    const sent = await sendForApproval('quote-1', {
      managerEmail: 'sales@example.com',
    }, actor)

    expect(sent.success).toBe(false)
    expect(sent.error).toContain('quotation creator')
    expect(mocks.sendEmail).not.toHaveBeenCalled()
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('blocks sending when the approver is inactive', async () => {
    mocks.findFirst.mockResolvedValue(makeQuotation())
    mocks.userFindUnique.mockResolvedValue({
      id: 'user-approver',
      name: 'Manager',
      email: 'manager@example.com',
      status: 'INACTIVE',
      organizationId: 'org-1',
      roles: [{ id: 'role-1', roleId: 'role-1', role: { id: 'role-1', name: 'ADMIN' } }],
    })
    mocks.findFirstUser.mockResolvedValue({
      id: 'user-approver',
      name: 'Manager',
      email: 'manager@example.com',
      status: 'INACTIVE',
      organizationId: 'org-1',
      roles: [{ id: 'role-1', roleId: 'role-1', role: { id: 'role-1', name: 'ADMIN' } }],
    })

    const sent = await sendForApproval('quote-1', {
      managerEmail: 'manager@example.com',
    }, actor)

    expect(sent.success).toBe(false)
    expect(sent.error).toContain('active user')
    expect(mocks.sendEmail).not.toHaveBeenCalled()
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('blocks sending when the approver does not have a manager role', async () => {
    mocks.findFirst.mockResolvedValue(makeQuotation())
    mocks.userFindUnique.mockResolvedValue({
      id: 'user-approver',
      name: 'Sales',
      email: 'manager@example.com',
      status: 'ACTIVE',
      organizationId: 'org-1',
      roles: [{ id: 'role-1', roleId: 'role-1', role: { id: 'role-1', name: 'SALES' } }],
    })
    mocks.findFirstUser.mockResolvedValue({
      id: 'user-approver',
      name: 'Sales',
      email: 'manager@example.com',
      status: 'ACTIVE',
      organizationId: 'org-1',
      roles: [{ id: 'role-1', roleId: 'role-1', role: { id: 'role-1', name: 'SALES' } }],
    })

    const sent = await sendForApproval('quote-1', {
      managerEmail: 'manager@example.com',
    }, actor)

    expect(sent.success).toBe(false)
    expect(sent.error).toContain('manager role')
    expect(mocks.sendEmail).not.toHaveBeenCalled()
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('uses /quotes/approval/ in the confirmation URL', async () => {
    mocks.findFirst.mockResolvedValue(makeQuotation())
    mocks.findFirstUser.mockResolvedValue({
      id: 'user-approver',
      name: 'Manager',
      email: 'manager@example.com',
      status: 'ACTIVE',
      organizationId: 'org-1',
      roles: [{ id: 'role-1', roleId: 'role-1', role: { id: 'role-1', name: 'ADMIN' } }],
    })

    const sent = await sendForApproval('quote-1', {
      managerEmail: 'manager@example.com',
    }, actor)

    expect(sent.success).toBe(true)
    const mail = mocks.sendEmail.mock.calls[0][0]
    expect(mail.html).toContain('/quotes/approval/')
  })

  it('blocks sending when quotation is not requested/draft', async () => {
    mocks.findFirst.mockResolvedValue(makeQuotation({ status: 'APPROVED' }))

    const sent = await sendForApproval('quote-1', {
      managerEmail: 'manager@example.com',
    }, actor)

    expect(sent.success).toBe(false)
    expect(sent.error).toContain('Only requested quotations')
    expect(mocks.sendEmail).not.toHaveBeenCalled()
  })

  it('blocks resending after a decision', async () => {
    mocks.findFirst.mockResolvedValue(makeQuotation({ approvalDecisionAt: new Date() }))

    const sent = await sendForApproval('quote-1', {
      managerEmail: 'manager@example.com',
    }, actor)

    expect(sent.success).toBe(false)
    expect(sent.error).toContain('already been decided')
  })

  it('does not persist a token when the approval mail fails to send', async () => {
    mocks.findFirst.mockResolvedValue(makeQuotation())
    mocks.findFirstUser.mockResolvedValue({
      id: 'user-approver',
      name: 'Manager',
      email: 'manager@example.com',
      status: 'ACTIVE',
      organizationId: 'org-1',
      roles: [{ id: 'role-1', roleId: 'role-1', role: { id: 'role-1', name: 'ADMIN' } }],
    })
    mocks.sendEmail.mockResolvedValue({ delivered: false })

    const sent = await sendForApproval('quote-1', {
      managerEmail: 'manager@example.com',
    }, actor)

    expect(sent.success).toBe(false)
    expect(sent.error).toContain('could not be sent')
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('approves, advances the deal and notifies the sender without the token', async () => {
    mocks.findFirst.mockResolvedValue(makeQuotation({ approvalTokenHash: createHash('sha256').update('token-1').digest('hex') }))
    mocks.findFirstUser.mockResolvedValue({
      id: 'user-approver',
      name: 'Manager',
      email: 'manager@example.com',
      status: 'ACTIVE',
      organizationId: 'org-1',
      roles: [{ id: 'role-1', roleId: 'role-1', role: { id: 'role-1', name: 'ADMIN' } }],
    })

    const result = await decideQuotationApproval('token-1', 'approve')

    expect(result).toMatchObject({ success: true, status: 'APPROVED' })
    const update = mocks.updateMany.mock.calls[0][0]
    expect(update.where).toEqual(expect.objectContaining({
      id: 'quote-1',
      approvalTokenHash: createHash('sha256').update('token-1').digest('hex'),
      status: 'REQUESTED',
    }))
    expect(update.data.status).toBe('APPROVED')
    expect(update.data.approvalTokenHash).toBeNull()
    expect(update.data.approvalDecisionAt).toBeInstanceOf(Date)
    expect(mocks.advanceDealStage).toHaveBeenCalledWith(expect.objectContaining({
      dealId: 'deal-1',
      toStage: 'APPROVED',
    }))

    expect(mocks.sendEmail).toHaveBeenCalledTimes(1)
    const mail = mocks.sendEmail.mock.calls[0][0]
    expect(mail.to).toBe('sales@example.com')
    expect(mail.subject).toContain('Approved: Quotation QT-000123')
    expect(mail.html).not.toContain('/approval/')
  })

  it('fails approval when advancing the deal stage fails', async () => {
    mocks.findFirst.mockResolvedValue(makeQuotation({ approvalTokenHash: createHash('sha256').update('token-1').digest('hex') }))
    mocks.findFirstUser.mockResolvedValue({
      id: 'user-approver',
      name: 'Manager',
      email: 'manager@example.com',
      status: 'ACTIVE',
      organizationId: 'org-1',
      roles: [{ id: 'role-1', roleId: 'role-1', role: { id: 'role-1', name: 'ADMIN' } }],
    })
    mocks.advanceDealStage.mockResolvedValue({ success: false, error: 'Cannot move APPROVED to APPROVED' })

    const result = await decideQuotationApproval('token-1', 'approve')

    expect(result.success).toBe(false)
    expect(result.error).toContain('APPROVED')
    expect(mocks.sendEmail).not.toHaveBeenCalled()
  })

  it('rejects and requires a reason', async () => {
    mocks.findFirst.mockResolvedValue(makeQuotation({ approvalTokenHash: createHash('sha256').update('token-1').digest('hex') }))

    const result = await decideQuotationApproval('token-1', 'reject')

    expect(result.success).toBe(false)
    expect(result.error).toContain('reason')
    expect(mocks.updateMany).not.toHaveBeenCalled()
    expect(mocks.sendEmail).not.toHaveBeenCalled()
  })

  it('rejects with a reason and notifies the sender', async () => {
    mocks.findFirst.mockResolvedValue(makeQuotation({ approvalTokenHash: createHash('sha256').update('token-1').digest('hex') }))
    mocks.findFirstUser.mockResolvedValue({
      id: 'user-approver',
      name: 'Manager',
      email: 'manager@example.com',
      status: 'ACTIVE',
      organizationId: 'org-1',
      roles: [{ id: 'role-1', roleId: 'role-1', role: { id: 'role-1', name: 'ADMIN' } }],
    })

    const result = await decideQuotationApproval('token-1', 'reject', 'Too expensive')

    expect(result).toMatchObject({ success: true, status: 'REJECTED' })
    const update = mocks.updateMany.mock.calls[0][0]
    expect(update.data.status).toBe('REJECTED')
    expect(update.data.rejectedReason).toBe('Too expensive')
    expect(update.data.approvalTokenHash).toBeNull()

    expect(mocks.sendEmail).toHaveBeenCalledTimes(1)
    expect(mocks.sendEmail.mock.calls[0][0].subject).toContain('Rejected: Quotation QT-000123')
    expect(mocks.sendEmail.mock.calls[0][0].html).toContain('Too expensive')
    expect(mocks.advanceDealStage).not.toHaveBeenCalled()
  })

  it('blocks approval when the approver is no longer active', async () => {
    mocks.findFirst.mockResolvedValue(makeQuotation({ approvalTokenHash: createHash('sha256').update('token-1').digest('hex') }))
    mocks.userFindUnique.mockResolvedValue({
      id: 'user-approver',
      name: 'Manager',
      email: 'manager@example.com',
      status: 'INACTIVE',
      organizationId: 'org-1',
      roles: [{ id: 'role-1', roleId: 'role-1', role: { id: 'role-1', name: 'ADMIN' } }],
    })
    mocks.findFirstUser.mockResolvedValue({
      id: 'user-approver',
      name: 'Manager',
      email: 'manager@example.com',
      status: 'INACTIVE',
      organizationId: 'org-1',
      roles: [{ id: 'role-1', roleId: 'role-1', role: { id: 'role-1', name: 'ADMIN' } }],
    })

    const result = await decideQuotationApproval('token-1', 'approve')

    expect(result.success).toBe(false)
    expect(result.error).toContain('not an active user')
    expect(mocks.updateMany).not.toHaveBeenCalled()
    expect(mocks.sendEmail).not.toHaveBeenCalled()
  })

  it('blocks an expired approval token', async () => {
    mocks.findFirst.mockResolvedValue(makeQuotation({
      approvalTokenExpiresAt: new Date(Date.now() - 1000),
      approvalTokenHash: createHash('sha256').update('token-1').digest('hex'),
    }))

    const result = await decideQuotationApproval('token-1', 'approve')

    expect(result.success).toBe(false)
    expect(result.error).toContain('expired')
    expect(mocks.updateMany).not.toHaveBeenCalled()
    expect(mocks.sendEmail).not.toHaveBeenCalled()
  })

  it('blocks a token that has already been used', async () => {
    mocks.findFirst.mockResolvedValue(makeQuotation())
    mocks.findFirstUser.mockResolvedValue({
      id: 'user-approver',
      name: 'Manager',
      email: 'manager@example.com',
      status: 'ACTIVE',
      organizationId: 'org-1',
      roles: [{ id: 'role-1', roleId: 'role-1', role: { id: 'role-1', name: 'ADMIN' } }],
    })

    const first = await decideQuotationApproval('token-1', 'approve')
    expect(first.success).toBe(true)

    mocks.findFirst.mockResolvedValue(makeQuotation({ status: 'APPROVED', approvalTokenHash: null }))

    const second = await decideQuotationApproval('token-1', 'approve')
    expect(second.success).toBe(false)
    expect(second.error).toContain('already been decided')
  })

  it('blocks a decision when the conditional update changes no rows', async () => {
    mocks.findFirst.mockResolvedValue(makeQuotation({ approvalTokenHash: createHash('sha256').update('token-1').digest('hex') }))
    mocks.findFirstUser.mockResolvedValue({
      id: 'user-approver',
      name: 'Manager',
      email: 'manager@example.com',
      status: 'ACTIVE',
      organizationId: 'org-1',
      roles: [{ id: 'role-1', roleId: 'role-1', role: { id: 'role-1', name: 'ADMIN' } }],
    })
    mocks.updateMany.mockResolvedValue({ count: 0 })

    const result = await decideQuotationApproval('token-1', 'approve')

    expect(result.success).toBe(false)
    expect(result.error).toContain('no longer valid')
    expect(mocks.sendEmail).not.toHaveBeenCalled()
  })

  it('does not move the deal when the quotation has no deal', async () => {
    mocks.findFirst.mockResolvedValue(makeQuotation({
      approvalTokenHash: createHash('sha256').update('token-1').digest('hex'),
      deal: null,
    }))
    mocks.findFirstUser.mockResolvedValue({
      id: 'user-approver',
      name: 'Manager',
      email: 'manager@example.com',
      status: 'ACTIVE',
      organizationId: 'org-1',
      roles: [{ id: 'role-1', roleId: 'role-1', role: { id: 'role-1', name: 'ADMIN' } }],
    })

    const result = await decideQuotationApproval('token-1', 'approve')

    expect(result.success).toBe(true)
    expect(mocks.advanceDealStage).not.toHaveBeenCalled()
  })
})

describe('getQuotationApprovalByToken', () => {
  beforeEach(() => {
    mocks.findFirst.mockReset()
    mocks.findFirstUser.mockResolvedValue({
      id: 'user-approver',
      name: 'Manager',
      email: 'manager@example.com',
      status: 'ACTIVE',
      organizationId: 'org-1',
      roles: [{ id: 'role-1', roleId: 'role-1', role: { id: 'role-1', name: 'ADMIN' } }],
    })
    mocks.userFindUnique.mockResolvedValue({
      id: 'user-approver',
      name: 'Manager',
      email: 'manager@example.com',
      status: 'ACTIVE',
      organizationId: 'org-1',
      roles: [{ id: 'role-1', roleId: 'role-1', role: { id: 'role-1', name: 'ADMIN' } }],
    })
  })

  it('returns a requestable quotation and null for invalid tokens', async () => {
    mocks.findFirst.mockResolvedValue(makeQuotation())
    const data = await getQuotationApprovalByToken('token-1')
    expect(data).not.toBeNull()
    expect(data!.quotationNumber).toBe('QT-000123')

    mocks.findFirst.mockResolvedValue(null)
    expect(await getQuotationApprovalByToken('bad')).toBeNull()
  })

  it('returns null for an empty token without querying', async () => {
    expect(await getQuotationApprovalByToken('   ')).toBeNull()
    expect(mocks.findFirst).not.toHaveBeenCalled()
  })

  it('create -> send for approval -> approve -> APPROVED', async () => {
    // Create quotation with REQUESTED status
    const quotation = makeQuotation({ status: 'REQUESTED', approvalSentAt: null })

    // Send for approval
    mocks.findFirst.mockResolvedValue(quotation)
    mocks.findFirstUser.mockResolvedValue({
      id: 'user-approver',
      name: 'Manager',
      email: 'manager@example.com',
      status: 'ACTIVE',
      organizationId: 'org-1',
      roles: [{ id: 'role-1', roleId: 'role-1', role: { id: 'role-1', name: 'ADMIN' } }],
    })
    mocks.transaction.mockImplementation(async (callback: any) => callback({
      quotation: { update: mocks.update, updateMany: mocks.updateMany },
    }))

    const sent = await sendForApproval('quote-1', { managerEmail: 'manager@example.com' }, actor)
    expect(sent.success).toBe(true)
    expect(sent.warning).toBeUndefined()
    expect(mocks.sendEmail).toHaveBeenCalled()

    // Approve via token
    mocks.findFirst.mockResolvedValue(quotation)
    mocks.updateMany.mockResolvedValue({ count: 1 })
    mocks.transaction.mockImplementation(async (callback: any) => callback({
      quotation: { update: mocks.update, updateMany: mocks.updateMany },
      activity: { create: mocks.activityCreate },
      auditLog: { create: mocks.auditLogCreate },
    }))

    const decided = await decideQuotationApproval('token-abc', 'approve')
    expect(decided.success).toBe(true)

    const updateCall = mocks.updateMany.mock.calls[mocks.updateMany.mock.calls.length - 1]
    expect(updateCall[0].where.status).toBe('REQUESTED')
    expect(updateCall[0].data.status).toBe('APPROVED')
    expect(updateCall[0].data.approvalDecisionAt).toBeInstanceOf(Date)
  })
})

describe('app url in production', () => {
  beforeEach(() => {
    mocks.findFirst.mockReset()
    mocks.updateMany.mockReset()
    mocks.sendEmail.mockReset()
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('fails when NEXT_PUBLIC_APP_URL is missing', () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('NEXT_PUBLIC_APP_URL', '')
    expect(() => getAppUrl()).toThrow('NEXT_PUBLIC_APP_URL is required in production.')
  })

  it('fails when NEXT_PUBLIC_APP_URL points to localhost', () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'http://localhost:3000')
    expect(() => getAppUrl()).toThrow('must not point to localhost in production.')
  })

  it('accepts a public production URL and trims trailing slash', () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://crm.example.com/')
    expect(getAppUrl()).toBe('https://crm.example.com')
  })

  it('refuses to decide when the app URL is localhost in production', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'http://localhost:3000')
    mocks.findFirst.mockResolvedValue(makeQuotation())
    mocks.findFirstUser.mockResolvedValue({
      id: 'user-approver',
      name: 'Manager',
      email: 'manager@example.com',
      status: 'ACTIVE',
      organizationId: 'org-1',
      roles: [{ id: 'role-1', roleId: 'role-1', role: { id: 'role-1', name: 'ADMIN' } }],
    })

    const result = await decideQuotationApproval('token-1', 'approve')

    expect(result.success).toBe(false)
    expect(result.error).toContain('localhost')
    expect(mocks.updateMany).not.toHaveBeenCalled()
  })
})
