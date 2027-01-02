/**
 * Product catalog — the organisation's sellable products.
 *
 * Used by the sales entry form dropdowns and matched by the lead importer's
 * "Products Discussed" column. Products referenced by sales are deactivated
 * (`isActive = false`) rather than deleted so historic sales lines keep their
 * product row and their report labels never go blank.
 *
 * Every query is scoped by organizationId.
 */
import 'server-only'
import type { Prisma } from '@/generated/prisma'
import { prisma } from '@/lib/db'
import { isUniqueConstraintError } from '@/lib/db-errors'
import { requireApiSession } from '@/lib/session'
import { toMoney } from '@/lib/sales-money'
import type { ProductAttributes, ProductOption, ProductRow } from '@/types/sales'

/**
 * Normalize a string for the duplicate key: trim, collapse internal whitespace to single space, lowercase.
 * Null/empty becomes empty string.
 */
export function normalizeProductKey(value: string | null | undefined): string {
  if (!value) return ''
  return value.trim().replace(/\s+/g, ' ').toLowerCase()
}

/**
 * Generate the composite duplicate key for a product.
 * Used for uniqueness checks: name + grade + variant, normalized.
 */
export function makeDuplicateKey(name: string | null | undefined, grade: string | null | undefined, variant: string | null | undefined): string {
  return [normalizeProductKey(name), normalizeProductKey(grade), normalizeProductKey(variant)].join('|')
}

/**
 * Postgres treats NULLs as distinct in a unique index, so
 * @@unique([organizationId, name, variant]) does NOT block two products that
 * share a name and both have a NULL variant. This check closes that gap the
 * same way findOrCreateCompanyByName does for companies.
 */
export function normalizeProductText(value: string | null | undefined): string | null {
  if (!value) return null
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

function mapAttributes(value: unknown): ProductAttributes | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const entries = Object.entries(value as Record<string, unknown>).filter(
    ([, v]) => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'
  )
  if (entries.length === 0) return null
  return Object.fromEntries(entries.map(([k, v]) => [k, String(v)]))
}

function optionalMoney(value: string | number | null | undefined): Prisma.Decimal | null {
  if (value === undefined || value === null || value === '') return null
  return toMoney(value)
}

type ProductWithCount = Prisma.ProductGetPayload<{
  include: { _count: { select: { salesTransactions: true } } }
}>

function mapProduct(row: ProductWithCount, includeCost: boolean): ProductRow {
  return {
    id: row.id,
    name: row.name,
    sku: row.sku,
    category: row.category,
    grade: row.grade,
    variant: row.variant,
    unit: row.unit,
    defaultUnitPrice: row.defaultUnitPrice ? toMoney(row.defaultUnitPrice).toNumber() : null,
    unitCost: includeCost && row.unitCost ? toMoney(row.unitCost).toNumber() : null,
    unitPrice: row.unitPrice ? toMoney(row.unitPrice).toNumber() : null,
    description: row.description,
    attributes: mapAttributes(row.attributes),
    isActive: row.isActive,
    salesCount: row._count.salesTransactions,
    createdAt: row.createdAt.toISOString(),
  }
}

export interface ProductFilters {
  q?: string
  category?: string
  /** undefined = all, true = only active, false = only inactive. */
  isActive?: boolean
}

export async function getProducts(filters: ProductFilters = {}): Promise<ProductRow[]> {
  const session = await requireApiSession()
  const where: Prisma.ProductWhereInput = { organizationId: session.user.organizationId }

  if (filters.isActive !== undefined) where.isActive = filters.isActive
  if (filters.category) where.category = filters.category
  if (filters.q) {
    where.OR = [
      { name: { contains: filters.q, mode: 'insensitive' } },
      { sku: { contains: filters.q, mode: 'insensitive' } },
      { variant: { contains: filters.q, mode: 'insensitive' } },
      { description: { contains: filters.q, mode: 'insensitive' } },
    ]
  }

  const rows = await prisma.product.findMany({
    where,
    orderBy: [{ isActive: 'desc' }, { name: 'asc' }, { variant: 'asc' }],
    include: { _count: { select: { salesTransactions: true } } },
  })

  const includeCost = (session.user.permissions as string[]).includes('products.manage')
  return rows.map(row => mapProduct(row, includeCost))
}

