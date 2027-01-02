'use server'

import { validateCsrf } from '@/lib/csrf'
import { z } from 'zod'
import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/db'
import { requireApiSession } from '@/lib/session'
import { logAudit } from '@/lib/audit-log'
import { ProductConflictError, createProduct, updateProduct, deactivateProduct, reactivateProduct, deleteProduct, getProducts } from '@/services/product.service'
import { parseProductFile, productImportKey } from '@/lib/product-import'

// The product master screen edits only these two. Imports can still set the rest.
const schema = z.object({
  name: z.string().trim().min(1, 'Product name is required'),
  genericName: z.string().trim().optional(),
})

export interface ProductFormState {
  error?: string
  fieldErrors?: Record<string, string>
  success?: boolean
  createdId?: string
}

async function assertManagePermission() {
  const session = await requireApiSession()
  if (!(session.user.permissions as string[]).includes('products.manage')) {
    throw new Error('You do not have permission to manage products.')
  }
  return session
}

async function assertViewPermission() {
  const session = await requireApiSession()
  if (!(session.user.permissions as string[]).includes('products.view')) {
    throw new Error('You do not have permission to view products.')
  }
  return session
}

export async function listProductsAction(): Promise<{ products: Awaited<ReturnType<typeof import('@/services/product.service').getProducts>>; error?: string }> {
  try {
    await assertViewPermission()
    const { getProducts } = await import('@/services/product.service')
    const products = await getProducts({ isActive: undefined })
    return { products }
  } catch (err) {
    return { products: [], error: err instanceof Error ? err.message : 'Failed to load products' }
  }
}

export async function createProductAction(_prev: unknown, formData: FormData): Promise<ProductFormState> {
  await validateCsrf()
  const session = await requireApiSession()
  if (!(session.user.permissions as string[]).includes('products.manage')) {
    return { fieldErrors: { _: 'You do not have permission to manage products.' } }
  }

  const parsed = schema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { fieldErrors: { name: parsed.error.issues[0].message } }
  const { name, genericName } = parsed.data

  try {
    const product = await createProduct({ name, attributes: genericName ? { genericName } : null })
    revalidatePath('/products')
    return { success: true, createdId: product.id }
  } catch (err) {
    if (err instanceof Error && err.message.includes('already exists')) return { fieldErrors: { name: err.message } }
    return { error: err instanceof Error ? err.message : 'Failed to create product' }
  }
}

export async function updateProductAction(_prev: unknown, formData: FormData): Promise<ProductFormState> {
  await validateCsrf()
  const session = await requireApiSession()
  if (!(session.user.permissions as string[]).includes('products.manage')) {
    return { fieldErrors: { _: 'You do not have permission to manage products.' } }
  }

  const parsed = schema.extend({ id: z.string().min(1) }).safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { fieldErrors: { name: parsed.error.issues[0].message } }
  const { id, name, genericName } = parsed.data

  try {
    // updateProduct replaces every column, so start from what is stored.
    const current = await prisma.product.findFirst({ where: { id, organizationId: session.user.organizationId } })
    if (!current) return { error: 'Product not found.' }
    const attributes = { ...(current.attributes as Record<string, string> | null) }
    if (genericName) attributes.genericName = genericName
    else delete attributes.genericName

    await updateProduct(id, {
      name,
      sku: current.sku,
      category: current.category,
      grade: current.grade,
      variant: current.variant,
      unit: current.unit,
      defaultUnitPrice: current.defaultUnitPrice?.toString(),
      unitCost: current.unitCost?.toString(),
      unitPrice: current.unitPrice?.toString(),
      description: current.description,
      attributes,
    })
    revalidatePath('/products')
    return { success: true }
  } catch (err) {
    if (err instanceof Error && err.message.includes('already exists')) return { fieldErrors: { name: err.message } }
    return { error: err instanceof Error ? err.message : 'Failed to update product' }
  }
}

export async function setProductActiveAction(id: string, isActive: boolean) {
  await validateCsrf()
  const session = await requireApiSession()
  if (!(session.user.permissions as string[]).includes('products.manage')) {
    throw new Error('You do not have permission to manage products.')
  }
  await (isActive ? reactivateProduct(id) : deactivateProduct(id))
  revalidatePath('/products')
  return { success: true }
}

export async function deleteProductAction(id: string) {
  await validateCsrf()
  const session = await requireApiSession()
  if (!(session.user.permissions as string[]).includes('products.manage')) {
    throw new Error('You do not have permission to manage products.')
  }
  const result = await deleteProduct(id)
  if (!result.deleted) {
    throw new Error(result.reason ?? 'This product cannot be deleted.')
  }
  await logAudit({ organizationId: session.user.organizationId, actorId: session.user.id, action: 'DELETE', resource: 'product', resourceId: id, metadata: { organizationId: session.user.organizationId } })
  revalidatePath('/products')
  return { success: true }
}

