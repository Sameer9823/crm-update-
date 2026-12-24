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

describe('prefill items from productsDiscussed', () => {
  it('builds items from productsDiscussed and customProductNames, matching by name ignoring ™ and case', async () => {
    mock.deal.findFirst.mockResolvedValue({
      id: 'deal-1', name: 'Deal', stage: 'NEW', companyId: 'comp-1', contactId: 'contact-1', ownerId: 'user-1',
      city: 'Mumbai',
      productsDiscussed: ['Aspirin', 'Other'],
      customProductNames: ['My Widget'],
      company: { id: 'comp-1', name: 'Acme', country: 'IN' },
      contact: { id: 'contact-1', name: 'John', email: 'j@x.com', companyId: 'comp-1' },
      owner: { id: 'user-1', name: 'Sales', email: 's@x.com' },
    } as any)
    mock.dealItem.findMany.mockResolvedValue([])
    mock.company.findMany.mockResolvedValue([{ id: 'comp-1', name: 'Acme' }] as any)
    mock.contact.findMany.mockResolvedValue([{ id: 'contact-1', name: 'John', email: 'j@x.com', companyId: 'comp-1' }] as any)
    mock.user.findMany.mockResolvedValue([{ id: 'user-1', name: 'Sales', email: 's@x.com' }] as any)
    mock.product.findMany.mockResolvedValue([
      { id: 'p1', name: 'Aspirin™', variant: '500mg', supplierGroup: 'G', unit: 'strip', defaultUnitPrice: 10 },
    ] as any)
    mock.sampleRequest.findFirst.mockResolvedValue(null)

    const res = await getSampleRequestPrefillAction('deal-1')
    expect(res.success).toBe(true)
    const items = (res as any).data.items
    expect(items).toHaveLength(2)
    expect(items[0].productId).toBe('p1')
    expect(items[0].productName).toBe('Aspirin™')
    expect(items[0].quantity).toBe(1)
    expect(items[0].uom).toBe('strip')
    expect(items[1].productName).toBe('My Widget')
    expect(items[1].quantity).toBe(1)
    expect(items[1].uom).toBe('kg')
    // "Other" is skipped
    expect(items.some((i: any) => i.productName === 'Other')).toBe(false)
  })
})