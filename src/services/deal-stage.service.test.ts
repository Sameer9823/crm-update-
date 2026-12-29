import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({
  prisma: {
    deal: { findUnique: vi.fn(), update: vi.fn() },
    dealStageHistory: { create: vi.fn() },
    activity: { create: vi.fn() },
    $transaction: vi.fn(),
  },
}))

vi.mock('@/lib/audit-log', () => ({
  logAudit: vi.fn(),
}))

import { prisma } from '@/lib/db'
import { logAudit } from '@/lib/audit-log'
import { changeDealStage, validateInitialStage, advanceDealStage, type ChangeDealStageActor } from '@/services/deal-stage.service'

import type { Mock } from 'vitest'

const mockDealFindUnique = vi.mocked(prisma.deal.findUnique)
const mockDealUpdate = vi.mocked(prisma.deal.update)
const mockHistoryCreate = vi.mocked(prisma.dealStageHistory.create)
const mockActivityCreate = vi.mocked(prisma.activity.create)
const mockTransaction = prisma.$transaction as unknown as Mock<(cb: (tx: unknown) => Promise<unknown>) => Promise<unknown>>
const mockLogAudit = vi.mocked(logAudit)

const actor: ChangeDealStageActor = {
  id: 'user-1',
  name: 'Test User',
  organizationId: 'org-A',
  roles: [],
}

function txWithWrites() {
  return {
    deal: { update: mockDealUpdate },
    dealStageHistory: { create: mockHistoryCreate },
    activity: { create: mockActivityCreate },
  }
}

function mockDeal(overrides: Record<string, unknown> = {}) {
  mockDealFindUnique.mockResolvedValue({
    id: 'deal-1',
    stage: 'NEW',
    organizationId: 'org-A',
    name: 'Test Deal',
    inProcessSubStatus: null,
    ...overrides,
  } as never)
}

beforeEach(() => {
  vi.clearAllMocks()
  mockTransaction.mockImplementation(async (cb: (tx: unknown) => Promise<unknown>) => cb(txWithWrites()))
  mockDealUpdate.mockResolvedValue({} as never)
  mockHistoryCreate.mockResolvedValue({} as never)
  mockActivityCreate.mockResolvedValue({ id: 'act-1' } as never)
  mockLogAudit.mockResolvedValue(undefined as never)
})

describe('validateInitialStage', () => {
  it('accepts any open stage as an initial stage', () => {
    expect(validateInitialStage('NEW', [])).toEqual({ ok: true })
    expect(validateInitialStage('IN_PROCESS', [])).toEqual({ ok: true })
  })

  it('rejects terminal stages as an initial stage', () => {
    const result = validateInitialStage('WON', [])
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toContain('not a valid initial stage')
  })
})

