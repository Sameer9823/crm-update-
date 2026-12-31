import { createHash } from 'crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  sendEmail: vi.fn(),
  findFirst: vi.fn(),
  findFirstUser: vi.fn(),
  update: vi.fn(),
  updateMany: vi.fn(),
  createEvent: vi.fn(),
  transaction: vi.fn(),
  userFindUnique: vi.fn(),
}))

vi.mock('@/lib/db', () => ({
  prisma: {
    sampleRequest: { findFirst: mocks.findFirst, update: mocks.update, updateMany: mocks.updateMany },
    sampleRequestEvent: { create: mocks.createEvent },
    user: { findUnique: mocks.userFindUnique, findFirst: mocks.findFirstUser },
    $transaction: mocks.transaction,
  },
}))

vi.mock('@/lib/email', () => ({ sendEmail: mocks.sendEmail }))

vi.mock('@/services/sample-request.service', () => ({
  getSampleTeamEmails: vi.fn().mockResolvedValue([]),
}))

import { decideApproval, getAppUrl, getApprovalTotal, sendForApproval } from '@/services/sample-approval.service'

const baseTime = new Date('2026-12-24T10:00:00.000Z')

beforeEach(() => {
  vi.setSystemTime(baseTime)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('approval total', () => {
  it('uses project price only when positive, otherwise sums item amounts', () => {
    expect(getApprovalTotal(makeRequest({ projectPrice: 0 }))).toBe(200)
    expect(getApprovalTotal(makeRequest({ projectPrice: 500 }))).toBe(500)
  })
})

function makeRequest(overrides: Record<string, any> = {}) {
  return {
    id: 'req-1',
    number: 42,
    organizationId: 'org-1',
    status: 'PENDING_APPROVAL',
    customerName: 'Acme',
    customerLocation: 'Mumbai',
    contactName: 'John',
    requestedDate: new Date('2026-12-01'),
    validityDate: new Date('2026-12-31'),
    expectedDeliveryDate: new Date('2026-12-20'),
    instructions: 'Handle with care',
    deliveryAddress: '123 Road',
    projectQuantity: null,
    projectPrice: null,
    managerEmail: 'manager@example.com',
    teamEmails: ['team@example.com'],
    approvalSentAt: baseTime,
    approvalTokenExpiresAt: new Date(baseTime.getTime() + 7 * 24 * 60 * 60 * 1000),
    approvalDecisionAt: null,
    approvedAt: null,
    approvedByName: null,
    approvalContentUpdatedAt: baseTime,
    updatedAt: baseTime,
    requestedById: 'user-1',
    items: [
      {
        id: 'item-1',
        productName: 'Aspirin',
        quantity: 2,
        uom: 'strip',
        batchCount: 1,
        price: 100,
        amount: 200,
      },
    ],
    deal: { owner: { id: 'user-2', name: 'Sales', email: 'sales@example.com' } },
    requestedBy: { id: 'user-1', name: 'Sales', email: 'requester@example.com' },
    ...overrides,
  }
}

const actor = {
  id: 'user-1',
  name: 'Sales',
  organizationId: 'org-1',
  roles: ['ADMIN'],
  permissions: ['samples.manage'],
  department: null,
}

describe('sample approval mail flow', () => {
  beforeEach(() => {
    mocks.findFirst.mockReset()
    mocks.findFirstUser.mockReset()
    mocks.update.mockReset()
    mocks.updateMany.mockReset()
    mocks.createEvent.mockReset()
    mocks.transaction.mockReset()
    mocks.sendEmail.mockReset()
    mocks.userFindUnique.mockReset()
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

    mocks.update.mockImplementation(async ({ data }: any) => data)
    mocks.updateMany.mockResolvedValue({ count: 1 })
    mocks.createEvent.mockResolvedValue({})
    mocks.transaction.mockImplementation(async (callback: any) => callback({
      sampleRequest: { update: mocks.update, updateMany: mocks.updateMany },
      sampleRequestEvent: { create: mocks.createEvent },
    }))
    mocks.sendEmail.mockResolvedValue({ delivered: true })
  })

  it('approves, records the decision and mails the team without prices or token links', async () => {
    mocks.findFirst.mockResolvedValue(makeRequest())

    const result = await decideApproval('token-1', 'approve')

    expect(result).toMatchObject({ success: true, status: 'APPROVED' })
    const update = mocks.updateMany.mock.calls[0][0]
    expect(update.where).toEqual(expect.objectContaining({
      id: 'req-1',
      approvalTokenHash: createHash('sha256').update('token-1').digest('hex'),
      status: 'PENDING_APPROVAL',
    }))
    expect(update.data.status).toBe('APPROVED')
    expect(update.data.approvalTokenHash).toBeNull()
    expect(update.data.approvalTokenExpiresAt).toBeNull()
    expect(update.data.approvedByName).toBe('Manager manager@example.com')
    expect(update.data.approvedAt).toBeInstanceOf(Date)
    expect(update.data.teamNotifiedAt).toBeInstanceOf(Date)

    expect(mocks.createEvent).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        toStatus: 'APPROVED',
        actorName: 'Manager manager@example.com',
        note: 'Approved by manager via email',
      }),
    }))

    expect(mocks.sendEmail).toHaveBeenCalledTimes(1)
    const mail = mocks.sendEmail.mock.calls[0][0]
    expect(mail.to).toBe('team@example.com')
    expect(mail.subject).toContain('Approved: prepare Sample Request SR-000042 - Acme')
    expect(mail.html).not.toContain('INR')
    expect(mail.html).not.toContain('/approval/')
    expect(mail.html).toContain('Manager manager@example.com')
  })

  it('requires a reason when rejecting', async () => {
    mocks.findFirst.mockResolvedValue(makeRequest())

    const result = await decideApproval('token-1', 'reject')

    expect(result.success).toBe(false)
    expect(result.error).toContain('reason')
    expect(mocks.updateMany).not.toHaveBeenCalled()
    expect(mocks.sendEmail).not.toHaveBeenCalled()
  })

  it('rejects, records the manager and mails the sales person with the requester CCed', async () => {
    mocks.findFirst.mockResolvedValue(makeRequest())

    const result = await decideApproval('token-1', 'reject', 'Too expensive')

    expect(result).toMatchObject({ success: true, status: 'REJECTED' })
    const update = mocks.updateMany.mock.calls[0][0]
    expect(update.where).toEqual(expect.objectContaining({
      id: 'req-1',
      approvalTokenHash: createHash('sha256').update('token-1').digest('hex'),
      status: 'PENDING_APPROVAL',
    }))
    expect(update.data.status).toBe('REJECTED')
    expect(update.data.rejectedReason).toBe('Too expensive')
    expect(update.data.rejectedByName).toBe('Manager manager@example.com')
    expect(update.data.rejectedAt).toBeInstanceOf(Date)
    expect(update.data.approvalTokenHash).toBeNull()

    expect(mocks.sendEmail).toHaveBeenCalledTimes(1)
    const mail = mocks.sendEmail.mock.calls[0][0]
    expect(mail.to).toBe('sales@example.com')
    expect(mail.cc).toBe('requester@example.com')
    expect(mail.subject).toContain('Rejected: Sample Request SR-000042 - Acme')
    expect(mail.html).toContain('Too expensive')
  })

  it('blocks an expired approval token', async () => {
    mocks.findFirst.mockResolvedValue(makeRequest({
      approvalTokenExpiresAt: new Date(Date.now() - 1000),
    }))

    const result = await decideApproval('token-1', 'approve')

    expect(result.success).toBe(false)
    expect(result.error).toContain('expired')
    expect(mocks.updateMany).not.toHaveBeenCalled()
    expect(mocks.sendEmail).not.toHaveBeenCalled()
  })

  it('blocks a token that has already been used', async () => {
    mocks.findFirst.mockResolvedValue(makeRequest())

    const first = await decideApproval('token-1', 'approve')
    expect(first.success).toBe(true)

    mocks.findFirst.mockResolvedValue(makeRequest({
      status: 'APPROVED',
      approvalDecisionAt: new Date(),
      approvalTokenHash: null,
    }))

    const second = await decideApproval('token-1', 'approve')

    expect(second.success).toBe(false)
    expect(second.error).toContain('already been decided')
  })

  it('blocks a decision when the request was edited after sending', async () => {
    mocks.findFirst.mockResolvedValue(makeRequest({
      updatedAt: new Date(baseTime.getTime() + 60_000),
    }))

    const result = await decideApproval('token-1', 'approve')

    expect(result.success).toBe(false)
    expect(result.error).toContain('resend')
    expect(mocks.updateMany).not.toHaveBeenCalled()
  })

  it('blocks a cancelled request', async () => {
    mocks.findFirst.mockResolvedValue(makeRequest({ status: 'CANCELLED' }))

    const result = await decideApproval('token-1', 'approve')

    expect(result.success).toBe(false)
    expect(result.error).toContain('cancelled')
  })

  it('stores a hashed one-use token and lets that link approve the request', async () => {
    mocks.findFirst.mockResolvedValue(makeRequest({
      status: 'PENDING_APPROVAL',
      approvalSentAt: null,
      approvalTokenHash: null,
      approvalTokenExpiresAt: null,
      approvalContentUpdatedAt: baseTime,
      updatedAt: baseTime,
    }))

    const sent = await sendForApproval('req-1', {
      managerEmail: 'manager@example.com',
      teamEmails: ['team@example.com'],
      note: 'Please review',
    }, actor)

    expect(sent.success).toBe(true)
    expect(mocks.sendEmail).toHaveBeenCalledTimes(1)
    const mail = mocks.sendEmail.mock.calls[0][0]
    expect(mail.to).toBe('manager@example.com')
    expect(mail.subject).toContain('Approval needed: Sample Request SR-000042 - Acme')

    const token = mail.html.match(/\/approval\/([A-Za-z0-9_-]+)/)?.[1]
    expect(token).toBeTruthy()

    const update = mocks.update.mock.calls[0][0]
    expect(update.data.status).toBe('PENDING_APPROVAL')
    expect(update.data.approvalTokenHash).toBe(createHash('sha256').update(token).digest('hex'))
    expect(update.data.approvalTokenHash).not.toBe(token)
    expect(new Date(update.data.approvalTokenExpiresAt).getTime()).toBeGreaterThan(Date.now())
    expect(mocks.createEvent).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ note: 'Approval mail sent to manager@example.com' }),
    }))

    mocks.findFirst.mockResolvedValue(makeRequest({
      status: 'PENDING_APPROVAL',
      approvalSentAt: update.data.approvalSentAt,
      approvalTokenExpiresAt: update.data.approvalTokenExpiresAt,
      approvalContentUpdatedAt: update.data.approvalContentUpdatedAt,
      updatedAt: update.data.approvalContentUpdatedAt,
    }))

    const decision = await decideApproval(token as string, 'approve')
    expect(decision.success).toBe(true)
    expect(decision.status).toBe('APPROVED')
  })

  it('does not mail when the conditional update changes no rows', async () => {
    mocks.findFirst.mockResolvedValue(makeRequest())
    mocks.updateMany.mockResolvedValue({ count: 0 })

    const result = await decideApproval('token-1', 'approve')

    expect(result.success).toBe(false)
    expect(result.error).toContain('no longer valid')
    expect(mocks.createEvent).not.toHaveBeenCalled()
    expect(mocks.sendEmail).not.toHaveBeenCalled()
  })

  it('blocks sending when the approver is not an active manager', async () => {
    mocks.findFirst.mockResolvedValue(makeRequest())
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

    const result = await sendForApproval('req-1', {
      managerEmail: 'manager@example.com',
      teamEmails: ['team@example.com'],
    }, actor)

    expect(result.success).toBe(false)
    expect(result.error).toContain('manager role')
    expect(mocks.sendEmail).not.toHaveBeenCalled()
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('blocks approval when the approver is no longer active', async () => {
    mocks.findFirst.mockResolvedValue(makeRequest())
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

    const result = await decideApproval('token-1', 'approve')

    expect(result.success).toBe(false)
    expect(result.error).toContain('not an active user')
    expect(mocks.updateMany).not.toHaveBeenCalled()
    expect(mocks.sendEmail).not.toHaveBeenCalled()
  })

  it('does not persist a token when the approval mail fails to send', async () => {
    mocks.findFirst.mockResolvedValue(makeRequest({
      status: 'PENDING_APPROVAL',
      approvalSentAt: null,
      approvalTokenHash: null,
      approvalTokenExpiresAt: null,
      approvalContentUpdatedAt: baseTime,
      updatedAt: baseTime,
    }))
    mocks.sendEmail.mockResolvedValue({ delivered: false })

    const result = await sendForApproval('req-1', {
      managerEmail: 'manager@example.com',
      teamEmails: ['team@example.com'],
    }, actor)

    expect(result.success).toBe(false)
    expect(result.error).toContain('could not be sent')
    expect(mocks.update).not.toHaveBeenCalled()
    expect(mocks.createEvent).not.toHaveBeenCalled()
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
    mocks.findFirst.mockResolvedValue(makeRequest())

    const result = await decideApproval('token-1', 'approve')

    expect(result.success).toBe(false)
    expect(result.error).toContain('localhost')
    expect(mocks.updateMany).not.toHaveBeenCalled()
    expect(mocks.sendEmail).not.toHaveBeenCalled()
  })
})
