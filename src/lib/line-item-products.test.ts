import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ productFindFirst: vi.fn() }))

vi.mock('@/lib/db', () => ({
  prisma: { product: { findFirst: mocks.productFindFirst } },
}))

import { assertLineItemsHaveActiveProducts } from '@/lib/line-item-products'

const existing = (overrides: Record<string, any> = {}) => ({
  id: 'item-1',
  productId: 'p1',
  productName: 'Old Product',
  ...overrides,
})

describe('assertLineItemsHaveActiveProducts', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.productFindFirst.mockResolvedValue({ id: 'p1' })
  })

  it('rejects a create line without a product', async () => {
    await expect(
      assertLineItemsHaveActiveProducts('org-A', [{ productId: null, productName: 'Free text' }])
    ).rejects.toThrow('Product is required for every line')
    expect(mocks.productFindFirst).not.toHaveBeenCalled()
  })

  it('rejects a create line whose product is missing or inactive', async () => {
    mocks.productFindFirst.mockResolvedValue(null)
    await expect(
      assertLineItemsHaveActiveProducts('org-A', [{ productId: 'p1', productName: 'X' }])
    ).rejects.toThrow('Product p1 not found or is inactive')
    expect(mocks.productFindFirst).toHaveBeenCalledWith({
      where: { id: 'p1', organizationId: 'org-A', isActive: true },
      select: { id: true },
    })
  })

  it('accepts an active create product scoped to the organisation', async () => {
    await assertLineItemsHaveActiveProducts('org-A', [{ productId: 'p1', productName: 'X' }])
    expect(mocks.productFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ organizationId: 'org-A', isActive: true }) })
    )
  })

  it('allows an unchanged legacy free-text line by id on update', async () => {
    await assertLineItemsHaveActiveProducts(
      'org-A',
      [{ id: 'item-1', productId: null, productName: 'Old Free Text' }],
      [existing({ productId: null, productName: 'Old Free Text' })]
    )
    expect(mocks.productFindFirst).not.toHaveBeenCalled()
  })

  it('allows an unchanged inactive product line by id on update', async () => {
    await assertLineItemsHaveActiveProducts(
      'org-A',
      [{ id: 'item-1', productId: 'p1', productName: 'Old Product' }],
      [existing({ productId: 'p1', productName: 'Old Product' })]
    )
    expect(mocks.productFindFirst).not.toHaveBeenCalled()
  })

  it('rejects changing a line to a deactivated product on update', async () => {
    mocks.productFindFirst.mockResolvedValue(null)
    await expect(
      assertLineItemsHaveActiveProducts(
        'org-A',
        [{ id: 'item-1', productId: 'p1', productName: 'Old Product' }],
        [existing({ id: 'item-1', productId: 'p2', productName: 'Other' })]
      )
    ).rejects.toThrow('Product p1 not found or is inactive')
  })

  it('rejects a new free-text line appended on update', async () => {
    await expect(
      assertLineItemsHaveActiveProducts(
        'org-A',
        [
          { id: 'item-1', productId: 'p1', productName: 'Old Product' },
          { id: 'item-2', productId: null, productName: 'Brand New Free Text' },
        ],
        [existing({ id: 'item-1', productId: 'p1', productName: 'Old Product' })]
      )
    ).rejects.toThrow('Product is required for every line')
  })

  it('allows an unchanged legacy free-text line by position when ids are omitted', async () => {
    await assertLineItemsHaveActiveProducts(
      'org-A',
      [{ productId: null, productName: 'Old Free Text' }],
      [existing({ id: 'item-1', productId: null, productName: 'Old Free Text' })]
    )
    expect(mocks.productFindFirst).not.toHaveBeenCalled()
  })

  it('revalidates matching lines when ids are omitted and accepts a new active product', async () => {
    await assertLineItemsHaveActiveProducts(
      'org-A',
      [
        { productId: 'p1', productName: 'Old Product' },
        { productId: 'p2', productName: 'New Product' },
      ],
      [existing({ id: 'item-1', productId: 'p1', productName: 'Old Product' })]
    )
    expect(mocks.productFindFirst).toHaveBeenCalledTimes(2)
    expect(mocks.productFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ id: 'p2', organizationId: 'org-A', isActive: true }) })
    )
  })
})