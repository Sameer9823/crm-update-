import { describe, it, expect, vi, beforeEach } from 'vitest'
import { prisma } from '@/lib/db'
import { requireApiSession } from '@/lib/session'
import { createProduct, updateProduct, getProducts, getProductById, getActiveProductOptions, assertProductUnique, makeDuplicateKey, normalizeProductKey, normalizeProductText, ProductConflictError } from '@/services/product.service'

vi.mock('@/lib/db', () => ({
  prisma: {
    product: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
    },
  },
}))

vi.mock('@/lib/session', () => ({
  requireApiSession: vi.fn(),
}))

const mockRequireApiSession = vi.mocked(requireApiSession)
const mockProductFindFirst = vi.mocked(prisma.product.findFirst)
const mockProductFindMany = vi.mocked(prisma.product.findMany)
const mockProductCreate = vi.mocked(prisma.product.create)
const mockProductUpdate = vi.mocked(prisma.product.update)

const mockSession = {
  user: {
    id: 'user-1',
    email: 'creator@test.com',
    name: 'Test Creator',
    organizationId: 'org-A',
    permissions: ['products.view', 'products.manage'],
  },
}

beforeEach(() => {
  vi.clearAllMocks()
  mockRequireApiSession.mockResolvedValue(mockSession)
})

describe('normalizeProductKey', () => {
  it('normalizes case and whitespace', () => {
    expect(normalizeProductKey('  AlphaExAct™   75%  ')).toBe('alphaexact™ 75%')
    expect(normalizeProductKey('VitExAct™ B12 1%')).toBe('vitexact™ b12 1%')
    expect(normalizeProductKey('  Test  Product  ')).toBe('test product')
    expect(normalizeProductKey('')).toBe('')
    expect(normalizeProductKey(null)).toBe('')
    expect(normalizeProductKey(undefined)).toBe('')
  })
})

describe('makeDuplicateKey', () => {
  it('combines name, grade, variant with normalization', () => {
    expect(makeDuplicateKey('AlphaExAct', 'Food Grade', '75%')).toBe('alphaexact|food grade|75%')
    expect(makeDuplicateKey('  AlphaExAct  ', '  Food Grade  ', '  75%  ')).toBe('alphaexact|food grade|75%')
    expect(makeDuplicateKey('AlphaExAct', null, '75%')).toBe('alphaexact||75%')
    expect(makeDuplicateKey('AlphaExAct', 'Food Grade', null)).toBe('alphaexact|food grade|')
    expect(makeDuplicateKey('AlphaExAct', null, null)).toBe('alphaexact||')
  })
})

describe('normalizeProductText', () => {
  it('trims and returns null for empty', () => {
    expect(normalizeProductText('  Test  ')).toBe('Test')
    expect(normalizeProductText('')).toBeNull()
    expect(normalizeProductText('   ')).toBeNull()
    expect(normalizeProductText(null)).toBeNull()
    expect(normalizeProductText(undefined)).toBeNull()
  })
})

describe('makeDuplicateKey consistency with migration backfill', () => {
  it('produces same key as migration backfill SQL', () => {
    // Migration uses: lower(trim(regexp_replace(name, '\s+', ' ', 'g'))) || '|' || lower(trim(coalesce(grade, ''))) || '|' || lower(trim(coalesce(variant, '')))
    // Our function uses: normalizeProductKey(name) + '|' + normalizeProductKey(grade) + '|' + normalizeProductKey(variant)
    // where normalizeProductKey = trim().replace(/\s+/g, ' ').toLowerCase()
    
    const testCases = [
      { name: 'AlphaExAct™ 75%', grade: 'Food Grade', variant: '75%' },
      { name: '  AlphaExAct™   75%  ', grade: '  Food Grade  ', variant: '  75%  ' },
      { name: 'AlphaExAct', grade: null, variant: '75%' },
      { name: 'Test', grade: '', variant: '' },
      { name: 'Test', grade: null, variant: null },
      { name: '  Multiple   Spaces  ', grade: '  Food   Grade  ', variant: '  75  %  ' },
    ]

    for (const tc of testCases) {
      const expected = [
        tc.name?.trim().replace(/\s+/g, ' ').toLowerCase() ?? '',
        tc.grade?.trim().replace(/\s+/g, ' ').toLowerCase() ?? '',
        tc.variant?.trim().replace(/\s+/g, ' ').toLowerCase() ?? '',
      ].join('|')
      
      expect(makeDuplicateKey(tc.name, tc.grade, tc.variant)).toBe(expected)
    }
  })
})

