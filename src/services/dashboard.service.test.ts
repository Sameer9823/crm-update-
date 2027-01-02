import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ groupBy: vi.fn(), findMany: vi.fn(), samples: vi.fn(), quotes: vi.fn(), roles: [] as string[] }))

vi.mock('@/lib/db', () => ({
  prisma: { deal: { groupBy: m.groupBy, findMany: m.findMany }, sampleRequest: { count: m.samples }, quotation: { count: m.quotes } },
}))
vi.mock('@/lib/session', () => ({
  requireSession: async () => ({ user: { id: 'u1', name: 'Asha K', organizationId: 'o1', roles: m.roles, permissions: [] } }),
}))
vi.mock('@/services/crm-reports.service', () => ({
  getProductSalesByEmployee: async () => ({ productTotals: [{ productName: 'Zinc', revenue: 500 }] }),
}))

import { getDashboardMetrics } from './dashboard.service'

const group = (stage: string, count: number, value: number) => ({ stage, _count: { _all: count }, _sum: { value } })

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2027-01-15T06:00:00Z'))
  vi.clearAllMocks()
  m.roles = ['ADMIN']
  m.groupBy.mockImplementation(async ({ by }) =>
    by[0] === 'stage' ? [group('WON', 3, 900000), group('LOST', 1, 100000), group('NEW', 2, 50000)] : [],
  )
  // 31 Dec 19:00 UTC is already 1 Jan in India.
  m.findMany.mockResolvedValue([
    { stage: 'WON', value: 200000, closedAt: new Date('2026-12-31T19:00:00Z') },
    { stage: 'LOST', value: 40000, closedAt: new Date('2026-12-31T10:00:00Z') },
  ])
  m.samples.mockResolvedValue(4)
  m.quotes.mockResolvedValue(2)
})

describe('getDashboardMetrics', () => {
  it('totals won, lost and open projects', async () => {
    const { stats, winRate, totalProjects, topProducts } = await getDashboardMetrics()
    expect(stats.map((s) => s.detail)).toEqual([
      expect.stringContaining('3 projects'),
      expect.stringContaining('1 project ·'),
      '2 projects',
      'of won and lost projects',
    ])
    expect(winRate).toBe('75%')
    expect(totalProjects).toBe(6)
    expect(topProducts).toEqual([{ name: 'Zinc', revenue: 500 }])
  })

  it('puts each closed project in its India month', async () => {
    const { revenueByMonth } = await getDashboardMetrics()
    expect(revenueByMonth).toHaveLength(12)
    expect(revenueByMonth.at(-1)).toMatchObject({ won: 200000, lost: 0 })
    expect(revenueByMonth.at(-2)).toMatchObject({ won: 0, lost: 40000 })
  })

  it('limits a salesperson to their own records, by the columns that exist', async () => {
    m.roles = ['SALES_EXECUTIVE']
    await getDashboardMetrics()
    expect(m.findMany.mock.calls[0][0].where).toMatchObject({ ownerId: 'u1' })
    expect(m.samples.mock.calls[0][0].where).toMatchObject({ requestedById: 'u1' })
    expect(m.quotes.mock.calls[0][0].where).toMatchObject({ createdById: 'u1' })
  })
})
