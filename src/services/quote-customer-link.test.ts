import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ quote: vi.fn(), company: vi.fn(), contact: vi.fn(), txUpdate: vi.fn(), orgFindUnique: vi.fn(), dealFindUnique: vi.fn(), tx: vi.fn(), txActivityCreate: vi.fn(), auditLogCreate: vi.fn(), quotationFindUnique: vi.fn() }))
vi.mock('@/lib/db', () => ({
  prisma: {
    quotation: { findFirst: mocks.quote, update: mocks.txUpdate, findUnique: mocks.quotationFindUnique },
    company: { findFirst: mocks.company },
    contact: { findFirst: mocks.contact },
    organization: { findUnique: mocks.orgFindUnique },
    deal: { findUnique: mocks.dealFindUnique },
    auditLog: { create: mocks.auditLogCreate },
    $transaction: mocks.tx,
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
    mocks.txUpdate.mockResolvedValue({} as any)
    mocks.orgFindUnique.mockResolvedValue({ id: 'o1', gstin: null } as any)
    mocks.dealFindUnique.mockResolvedValue({ id: 'd1', company: { id: 'c1', state: 'Tamil Nadu', gstin: '33AAAAA0000A1Z5', country: 'India' } } as any)
    mocks.txActivityCreate.mockResolvedValue({} as any)
    mocks.auditLogCreate.mockResolvedValue({} as any)
    mocks.quotationFindUnique.mockResolvedValue({} as any)
    mocks.tx.mockImplementation(async (callback: any) => callback({
      quotation: { update: mocks.txUpdate },
      activity: { create: mocks.txActivityCreate },
    }))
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

  it('updating only freightLabel does not put companyId or contactId in the update data', async () => {
    await updateQuotation('q1', { freightLabel: 'CIF' }, actor)

    const updateData = mocks.txUpdate.mock.calls[0][0].data
    expect(updateData).not.toHaveProperty('companyId')
    expect(updateData).not.toHaveProperty('contactId')
    expect(updateData.freightLabel).toBe('CIF')
  })
})