describe('changeDealStage', () => {
  it('returns an error when the deal does not exist', async () => {
    mockDealFindUnique.mockResolvedValue(null)

    const result = await changeDealStage({ dealId: 'deal-1', toStage: 'INTRODUCTION', actor })

    expect(result.success).toBe(false)
    expect(result.error).toBe('Deal not found')
    expect(mockTransaction).not.toHaveBeenCalled()
    expect(mockLogAudit).not.toHaveBeenCalled()
  })

  it('is a no-op when the deal is already in the target stage', async () => {
    mockDeal({ stage: 'INTRODUCTION' })

    const result = await changeDealStage({ dealId: 'deal-1', toStage: 'INTRODUCTION', actor })

    expect(result.success).toBe(true)
    expect(result.previousStage).toBe('INTRODUCTION')
    expect(mockTransaction).not.toHaveBeenCalled()
    expect(mockLogAudit).not.toHaveBeenCalled()
  })

  it('rejects an invalid transition from a terminal stage', async () => {
    mockDeal({ stage: 'REJECTED' })

    const result = await changeDealStage({ dealId: 'deal-1', toStage: 'NEW', actor })

    expect(result.success).toBe(false)
    expect(result.error).toContain('Cannot move from REJECTED to NEW')
    expect(mockTransaction).not.toHaveBeenCalled()
  })

  it('requires a reason when losing a deal', async () => {
    mockDeal({ stage: 'NEW' })

    const result = await changeDealStage({ dealId: 'deal-1', toStage: 'LOST', actor })

    expect(result.success).toBe(false)
    expect(result.error).toContain('reason')
    expect(mockTransaction).not.toHaveBeenCalled()
  })

  it('requires an admin role to reopen a terminal deal', async () => {
    mockDeal({ stage: 'LOST' })

    const result = await changeDealStage({ dealId: 'deal-1', toStage: 'PROJECT_OPPORTUNITY', actor })

    expect(result.success).toBe(false)
    expect(result.error).toContain('Cannot move from LOST to PROJECT_OPPORTUNITY')
    expect(mockTransaction).not.toHaveBeenCalled()
  })

  it('blocks all roles from reopening a terminal deal', async () => {
    mockDeal({ stage: 'LOST' })
    const admin = { ...actor, roles: ['ADMIN'] }

    const result = await changeDealStage({ dealId: 'deal-1', toStage: 'PROJECT_OPPORTUNITY', actor: admin })

    expect(result.success).toBe(false)
    expect(result.error).toContain('Cannot move from LOST to PROJECT_OPPORTUNITY')
    expect(mockTransaction).not.toHaveBeenCalled()
  })

  it('applies the transition atomically and logs the audit trail', async () => {
    mockDeal({ stage: 'NEW' })

    const result = await changeDealStage({ dealId: 'deal-1', toStage: 'INTRODUCTION', actor })

    expect(result.success).toBe(true)
    expect(result.previousStage).toBe('NEW')
    expect(result.toStage).toBe('INTRODUCTION')

    expect(mockTransaction).toHaveBeenCalledTimes(1)

    const txData = mockDealUpdate.mock.calls[0][0] as { data: Record<string, unknown> }
    expect(txData.data).toMatchObject({
      stage: 'INTRODUCTION',
      inProcessSubStatus: null,
    })
    expect(mockHistoryCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          dealId: 'deal-1',
          stage: 'INTRODUCTION',
          previousStage: 'NEW',
          movedById: 'user-1',
        }),
      }),
    )
    expect(mockActivityCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ dealId: 'deal-1', type: 'DEAL_UPDATED' }),
      }),
    )

    expect(mockLogAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'UPDATE',
        resource: 'Deal',
        resourceId: 'deal-1',
        metadata: expect.objectContaining({ fromStage: 'NEW', toStage: 'INTRODUCTION' }),
      }),
    )
  })

  it('persists a provided in-process sub-status', async () => {
    mockDeal({ stage: 'NEW' })

    const result = await changeDealStage({
      dealId: 'deal-1',
      toStage: 'IN_PROCESS',
      subStatus: 'REACHED',
      actor,
    })

    expect(result.success).toBe(true)
    const txData = mockDealUpdate.mock.calls[0][0] as { data: Record<string, unknown> }
    expect(txData.data.inProcessSubStatus).toBe('REACHED')
  })

  it('rejects entering IN_PROCESS without a sub-status', async () => {
    mockDeal({ stage: 'NEW' })

    const result = await changeDealStage({ dealId: 'deal-1', toStage: 'IN_PROCESS', actor })

    expect(result.success).toBe(false)
    expect(result.error).toContain('requires a sub-status')
    expect(mockTransaction).not.toHaveBeenCalled()
  })

  it('clears in-process sub-status when leaving IN_PROCESS', async () => {
    mockDeal({ stage: 'IN_PROCESS', inProcessSubStatus: 'REACHED' })

    const result = await changeDealStage({ dealId: 'deal-1', toStage: 'APPROVED', actor })

    expect(result.success).toBe(true)
    const txData = mockDealUpdate.mock.calls[0][0] as { data: Record<string, unknown> }
    expect(txData.data.inProcessSubStatus).toBeNull()
  })

  it('returns an error when the transaction fails and does not audit', async () => {
    mockDeal({ stage: 'NEW' })
    mockTransaction.mockRejectedValue(new Error('db down'))

    const result = await changeDealStage({ dealId: 'deal-1', toStage: 'INTRODUCTION', actor })

    expect(result.success).toBe(false)
    expect(result.error).toBe('db down')
    expect(mockLogAudit).not.toHaveBeenCalled()
  })
})