describe('assertProductUnique', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockRequireApiSession.mockResolvedValue(mockSession)
  })

  it('throws ProductConflictError when duplicate exists', async () => {
    mockProductFindFirst.mockResolvedValue({
      id: 'existing-1',
      name: 'AlphaExAct',
      grade: 'Food Grade',
      variant: '75%',
    })

    await expect(assertProductUnique('org-A', 'AlphaExAct', 'Food Grade', '75%')).rejects.toThrow(ProductConflictError)
    expect(mockProductFindFirst).toHaveBeenCalledWith({
      where: {
        organizationId: 'org-A',
        duplicateKey: 'alphaexact|food grade|75%',
      },
      select: { id: true, name: true, grade: true, variant: true },
    })
  })

  it('allows same name with different grade', async () => {
    mockProductFindFirst.mockResolvedValue(null)

    await expect(assertProductUnique('org-A', 'AlphaExAct', 'Pharma Grade', '75%')).resolves.toBeUndefined()
    expect(mockProductFindFirst).toHaveBeenCalledWith({
      where: {
        organizationId: 'org-A',
        duplicateKey: 'alphaexact|pharma grade|75%',
      },
      select: { id: true, name: true, grade: true, variant: true },
    })
  })

  it('allows same name with different variant', async () => {
    mockProductFindFirst.mockResolvedValue(null)

    await expect(assertProductUnique('org-A', 'AlphaExAct', 'Food Grade', '1%')).resolves.toBeUndefined()
  })

  it('excludes current product when updating', async () => {
    mockProductFindFirst.mockResolvedValue(null)

    await assertProductUnique('org-A', 'AlphaExAct', 'Food Grade', '75%', 'prod-1')

    expect(mockProductFindFirst).toHaveBeenCalledWith({
      where: {
        organizationId: 'org-A',
        duplicateKey: 'alphaexact|food grade|75%',
        id: { not: 'prod-1' },
      },
      select: { id: true, name: true, grade: true, variant: true },
    })
  })
})

describe('createProduct', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockRequireApiSession.mockResolvedValue(mockSession)
  })

  it('creates product with duplicateKey', async () => {
    mockProductCreate.mockResolvedValue({
      id: 'prod-1',
      name: 'Test Product',
      sku: 'SKU-001',
      category: 'Nutraceutical',
      grade: 'Food Grade',
      variant: '75%',
      unit: 'kg',
      defaultUnitPrice: 150,
      unitCost: 100,
      unitPrice: 180,
      description: 'Test',
      attributes: null,
      isActive: true,
      _count: { salesTransactions: 0 },
      createdAt: new Date(),
    })

    const result = await createProduct({
      name: 'Test Product',
      sku: 'SKU-001',
      category: 'Nutraceutical',
      grade: 'Food Grade',
      variant: '75%',
      unit: 'kg',
      defaultUnitPrice: 150,
      unitCost: 100,
      unitPrice: 180,
    })

    expect(result).toMatchObject({
      id: 'prod-1',
      name: 'Test Product',
      grade: 'Food Grade',
      variant: '75%',
    })
    expect(mockProductCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        duplicateKey: 'test product|food grade|75%',
      }),
    }))
  })

  it('throws ProductConflictError for duplicate', async () => {
    const mockError = new Error('Unique constraint failed')
    ;(mockError as any).code = 'P2002'
    ;(mockError as any).meta = { driverAdapterError: { cause: { constraint: { index: 'duplicateKey' } } } }
    mockProductCreate.mockRejectedValue(mockError)

    await expect(createProduct({
      name: 'Duplicate Product',
      grade: 'Food Grade',
      variant: '75%',
    })).rejects.toThrow(ProductConflictError)
  })

  it('persists isActive and zero prices', async () => {
    mockProductCreate.mockResolvedValue({
      id: 'prod-zero',
      name: 'Zero Product',
      sku: null,
      category: null,
      grade: null,
      variant: null,
      unit: 'kg',
      defaultUnitPrice: 150,
      unitCost: 100,
      unitPrice: 180,
      description: null,
      attributes: null,
      isActive: false,
      _count: { salesTransactions: 0 },
      createdAt: new Date(),
    })

    const result = await createProduct({
      name: 'Zero Product',
      unit: 'kg',
      defaultUnitPrice: 0,
      unitCost: 0,
      unitPrice: 0,
      isActive: false,
    })

    expect(result.isActive).toBe(false)
    const data = mockProductCreate.mock.calls[0][0].data
    expect(data.isActive).toBe(false)
    expect(data.defaultUnitPrice.toNumber()).toBe(0)
    expect(data.unitCost.toNumber()).toBe(0)
    expect(data.unitPrice.toNumber()).toBe(0)
  })
})

