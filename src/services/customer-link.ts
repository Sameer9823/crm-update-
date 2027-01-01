import { prisma } from '@/lib/db'
import { ownerScopeWhere, contactOwnerScopeWhere } from '@/lib/record-scope-helpers'

type LinkActor = { id: string; organizationId: string; roles: string[] }

/**
 * A quote or sample request may link only records the user can see, plus the
 * pair already on the deal or the record. The contact must belong to the company.
 */
export async function assertCustomerLink(
  actor: LinkActor,
  link: { companyId?: string | null; contactId?: string | null },
  current: { companyId?: string | null; contactId?: string | null }
) {
  const { companyId, contactId } = link
  const company = companyId
    ? await prisma.company.findFirst({
        where: {
          id: companyId,
          organizationId: actor.organizationId,
          ...(companyId === current.companyId ? {} : ownerScopeWhere<Record<string, unknown>>(actor as any)),
        },
      })
    : null
  if (companyId && !company) throw new Error('Company not found')

  if (contactId) {
    const contact = await prisma.contact.findFirst({
      where: {
        id: contactId,
        organizationId: actor.organizationId,
        ...(contactId === current.contactId ? {} : contactOwnerScopeWhere<Record<string, unknown>>(actor as any)),
      },
    })
    if (!contact) throw new Error('Contact not found')
    const unchangedPair = contactId === current.contactId && companyId === current.companyId
    if (companyId && contact.companyId !== companyId && !unchangedPair) {
      throw new Error('Contact does not belong to the selected company')
    }
  }
  return company
}