/** Active products only, for dropdowns. */
export async function getActiveProductOptions(): Promise<ProductOption[]> {
  const session = await requireApiSession()
  const includeCost = (session.user.permissions as string[]).includes('products.manage')

  const rows = await prisma.product.findMany({
    where: { organizationId: session.user.organizationId, isActive: true },
    orderBy: [{ name: 'asc' }, { variant: 'asc' }],
    select: {
      id: true,
      name: true,
      variant: true,
      category: true,
      attributes: true,
      unit: true,
      defaultUnitPrice: true,
      unitPrice: true,
      ...(includeCost ? { unitCost: true } : {}),
    },
  })

  const options: ProductOption[] = rows.map((row: any) => ({
    id: row.id,
    name: row.name,
    variant: row.variant,
    category: row.category,
    genericName: row.attributes?.genericName ?? null,
    unit: row.unit,
    defaultUnitPrice: row.defaultUnitPrice ? toMoney(row.defaultUnitPrice).toNumber() : null,
    unitCost: includeCost && row.unitCost ? toMoney(row.unitCost).toNumber() : null,
    unitPrice: row.unitPrice ? toMoney(row.unitPrice).toNumber() : null,
  }))

  return options
}

export async function getProductById(id: string): Promise<ProductRow | null> {
  const session = await requireApiSession()
  const row = await prisma.product.findFirst({
    where: { id, organizationId: session.user.organizationId },
    include: { _count: { select: { salesTransactions: true } } },
  })
  if (!row) return null
  const includeCost = (session.user.permissions as string[]).includes('products.manage')
  return mapProduct(row, includeCost)
}

/** Distinct categories already in use, for the filter dropdown. */
export async function getProductCategories(): Promise<string[]> {
  const session = await requireApiSession()
  const rows = await prisma.product.findMany({
    where: { organizationId: session.user.organizationId },
    select: { category: true },
    distinct: ['category'],
    orderBy: { category: 'asc' },
  })
  return rows.map((r) => r.category).filter((c): c is string => !!c && c.trim() !== '')
}

export class ProductConflictError extends Error {}

/** Insert a product, rejecting a same-org duplicate (name, grade, variant) ignoring case/whitespace. */
export async function createProduct(input: {
  name: string
  sku?: string | null
  category?: string | null
  grade?: string | null
  variant?: string | null
  unit?: string | null
  defaultUnitPrice?: string | number | null
  unitCost?: string | number | null
  unitPrice?: string | number | null
  description?: string | null
  attributes?: ProductAttributes | null
  isActive?: boolean
}): Promise<ProductRow> {
  const session = await requireApiSession()
  const name = input.name.trim()
  const grade = normalizeProductText(input.grade)
  const variant = normalizeProductText(input.variant)

  await assertProductUnique(session.user.organizationId, name, grade, variant)

  const duplicateKey = makeDuplicateKey(input.name, input.grade, input.variant)

  try {
    const row = await prisma.product.create({
      data: {
        organizationId: session.user.organizationId,
        name,
        sku: normalizeProductText(input.sku),
        category: normalizeProductText(input.category),
        grade,
        variant: normalizeProductText(input.variant),
        unit: normalizeProductText(input.unit) ?? 'kg',
        defaultUnitPrice: optionalMoney(input.defaultUnitPrice),
        unitCost: optionalMoney(input.unitCost),
        unitPrice: optionalMoney(input.unitPrice),
        description: normalizeProductText(input.description),
        attributes: (input.attributes ?? null) as Prisma.InputJsonValue | undefined,
        duplicateKey: duplicateKey,
        isActive: input.isActive ?? true,
      },
      include: { _count: { select: { salesTransactions: true } } },
    })
    return mapProduct(row, true)
  } catch (err) {
    if (isUniqueConstraintError(err, 'duplicateKey')) {
      throw new ProductConflictError('A product with the same name, grade, and variant already exists in this catalog.')
    }
    throw err
  }
}