describe('updateProduct', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockRequireApiSession.mockResolvedValue(mockSession)
  })

  it('maps duplicateKey driver-adapter constraint object to ProductConflictError', async () => {
    mockProductFindFirst.mockResolvedValue(null)
    const mockError = new Error('Unique constraint failed')
    ;(mockError as any).code = 'P2002'
    ;(mockError as any).meta = { driverAdapterError: { cause: { constraint: { index: 'duplicateKey' } } } }
    mockProductUpdate.mockRejectedValue(mockError)

    await expect(updateProduct('prod-1', { name: 'Renamed', unit: 'kg' })).rejects.toThrow(ProductConflictError)
  })

  it('persists zero prices and isActive', async () => {
    mockProductFindFirst.mockResolvedValue(null)
    mockProductUpdate.mockResolvedValue({
      id: 'prod-1',
      name: 'Updated',
      sku: null,
      category: null,
      grade: null,
      variant: null,
      unit: 'kg',
      defaultUnitPrice: 150,
      unitCost: 100,
      unitPrice: 180,
      description: null,
      attributes: null,
      isActive: false,
      _count: { salesTransactions: 0 },
      createdAt: new Date(),
    })

    const result = await updateProduct('prod-1', {
      name: 'Updated',
      unit: 'kg',
      defaultUnitPrice: 0,
      unitCost: 0,
      unitPrice: 0,
      isActive: false,
    })

    expect(result.isActive).toBe(false)
    const data = mockProductUpdate.mock.calls[0][0].data
    expect(data.defaultUnitPrice.toNumber()).toBe(0)
    expect(data.unitCost.toNumber()).toBe(0)
    expect(data.unitPrice.toNumber()).toBe(0)
    expect(data.isActive).toBe(false)
  })
})

describe('getProducts', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockRequireApiSession.mockResolvedValue(mockSession)
  })

  it('returns products with unitCost when user has products.manage', async () => {
    mockRequireApiSession.mockResolvedValue({
      ...mockSession,
      user: { ...mockSession.user, permissions: ['products.view', 'products.manage'] },
    })

    mockProductFindMany.mockResolvedValue([
      { id: 'p1', name: 'Product 1', sku: null, category: 'Cat', grade: 'Grade', variant: 'Var', unit: 'kg', defaultUnitPrice: 100, unitCost: 50, unitPrice: 150, description: null, attributes: null, isActive: true, _count: { salesTransactions: 0 }, createdAt: new Date(), organizationId: 'org-A' },
    ])

    const products = await getProducts()
    expect(products[0]).toHaveProperty('unitCost', 50)
  })

  it('excludes unitCost when user lacks products.manage', async () => {
    mockRequireApiSession.mockResolvedValue({
      ...mockSession,
      user: { ...mockSession.user, permissions: ['products.view'] },
    })

    mockProductFindMany.mockResolvedValue([
      { id: 'p1', name: 'Product 1', sku: null, category: 'Cat', grade: 'Grade', variant: 'Var', unit: 'kg', defaultUnitPrice: 100, unitCost: 50, unitPrice: 150, description: null, attributes: null, isActive: true, _count: { salesTransactions: 0 }, createdAt: new Date(), organizationId: 'org-A' },
    ])

    const products = await getProducts()
    expect(products[0]).toHaveProperty('unitCost', null)
  })
})

describe('getProductById', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockRequireApiSession.mockResolvedValue(mockSession)
  })

  it('includes unitCost for products.manage', async () => {
    mockRequireApiSession.mockResolvedValue({
      ...mockSession,
      user: { ...mockSession.user, permissions: ['products.view', 'products.manage'] },
    })

    mockProductFindFirst.mockResolvedValue({
      id: 'p1',
      name: 'Product 1',
      sku: null,
      category: 'Cat',
      grade: 'Grade',
      variant: 'Var',
      unit: 'kg',
      defaultUnitPrice: 100,
      unitCost: 50,
      unitPrice: 150,
      description: null,
      attributes: null,
      isActive: true,
      _count: { salesTransactions: 0 },
      createdAt: new Date(),
      organizationId: 'org-A',
    })

    const product = await getProductById('p1')
    expect(product).toHaveProperty('unitCost', 50)
  })

  it('excludes unitCost for products.view only', async () => {
    mockRequireApiSession.mockResolvedValue({
      ...mockSession,
      user: { ...mockSession.user, permissions: ['products.view'] },
    })

    mockProductFindFirst.mockResolvedValue({
      id: 'p1',
      name: 'Product 1',
      sku: null,
      category: 'Cat',
      grade: 'Grade',
      variant: 'Var',
      unit: 'kg',
      defaultUnitPrice: 100,
      unitCost: 50,
      unitPrice: 150,
      description: null,
      attributes: null,
      isActive: true,
      _count: { salesTransactions: 0 },
      createdAt: new Date(),
      organizationId: 'org-A',
    })

    const product = await getProductById('p1')
    expect(product).toHaveProperty('unitCost', null)
  })
})

describe('getActiveProductOptions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockRequireApiSession.mockResolvedValue(mockSession)
  })

  it('does not include a free-text sentinel option', async () => {
    mockProductFindMany.mockResolvedValue([
      { id: 'p1', name: 'Real Product', variant: null, category: null, unit: 'kg', defaultUnitPrice: 100, unitPrice: 100, unitCost: 50 },
    ])

    const options = await getActiveProductOptions()

    expect(options).toHaveLength(1)
    expect(options[0]).toMatchObject({ id: 'p1', name: 'Real Product' })
    expect(options.some((option) => option.id === '__other__' || option.id === 'Other')).toBe(false)
  })
})