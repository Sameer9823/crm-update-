import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({
  prisma: {
    sampleRequest: {
      findMany: vi.fn(),
      count: vi.fn(),
      groupBy: vi.fn(),
    },
  },
}))

import { prisma } from '@/lib/db'
import { getSampleRequestsPage, getSampleStatusCounts } from './sample-request.service'

const mockFindMany = vi.mocked(prisma.sampleRequest.findMany)
const mockCount = vi.mocked(prisma.sampleRequest.count)
const mockGroupBy = vi.mocked(prisma.sampleRequest.groupBy)

const actor = {
  id: 'user-1',
  name: 'Sales',
  organizationId: 'org-1',
  roles: ['SALES_EXECUTIVE'],
} as any

describe('sample list filters', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockFindMany.mockResolvedValue([] as any)
    mockCount.mockResolvedValue(0)
    mockGroupBy.mockResolvedValue([] as any)
  })

  it('applies groupName filter to items.supplierGroup', async () => {
    await getSampleRequestsPage({ groupName: 'Nutra' }, 1, 10, actor)
    expect(mockFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          organizationId: 'org-1',
          items: { some: { supplierGroup: { contains: 'Nutra', mode: 'insensitive' } } },
        }),
      })
    )
  })

  it('applies status and requestedById filters', async () => {
    await getSampleRequestsPage({ status: 'REQUESTED', requestedById: 'user-2' }, 1, 10, actor)
    expect(mockCount).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ status: 'REQUESTED', requestedById: 'user-2' }),
      })
    )
  })

  it('returns paginated result shape', async () => {
    mockFindMany.mockResolvedValue([{ id: '1' }] as any)
    mockCount.mockResolvedValue(25)
    const result = await getSampleRequestsPage({}, 2, 10, actor)
    expect(result).toMatchObject({ page: 2, pageSize: 10, total: 25, pageCount: 3 })
  })
})

describe('sample status counts', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGroupBy.mockResolvedValue([] as any)
  })

  it('groups counts by status', async () => {
    mockGroupBy.mockResolvedValue([
      { status: 'REQUESTED', _count: { _all: 2 } },
      { status: 'REACHED', _count: { _all: 3 } },
    ] as any)
    const counts = await getSampleStatusCounts({}, actor)
    expect(counts).toMatchObject({ REQUESTED: 2, REACHED: 3, total: 5 })
  })
})