import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ quote: vi.fn(), company: vi.fn(), contact: vi.fn() }))
vi.mock('@/lib/db', () => ({
  prisma: {
    quotation: { findFirst: mocks.quote },
    company: { findFirst: mocks.company },
    contact: { findFirst: mocks.contact },
  },
}))

import { updateQuotation } from '@/services/quote.service'

const actor = { id: 'u1', organizationId: 'o1', name: 'S', roles: ['SALES_EXECUTIVE'] } as any
const existing = {
  id: 'q1', status: 'REQUESTED', companyId: 'c1', contactId: 'k1', items: [], company: null,
  quotationDate: new Date('2026-12-01'), validityDate: new Date('2027-01-30'),
}

describe('quote customer link checks', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.quote.mockResolvedValue(existing)
    mocks.company.mockResolvedValue({ id: 'c2' })
    mocks.contact.mockResolvedValue({ id: 'k9', companyId: 'c1' })
  })

  it('rejects a contact from another company', async () => {
    await expect(updateQuotation('q1', { companyId: 'c2', contactId: 'k9' }, actor))
      .rejects.toThrow('Contact does not belong to the selected company')
  })

  it('rejects a company the user cannot see', async () => {
    mocks.company.mockResolvedValue(null)
    await expect(updateQuotation('q1', { companyId: 'c2', contactId: null }, actor)).rejects.toThrow('Company not found')
    expect(mocks.company.mock.calls[0][0].where).toMatchObject({ id: 'c2', organizationId: 'o1', ownerId: 'u1' })
  })

  it('limits a newly linked contact to the ones the user owns', async () => {
    mocks.contact.mockResolvedValue(null)
    await expect(updateQuotation('q1', { contactId: 'k9' }, actor)).rejects.toThrow('Contact not found')
    expect(mocks.contact.mock.calls[0][0].where).toMatchObject({ id: 'k9', ownerId: 'u1' })
  })
})