import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireApiSession: vi.fn(),
  validateCsrf: vi.fn(),
}))

vi.mock('@/lib/csrf', () => ({ validateCsrf: mocks.validateCsrf }))
vi.mock('@/lib/session', () => ({ requireApiSession: mocks.requireApiSession }))
vi.mock('@/lib/db', () => ({ prisma: {} }))

import { saveSaleAction } from '@/app/sales-tracking/actions'

const session = {
  user: {
    id: 'user-1',
    organizationId: 'org-A',
    permissions: ['sales.create', 'sales.view'],
  },
}

describe('saveSaleAction free-text lines', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.validateCsrf.mockResolvedValue(undefined)
    mocks.requireApiSession.mockResolvedValue(session)
  })

  it('rejects a new free-text line with a catalog-product error', async () => {
    const formData = new FormData()
    formData.set('salespersonId', 'user-1')
    formData.set('customerId', 'customer-1')
    formData.set('saleDate', '2026-12-31')
    formData.set('invoiceNumber', 'INV-001')
    formData.set('moveLeadStage', 'false')
    formData.set('lines', JSON.stringify([{
      productId: '__other__',
      otherProductName: 'Free Product',
      unit: 'kg',
      quantity: 1,
      unitPrice: 10,
      amountPaid: 0,
      paymentStatus: 'PENDING',
      gstRate: 0,
      freightAmount: 0,
      advanceAmount: 0,
      pdcAmount: 0,
    }]))

    const result = await saveSaleAction({}, formData)

    expect(result.fieldErrors).toEqual({
      'lines.0.productId': 'New sales lines must use a catalog product',
    })
  })
})