export async function updateProduct(
  id: string,
  input: {
    name: string
    sku?: string | null
    category?: string | null
    grade?: string | null
    variant?: string | null
    unit?: string | null
    defaultUnitPrice?: string | number | null
    unitCost?: string | number | null
    unitPrice?: string | number | null
    description?: string | null
    attributes?: ProductAttributes | null
    isActive?: boolean
  }
): Promise<ProductRow> {
  const session = await requireApiSession()
  const name = input.name.trim()
  const grade = normalizeProductText(input.grade)
  const variant = normalizeProductText(input.variant)

  await assertProductUnique(session.user.organizationId, name, grade, variant, id)

  const duplicateKey = [
    normalizeProductKey(input.name),
    normalizeProductKey(input.grade),
    normalizeProductKey(input.variant)
  ].join('|')

  try {
    const row = await prisma.product.update({
      where: { id, organizationId: session.user.organizationId },
      data: {
        name: input.name.trim(),
        sku: normalizeProductText(input.sku),
        category: normalizeProductText(input.category),
        grade,
        variant,
        unit: normalizeProductText(input.unit) ?? 'kg',
        defaultUnitPrice: optionalMoney(input.defaultUnitPrice),
        unitCost: optionalMoney(input.unitCost),
        unitPrice: optionalMoney(input.unitPrice),
        description: normalizeProductText(input.description),
        attributes: (input.attributes ?? null) as Prisma.InputJsonValue | undefined,
        duplicateKey: [
          normalizeProductKey(input.name),
          normalizeProductKey(input.grade),
          normalizeProductKey(input.variant)
        ].join('|'),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
      include: { _count: { select: { salesTransactions: true } } },
    })
    return mapProduct(row, true)
  } catch (err) {
    if (isUniqueConstraintError(err, 'duplicateKey')) {
      throw new ProductConflictError('A product with the same name, grade, and variant already exists in this catalog.')
    }
    throw err
  }
}

/** Deactivate instead of deleting when sales reference the product. */
export async function deactivateProduct(id: string): Promise<void> {
  const session = await requireApiSession()
  await prisma.product.update({
    where: { id, organizationId: session.user.organizationId },
    data: { isActive: false },
  })
}

export async function reactivateProduct(id: string): Promise<void> {
  const session = await requireApiSession()
  await prisma.product.update({
    where: { id, organizationId: session.user.organizationId },
    data: { isActive: true },
  })
}

/**
 * Hard delete, refused while any sales line references the product. Callers
 * should prefer deactivateProduct — this exists for catalog cleanup only.
 */
export async function deleteProduct(id: string): Promise<{ deleted: boolean; reason?: string }> {
  const session = await requireApiSession()
  const count = await prisma.salesTransaction.count({
    where: { organizationId: session.user.organizationId, productId: id },
  })
  if (count > 0) {
    return {
      deleted: false,
      reason: `This product is used by ${count} sales line${count === 1 ? '' : 's'}. Deactivate it instead so past sales keep their label.`,
    }
  }
  await prisma.product.delete({ where: { id, organizationId: session.user.organizationId } })
  return { deleted: true }
}

/** Create a catalog product from a typed "Other" product name. */
export async function createProductFromOtherName(name: string): Promise<ProductRow | null> {
  const trimmed = name.trim()
  if (!trimmed) return null
  const session = await requireApiSession()

  const existing = await prisma.product.findFirst({
    where: { organizationId: session.user.organizationId, name: { equals: trimmed, mode: 'insensitive' } },
    include: { _count: { select: { salesTransactions: true } } },
  })
  if (existing) return mapProduct(existing, true)

  // The name may already carry a variant ("AlphaExAct™ 1% WD"); split it off so
  // the catalog gets the same (name, variant) shape as the seed data.
  const parts = splitNameAndVariant(trimmed)
  try {
    return await createProduct({ name: parts.name, variant: parts.variant })
  } catch (err) {
    if (err instanceof ProductConflictError) return null
    throw err
  }
}

/** "AlphaExAct™ 1% WD" -> name "AlphaExAct™", variant "1% WD". */
export function splitNameAndVariant(input: string): { name: string; variant: string | null } {
  const trimmed = input.trim()
  const match = /\s+(RD|WD|WS)$/i.exec(trimmed)
  if (match) {
    return { name: trimmed.slice(0, match.index).trim(), variant: trimmed.slice(match.index).trim() }
  }
  return { name: trimmed, variant: null }
}

export async function assertProductUnique(
  organizationId: string,
  name: string,
  grade: string | null,
  variant: string | null,
  excludeId?: string
): Promise<void> {
  const duplicateKey = [
    normalizeProductKey(name),
    normalizeProductKey(grade),
    normalizeProductKey(variant)
  ].join('|')

  const existing = await prisma.product.findFirst({
    where: {
      organizationId,
      duplicateKey: duplicateKey,
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
    select: { id: true, name: true, grade: true, variant: true },
  })
  if (existing) {
    throw new ProductConflictError(
      `A product named "${existing.name}"${existing.grade ? ` (${existing.grade})` : ''}${existing.variant ? ` (${existing.variant})` : ''} already exists in this catalog.`
    )
  }
}