export async function importProductsPreviewAction(file: File): Promise<{
  rows: Array<{ row: number; name: string; sku?: string; category?: string; grade?: string; variant?: string; unit?: string; defaultUnitPrice?: number; unitCost?: number; unitPrice?: number; description?: string; isActive: boolean; status: 'new' | 'duplicate' | 'invalid'; reason?: string }>
  counts: { new: number; duplicate: number; invalid: number }
  error?: string
}> {
  try {
    await validateCsrf()
    const session = await requireApiSession()
    if (!(session.user.permissions as string[]).includes('products.manage')) {
      throw new Error('You do not have permission to import products.')
    }

    const parsedRows = await parseProductFile(file)
    const existingProducts = await getProducts({ isActive: undefined })

    const results = parsedRows.map((row) => {
      if (row.status !== 'new') return row
      const duplicate = existingProducts.find(
        (product) =>
          productImportKey(product.name, product.grade, product.variant) ===
          productImportKey(row.name, row.grade, row.variant)
      )
      if (!duplicate) return row
      return {
        ...row,
        status: 'duplicate' as const,
        reason: `Duplicate of existing product "${duplicate.name}"${duplicate.grade ? ` (${duplicate.grade})` : ''}${duplicate.variant ? ` (${duplicate.variant})` : ''}`,
      }
    })

    const counts = {
      new: results.filter((row) => row.status === 'new').length,
      duplicate: results.filter((row) => row.status === 'duplicate').length,
      invalid: results.filter((row) => row.status === 'invalid').length,
    }

    return { rows: results, counts }
  } catch (err) {
    return { rows: [], counts: { new: 0, duplicate: 0, invalid: 0 }, error: err instanceof Error ? err.message : 'Failed to process import' }
  }
}

export async function confirmProductsImportAction(rows: Array<{ name: string; sku?: string; category?: string; grade?: string; variant?: string; unit?: string; defaultUnitPrice?: number; unitCost?: number; unitPrice?: number; description?: string; isActive: boolean }>) {
  await validateCsrf()
  const session = await requireApiSession()
  if (!(session.user.permissions as string[]).includes('products.manage')) {
    throw new Error('You do not have permission to import products.')
  }

  const { createProduct } = await import('@/services/product.service')
  const { productImportKey } = await import('@/lib/product-import')

  const seenKeys = new Set<string>()
  const validRows = rows.flatMap((row) => {
    if (!row.name?.trim()) return []
    const isActive = row.isActive === undefined ? true : row.isActive
    if (typeof isActive !== 'boolean') return []
    if (row.defaultUnitPrice != null && (!Number.isFinite(row.defaultUnitPrice) || row.defaultUnitPrice < 0)) return []
    if (row.unitCost != null && (!Number.isFinite(row.unitCost) || row.unitCost < 0)) return []
    if (row.unitPrice != null && (!Number.isFinite(row.unitPrice) || row.unitPrice < 0)) return []
    const key = productImportKey(row.name, row.grade, row.variant)
    if (seenKeys.has(key)) return []
    seenKeys.add(key)
    return [{ ...row, isActive }]
  })

  let created = 0
  let skipped = 0
  const errors: string[] = []

  for (const row of validRows) {
    try {
      await createProduct({
        name: row.name,
        sku: row.sku ?? null,
        category: row.category ?? null,
        grade: row.grade ?? null,
        variant: row.variant ?? null,
        unit: row.unit ?? 'kg',
        defaultUnitPrice: row.defaultUnitPrice ?? null,
        unitCost: row.unitCost ?? null,
        unitPrice: row.unitPrice ?? null,
        description: row.description ?? null,
        isActive: row.isActive,
      })
      created++
    } catch (err) {
      if (err instanceof Error && err.message.includes('already exists')) {
        skipped++
      } else {
        errors.push(`${row.name}: ${err instanceof Error ? err.message : 'Unknown error'}`)
      }
    }
  }

  revalidatePath('/products')
  return { created, skipped, errors }
}

export async function downloadTemplateAction(): Promise<{ csv: string; xlsxBase64?: string }> {
  await validateCsrf()
  const session = await requireApiSession()
  if (!(session.user.permissions as string[]).includes('products.manage')) {
    throw new Error('You do not have permission to download the template.')
  }

  const headers = ['name', 'sku', 'category', 'grade', 'variant', 'unit', 'defaultUnitPrice', 'unitCost', 'unitPrice', 'description', 'isActive']
  const csv = headers.join(',') + '\n' + [
    ['AlphaExAct™ 75%', 'SKU001', 'Nutraceutical', 'Food Grade', '75%', 'kg', '150', '100', '180', 'High potency alpha extract', 'true'],
    ['VitExAct™ B12 1%', 'SKU002', 'Nutraceutical', 'Pharma Grade', '1%', 'kg', '250', '180', '300', 'Vitamin B12 complex', 'true'],
  ].map(row => row.map(v => `"${v}"`).join(',')).join('\n')

  return { csv }
}