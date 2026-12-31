import { prisma } from '@/lib/db'

export interface ValidatedLineItem {
  id?: string | null
  productId?: string | null
  productName: string
}

export interface ExistingLineItem {
  id: string
  productId: string | null
  productName: string
}

async function assertActiveProduct(organizationId: string, productId: string): Promise<void> {
  const product = await prisma.product.findFirst({
    where: { id: productId, organizationId, isActive: true },
    select: { id: true },
  })
  if (!product) throw new Error(`Product ${productId} not found or is inactive`)
}

/**
 * Ensure every line references an active product from the organisation.
 *
 * On create there are no existing lines, so every item must carry a product id.
 * On update, lines that already exist (by id, or by position for payloads that
 * omit ids) may keep a free-text name; a changed or new product must still be
 * active and in-org. A line that drops its product entirely is rejected.
 */
export async function assertLineItemsHaveActiveProducts(
  organizationId: string,
  items: ValidatedLineItem[],
  existingItems?: ExistingLineItem[]
): Promise<void> {
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index]
    const byId = item.id ? existingItems?.find((existing) => existing.id === item.id) : undefined
    const existing = byId ?? existingItems?.[index]

    if (item.id && existing) {
      const incomingProductId = item.productId ?? null
      if (incomingProductId === existing.productId) continue
      if (!incomingProductId) throw new Error('Product is required for every line')
      await assertActiveProduct(organizationId, incomingProductId)
      continue
    }

    if (
      existing &&
      !item.productId &&
      !existing.productId &&
      item.productName === existing.productName
    ) {
      continue
    }

    if (!item.productId) throw new Error('Product is required for every line')
    await assertActiveProduct(organizationId, item.productId)
  }
}