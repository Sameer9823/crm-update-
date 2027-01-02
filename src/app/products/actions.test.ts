import { beforeEach, describe, expect, it, vi } from 'vitest'
vi.unmock('exceljs')

const mocks = vi.hoisted(() => ({
  requireApiSession: vi.fn(),
  validateCsrf: vi.fn(),
  revalidatePath: vi.fn(),
  createProduct: vi.fn(),
  updateProduct: vi.fn(),
  getProducts: vi.fn(),
}))

vi.mock('@/lib/db', () => ({
  prisma: { product: { findFirst: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn() } },
}))

vi.mock('@/lib/session', () => ({ requireApiSession: mocks.requireApiSession }))
vi.mock('@/lib/csrf', () => ({ validateCsrf: mocks.validateCsrf }))
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }))
vi.mock('@/services/product.service', () => ({
  ProductConflictError: class ProductConflictError extends Error {},
  createProduct: mocks.createProduct,
  updateProduct: mocks.updateProduct,
  getProducts: mocks.getProducts,
  deactivateProduct: vi.fn(),
  reactivateProduct: vi.fn(),
}))

import { prisma } from '@/lib/db'
import {
  listProductsAction,
  createProductAction,
  updateProductAction,
  downloadTemplateAction,
  importProductsPreviewAction,
  confirmProductsImportAction,
} from '@/app/products/actions'

const session = (permissions: string[]) => ({
  user: { id: 'user-1', organizationId: 'org-A', permissions },
})

const fileFrom = (name: string, content: string) =>
  ({ name, arrayBuffer: async () => Buffer.from(content) }) as unknown as File

describe('product actions permissions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.validateCsrf.mockResolvedValue(undefined)
    mocks.getProducts.mockResolvedValue([{ id: 'p1', name: 'Existing' }])
  })

  it('list requires products.view', async () => {
    mocks.requireApiSession.mockResolvedValue(session(['products.view']))
    await expect(listProductsAction()).resolves.toEqual({ products: [{ id: 'p1', name: 'Existing' }] })

    mocks.requireApiSession.mockResolvedValue(session([]))
    await expect(listProductsAction()).resolves.toEqual({ products: [], error: 'You do not have permission to view products.' })
  })

  it('create requires products.manage', async () => {
    const formData = new FormData()
    formData.set('name', 'New Product')
    formData.set('genericName', 'Zinc Oxide')

    mocks.requireApiSession.mockResolvedValue(session(['products.view']))
    await expect(createProductAction(null, formData)).resolves.toEqual({
      fieldErrors: { _: 'You do not have permission to manage products.' },
    })
    expect(mocks.createProduct).not.toHaveBeenCalled()

    mocks.requireApiSession.mockResolvedValue(session(['products.view', 'products.manage']))
    mocks.createProduct.mockResolvedValue({ id: 'p2' })
    await expect(createProductAction(null, formData)).resolves.toEqual({ success: true, createdId: 'p2' })
    expect(mocks.createProduct).toHaveBeenCalledWith({ name: 'New Product', attributes: { genericName: 'Zinc Oxide' } })
  })

  it('update requires products.manage', async () => {
    const formData = new FormData()
    formData.set('id', 'p1')
    formData.set('name', 'Updated')
    formData.set('genericName', 'Zinc')
    vi.mocked(prisma.product.findFirst).mockResolvedValue({
      sku: 'Z1', unit: 'g', defaultUnitPrice: 12, attributes: { shelfLife: '2y' },
    } as never)

    mocks.requireApiSession.mockResolvedValue(session(['products.view']))
    await expect(updateProductAction(null, formData)).resolves.toEqual({
      fieldErrors: { _: 'You do not have permission to manage products.' },
    })
    expect(mocks.updateProduct).not.toHaveBeenCalled()

    mocks.requireApiSession.mockResolvedValue(session(['products.manage']))
    mocks.updateProduct.mockResolvedValue({ id: 'p1' })
    await expect(updateProductAction(null, formData)).resolves.toEqual({ success: true })
    // Columns the screen no longer shows must survive an edit.
    expect(mocks.updateProduct).toHaveBeenCalledWith('p1', expect.objectContaining({
      name: 'Updated', sku: 'Z1', unit: 'g', defaultUnitPrice: '12', attributes: { shelfLife: '2y', genericName: 'Zinc' },
    }))
  })
})

describe('product import template round trip', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.validateCsrf.mockResolvedValue(undefined)
    mocks.requireApiSession.mockResolvedValue(session(['products.view', 'products.manage']))
    mocks.getProducts.mockResolvedValue([])
    mocks.createProduct.mockResolvedValue({ id: 'created' })
  })

  it('downloads the template, imports every saved value, and keeps inactive/false flags', async () => {
    const { csv } = await downloadTemplateAction()
    const preview = await importProductsPreviewAction(fileFrom('products.csv', csv))

    expect(preview.counts).toEqual({ new: 2, duplicate: 0, invalid: 0 })
    expect(preview.rows[0]).toMatchObject({
      name: 'AlphaExAct™ 75%',
      sku: 'SKU001',
      category: 'Nutraceutical',
      grade: 'Food Grade',
      variant: '75%',
      unit: 'kg',
      defaultUnitPrice: 150,
      unitCost: 100,
      unitPrice: 180,
      description: 'High potency alpha extract',
      isActive: true,
      status: 'new',
    })
    expect(preview.rows[1]).toMatchObject({
      name: 'VitExAct™ B12 1%',
      defaultUnitPrice: 250,
      unitCost: 180,
      unitPrice: 300,
      isActive: true,
      status: 'new',
    })

    const result = await confirmProductsImportAction(preview.rows)
    expect(result).toEqual({ created: 2, skipped: 0, errors: [] })

    expect(mocks.createProduct).toHaveBeenNthCalledWith(1, expect.objectContaining({
      name: 'AlphaExAct™ 75%',
      defaultUnitPrice: 150,
      unitCost: 100,
      unitPrice: 180,
      isActive: true,
    }))
    expect(mocks.createProduct).toHaveBeenNthCalledWith(2, expect.objectContaining({
      name: 'VitExAct™ B12 1%',
      defaultUnitPrice: 250,
      unitCost: 180,
      unitPrice: 300,
      isActive: true,
    }))
  })

  it('passes zero prices and inactive flags through to createProduct', async () => {
    const result = await confirmProductsImportAction([
      {
        name: 'Zero Price Product',
        unit: 'kg',
        defaultUnitPrice: 0,
        unitCost: 0,
        unitPrice: 0,
        isActive: false,
      },
    ])

    expect(result.created).toBe(1)
    expect(mocks.createProduct).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Zero Price Product',
      defaultUnitPrice: 0,
      unitCost: 0,
      unitPrice: 0,
      isActive: false,
    }))
  })
})