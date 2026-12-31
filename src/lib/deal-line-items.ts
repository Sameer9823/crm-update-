import { prisma } from '@/lib/db'

export interface DealLineProductInput {
  productId: string | null
}

/**
 * Collect the product ids already on a deal so a deactivated product can be
 * kept when it is not being removed.
 */
export async function getExistingDealItemProductIds(
  dealId: string,
  organizationId: string
): Promise<Set<string>> {
  const rows = await prisma.dealItem.findMany({
    where: { dealId, organizationId },
    select: { productId: true },
  })
  return new Set(rows.map((row) => row.productId).filter((id): id is string => Boolean(id)))
}

/**
 * Validate deal line items before any deal write. Duplicate product ids are
 * collapsed for the lookup; a deactivated product is allowed only when it is
 * already a line on this deal.
 */
export async function validateDealItems(
  organizationId: string,
  lineItems: DealLineProductInput[],
  existingProductIds: Set<string> = new Set()
): Promise<void> {
  const productIds = [...new Set(lineItems.map((item) => item.productId).filter((id): id is string => Boolean(id)))]
  if (productIds.length === 0) return

  const products = await prisma.product.findMany({
    where: { organizationId, id: { in: productIds } },
    select: { id: true, isActive: true, name: true, variant: true },
  })
  const byId = new Map(products.map((product) => [product.id, product]))

  if (productIds.some((id) => !byId.has(id))) {
    throw new Error('One of the selected products no longer exists. Reload the page.')
  }

  const inactive = products.find((product) => !product.isActive && !existingProductIds.has(product.id))
  if (inactive) {
    throw new Error(`"${inactive.name}${inactive.variant ? ` (${inactive.variant})` : ''}" is deactivated and cannot be added.`)
  }
}