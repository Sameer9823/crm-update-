import { productOptionLabel } from '@/types/sales'

// A project stores product names as text. This finds the catalog row for a name,
// so the sample and quote forms can pick it for you.

const norm = (s: string) => s.replace(/[™®]/g, '').replace(/\s+/g, ' ').trim().toLowerCase()

export function findProductByName<P extends { name: string; variant?: string | null }>(products: P[], name: string): P | undefined {
  const wanted = norm(name)
  // Forms write a variant as "Name - variant" or "Name (variant)".
  const labels = (p: P) => (p.variant ? [productOptionLabel(p), `${p.name} (${p.variant})`] : [p.name])
  return products.find((p) => labels(p).some((l) => norm(l) === wanted)) ?? products.find((p) => norm(p.name) === wanted)
}

/** The product names a project lists, without blanks, repeats or the "Other" marker. */
export function projectProductNames(deal: { productsDiscussed?: string[] | null; customProductNames?: string[] | null }): string[] {
  const names = [...(deal.productsDiscussed ?? []), ...(deal.customProductNames ?? [])].map((n) => n?.trim() ?? '')
  return [...new Set(names.filter((n) => n && n.toLowerCase() !== 'other'))]
}
