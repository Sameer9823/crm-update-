import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  productFindMany: vi.fn(),
  dealItemFindMany: vi.fn(),
}))

vi.mock('@/lib/db', () => ({
  prisma: {
    product: { findMany: mocks.productFindMany },
    dealItem: { findMany: mocks.dealItemFindMany },
  },
}))

import { getExistingDealItemProductIds, validateDealItems } from '@/lib/deal-line-items'

describe('validateDealItems', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('accepts an empty line list without querying products', async () => {
    await validateDealItems('org-A', [])
    expect(mocks.productFindMany).not.toHaveBeenCalled()
  })

  it('rejects a product from another organisation or deleted', async () => {
    mocks.productFindMany.mockResolvedValue([{ id: 'p1', isActive: true, name: 'P1', variant: null }])
    await expect(
      validateDealItems('org-A', [{ productId: 'p1' }, { productId: 'p2' }])
    ).rejects.toThrow('One of the selected products no longer exists')
    expect(mocks.productFindMany).toHaveBeenCalledWith({
      where: { organizationId: 'org-A', id: { in: ['p1', 'p2'] } },
      select: { id: true, isActive: true, name: true, variant: true },
    })
  })

  it('rejects a deactivated product that is not on the deal', async () => {
    mocks.productFindMany.mockResolvedValue([
      { id: 'p1', isActive: true, name: 'Active', variant: null },
      { id: 'p2', isActive: false, name: 'Old', variant: 'X' },
    ])
    await expect(
      validateDealItems('org-A', [{ productId: 'p1' }, { productId: 'p2' }])
    ).rejects.toThrow('"Old (X)" is deactivated and cannot be added.')
  })

  it('allows a deactivated product that is already on the deal', async () => {
    mocks.productFindMany.mockResolvedValue([
      { id: 'p1', isActive: true, name: 'Active', variant: null },
      { id: 'p2', isActive: false, name: 'Old', variant: 'X' },
    ])
    await expect(
      validateDealItems('org-A', [{ productId: 'p1' }, { productId: 'p2' }], new Set(['p2']))
    ).resolves.toBeUndefined()
  })

  it('collapses duplicate product ids before the lookup', async () => {
    mocks.productFindMany.mockResolvedValue([{ id: 'p1', isActive: true, name: 'P1', variant: null }])
    await expect(
      validateDealItems('org-A', [{ productId: 'p1' }, { productId: 'p1' }, { productId: 'p1' }])
    ).resolves.toBeUndefined()
    expect(mocks.productFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ id: { in: ['p1'] } }) })
    )
  })

  it('collects existing deal line product ids', async () => {
    mocks.dealItemFindMany.mockResolvedValue([{ productId: 'p1' }, { productId: null }, { productId: 'p2' }])
    await expect(getExistingDealItemProductIds('deal-1', 'org-A')).resolves.toEqual(new Set(['p1', 'p2']))
    expect(mocks.dealItemFindMany).toHaveBeenCalledWith({
      where: { dealId: 'deal-1', organizationId: 'org-A' },
      select: { productId: true },
    })
  })
})