import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const tx = {
    salesTransaction: { deleteMany: vi.fn(), createMany: vi.fn() },
    auditLog: { create: vi.fn() },
  }
  const prisma = {
    salesTransaction: { findMany: vi.fn(), findFirst: vi.fn() },
    company: { findFirst: vi.fn() },
    user: { findFirst: vi.fn() },
    product: { findMany: vi.fn() },
    $transaction: vi.fn(async (callback: (txClient: typeof tx) => Promise<unknown>) => callback(tx)),
  }
  return { requireApiSession: vi.fn(), validateCsrf: vi.fn(), prisma, tx }
})

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/csrf', () => ({ validateCsrf: mocks.validateCsrf }))
vi.mock('@/lib/session', () => ({ requireApiSession: mocks.requireApiSession }))
vi.mock('@/lib/db', () => ({ prisma: mocks.prisma }))

import { saveSaleAction, updateSaleAction } from '@/app/sales-tracking/actions'

const session = {
  user: {
    id: 'user-1',
    organizationId: 'org-A',
    permissions: ['sales.create', 'sales.view'],
  },
}

const updateSession = {
  user: {
    id: 'user-1',
    organizationId: 'org-A',
    permissions: ['sales.update', 'sales.view'],
  },
}

const formData = (overrides: Record<string, string>, lines: unknown[]) => {
  const data = new FormData()
  data.set('salespersonId', 'user-1')
  data.set('customerId', 'customer-1')
  data.set('saleDate', '2026-12-31')
  data.set('invoiceNumber', 'INV-001')
  data.set('moveLeadStage', 'false')
  data.set('lines', JSON.stringify(lines))
  for (const [key, value] of Object.entries(overrides)) data.set(key, value)
  return data
}

const otherLine = (id: string, name: string) => ({
  id,
  productId: '__other__',
  otherProductName: name,
  unit: 'kg',
  quantity: 1,
  unitPrice: 10,
  amountPaid: 0,
  paymentStatus: 'PENDING',
})

const catalogLine = (id: string, productId: string) => ({
  id,
  productId,
  otherProductName: '',
  unit: 'kg',
  quantity: 1,
  unitPrice: 10,
  amountPaid: 0,
  paymentStatus: 'PENDING',
})

describe('saveSaleAction free-text lines', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.validateCsrf.mockResolvedValue(undefined)
    mocks.requireApiSession.mockResolvedValue(session)
    mocks.prisma.salesTransaction.findMany.mockResolvedValue([])
    mocks.prisma.salesTransaction.findFirst.mockResolvedValue(null)
    mocks.prisma.company.findFirst.mockResolvedValue({ id: 'customer-1' })
    mocks.prisma.user.findFirst.mockResolvedValue({ id: 'user-1' })
    mocks.prisma.product.findMany.mockResolvedValue([])
    mocks.tx.salesTransaction.deleteMany.mockResolvedValue({ count: 1 })
    mocks.tx.salesTransaction.createMany.mockResolvedValue({ count: 1 })
    mocks.tx.auditLog.create.mockResolvedValue({})
  })

  it('rejects a new free-text line with a catalog-product error', async () => {
    const data = formData({}, [otherLine('', 'Free Product')])

    const result = await saveSaleAction({}, data)

    expect(result.fieldErrors).toEqual({
      'lines.0.productId': 'New sales lines must use a catalog product',
    })
  })

  it('keeps an existing typed-name line when editing', async () => {
    mocks.requireApiSession.mockResolvedValue(updateSession)
    mocks.prisma.salesTransaction.findMany.mockResolvedValue([
      { id: 'line-1', productId: null, otherProductName: 'Existing Free Text' },
    ])
    mocks.prisma.salesTransaction.findFirst.mockImplementation(({ where }) => {
      if (where?.invoiceKey) return Promise.resolve(null)
      if (where?.groupId) return Promise.resolve({ id: 'line-1' })
      return Promise.resolve(null)
    })

    const result = await updateSaleAction({}, formData({ groupId: 'grp-1' }, [otherLine('line-1', 'Existing Free Text')]))

    expect(result.success).toBe(true)
    expect(mocks.tx.salesTransaction.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ groupId: 'grp-1', productId: null, otherProductName: 'Existing Free Text' })],
    })
  })

  it('rejects a new free-text line that carries an unknown id while editing', async () => {
    mocks.requireApiSession.mockResolvedValue(updateSession)
    mocks.prisma.salesTransaction.findMany.mockResolvedValue([
      { id: 'line-1', productId: 'prod-1', otherProductName: null },
    ])

    const result = await updateSaleAction({}, formData({ groupId: 'grp-1' }, [otherLine('line-2', 'New Free Text')]))

    expect(result.fieldErrors).toEqual({
      'lines.0.productId': 'New sales lines must use a catalog product',
    })
    expect(mocks.tx.salesTransaction.createMany).not.toHaveBeenCalled()
  })

  it('rejects a newly added free-text line without an id while editing', async () => {
    mocks.requireApiSession.mockResolvedValue(updateSession)
    mocks.prisma.salesTransaction.findMany.mockResolvedValue([
      { id: 'line-1', productId: null, otherProductName: 'Existing Free Text' },
    ])

    const result = await updateSaleAction({}, formData({ groupId: 'grp-1' }, [otherLine('', 'Brand New')]))

    expect(result.fieldErrors).toEqual({
      'lines.0.productId': 'New sales lines must use a catalog product',
    })
    expect(mocks.tx.salesTransaction.createMany).not.toHaveBeenCalled()
  })

  it('allows a new catalog line while editing', async () => {
    mocks.requireApiSession.mockResolvedValue(updateSession)
    mocks.prisma.salesTransaction.findMany.mockResolvedValue([
      { id: 'line-1', productId: null, otherProductName: 'Existing Free Text' },
    ])
    mocks.prisma.product.findMany.mockResolvedValue([
      { id: 'prod-1', name: 'Catalog Product', variant: null, isActive: true },
    ])
    mocks.prisma.salesTransaction.findFirst.mockImplementation(({ where }) => {
      if (where?.invoiceKey) return Promise.resolve(null)
      if (where?.groupId) return Promise.resolve({ id: 'line-1' })
      return Promise.resolve(null)
    })

    const result = await updateSaleAction({}, formData({ groupId: 'grp-1' }, [catalogLine('', 'prod-1')]))

    expect(result.success).toBe(true)
    expect(mocks.tx.salesTransaction.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ groupId: 'grp-1', productId: 'prod-1', otherProductName: null })],
    })
  })
})