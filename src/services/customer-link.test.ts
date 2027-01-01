import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ company: vi.fn(), contact: vi.fn() }))
vi.mock('@/lib/db', () => ({ prisma: { company: { findFirst: mocks.company }, contact: { findFirst: mocks.contact } } }))

import { assertCustomerLink } from './customer-link'

const actor = { id: 'u1', organizationId: 'o1', roles: ['SALES_EXECUTIVE'] }

describe('assertCustomerLink', () => {
  beforeEach(() => {
    mocks.company.mockReset().mockResolvedValue({ id: 'c1' })
    mocks.contact.mockReset().mockResolvedValue({ id: 'k1', companyId: 'c1' })
  })

  it('rejects a contact from another company', async () => {
    await expect(assertCustomerLink(actor, { companyId: 'c2', contactId: 'k1' }, {})).rejects.toThrow('does not belong')
  })

  it('limits new links to records the user owns, but not the current pair', async () => {
    await assertCustomerLink(actor, { companyId: 'c1', contactId: 'k1' }, {})
    expect(mocks.company.mock.calls[0][0].where).toMatchObject({ ownerId: 'u1' })
    await assertCustomerLink(actor, { companyId: 'c1', contactId: 'k1' }, { companyId: 'c1', contactId: 'k1' })
    expect(mocks.contact.mock.calls[1][0].where).not.toHaveProperty('ownerId')
  })
})