describe('advanceDealStage', () => {
  it('does nothing when deal is already at target stage', async () => {
    mockDeal({ stage: 'REQUESTED' })

    const result = await advanceDealStage({ dealId: 'deal-1', toStage: 'REQUESTED', actor })

    expect(result.success).toBe(true)
    expect(result.previousStage).toBe('REQUESTED')
    expect(result.toStage).toBe('REQUESTED')
    expect(mockTransaction).not.toHaveBeenCalled()
    expect(mockLogAudit).not.toHaveBeenCalled()
  })

  it('does nothing when deal is beyond target stage', async () => {
    mockDeal({ stage: 'IN_PROCESS' })

    const result = await advanceDealStage({ dealId: 'deal-1', toStage: 'REQUESTED', actor })

    expect(result.success).toBe(true)
    expect(result.previousStage).toBe('IN_PROCESS')
    expect(result.toStage).toBe('IN_PROCESS')
    expect(mockTransaction).not.toHaveBeenCalled()
  })

  it('does not move deal out of WON', async () => {
    mockDeal({ stage: 'WON' })

    const result = await advanceDealStage({ dealId: 'deal-1', toStage: 'IN_PROCESS', actor })

    expect(result.success).toBe(true)
    expect(result.previousStage).toBe('WON')
    expect(result.toStage).toBe('WON')
    expect(mockTransaction).not.toHaveBeenCalled()
  })

  it('does not move deal out of LOST', async () => {
    mockDeal({ stage: 'LOST' })

    const result = await advanceDealStage({ dealId: 'deal-1', toStage: 'IN_PROCESS', actor })

    expect(result.success).toBe(true)
    expect(result.previousStage).toBe('LOST')
    expect(result.toStage).toBe('LOST')
    expect(mockTransaction).not.toHaveBeenCalled()
  })

  it('does not move deal out of REJECTED', async () => {
    mockDeal({ stage: 'REJECTED' })

    const result = await advanceDealStage({ dealId: 'deal-1', toStage: 'IN_PROCESS', actor })

    expect(result.success).toBe(true)
    expect(result.previousStage).toBe('REJECTED')
    expect(result.toStage).toBe('REJECTED')
    expect(mockTransaction).not.toHaveBeenCalled()
  })

  it('advances deal forward and sets sub-status on IN_PROCESS', async () => {
    mockDeal({ stage: 'REQUESTED' })

    const result = await advanceDealStage({
      dealId: 'deal-1',
      toStage: 'IN_PROCESS',
      subStatus: 'REACHED',
      actor,
    })

    expect(result.success).toBe(true)
    expect(result.previousStage).toBe('REQUESTED')
    expect(result.toStage).toBe('IN_PROCESS')
    expect(mockTransaction).toHaveBeenCalledTimes(1)

    const txData = mockDealUpdate.mock.calls[0][0] as { data: Record<string, unknown> }
    expect(txData.data.inProcessSubStatus).toBe('REACHED')
  })

  it('advances deal through multiple stages', async () => {
    mockDeal({ stage: 'NEW' })

    const result = await advanceDealStage({ dealId: 'deal-1', toStage: 'APPROVED', actor })

    expect(result.success).toBe(true)
    expect(result.previousStage).toBe('NEW')
    expect(result.toStage).toBe('APPROVED')
    expect(mockTransaction).toHaveBeenCalledTimes(1)
  })

  it('returns error when deal not found', async () => {
    mockDealFindUnique.mockResolvedValue(null)

    const result = await advanceDealStage({ dealId: 'deal-1', toStage: 'REQUESTED', actor })

    expect(result.success).toBe(false)
    expect(result.error).toBe('Deal not found')
  })
})