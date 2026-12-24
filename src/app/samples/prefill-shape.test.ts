import { describe, it, expect, vi } from 'vitest'

vi.mock('@/lib/db', () => ({
  prisma: {
    deal: { findFirst: vi.fn(), findUnique: vi.fn() },
    dealItem: { findMany: vi.fn() },
    company: { findMany: vi.fn() },
    contact: { findMany: vi.fn() },
    user: { findMany: vi.fn() },
    product: { findMany: vi.fn() },
    sampleRequest: { findFirst: vi.fn() },
  },
}))
vi.mock('@/lib/session', () => ({
  requireApiSession: vi.fn().mockResolvedValue({
    user: { id: 'user-1', name: 'Sales', email: 's@x.com', organizationId: 'org-1', roles: ['SALES_EXECUTIVE'], permissions: ['samples.create'] },
  }),
}))
vi.mock('@/lib/csrf', () => ({ validateCsrf: vi.fn() }))

import { prisma } from '@/lib/db'
import { getSampleRequestPrefillAction } from '@/app/samples/actions'

const mock = vi.mocked(prisma)

describe('prefill shape', () => {
  it('returns companies/contacts/users with names for the deal', async () => {
    mock.deal.findFirst.mockResolvedValue({
      id: 'deal-1', name: 'Deal', stage: 'NEW', companyId: 'comp-1', contactId: 'contact-1', ownerId: 'user-1',
      city: 'Mumbai',
      company: { id: 'comp-1', name: 'Acme Corp', country: 'IN' },
      contact: { id: 'contact-1', name: 'John', email: 'j@x.com', companyId: 'comp-1' },
      owner: { id: 'user-1', name: 'Sales', email: 's@x.com' },
      dealItems: [],
    } as any)
    mock.dealItem.findMany.mockResolvedValue([])
    mock.company.findMany.mockResolvedValue([{ id: 'comp-1', name: 'Acme Corp' }] as any)
    mock.contact.findMany.mockResolvedValue([{ id: 'contact-1', name: 'John', email: 'j@x.com', companyId: 'comp-1' }] as any)
    mock.user.findMany.mockResolvedValue([{ id: 'user-1', name: 'Sales', email: 's@x.com' }] as any)
    mock.product.findMany.mockResolvedValue([])
    mock.sampleRequest.findFirst.mockResolvedValue(null)

    const res = await getSampleRequestPrefillAction('deal-1')
    expect(res.success).toBe(true)
    const data = (res as any).data
    expect(data.companies.find((c: any) => c.id === 'comp-1').name).toBe('Acme Corp')
    expect(data.contacts.find((c: any) => c.id === 'contact-1').name).toBe('John')
    expect(data.users.find((u: any) => u.id === 'user-1').name).toBe('Sales')
  })
})