import { describe, expect, it, vi } from 'vitest'

const svc = vi.hoisted(() => ({ update: vi.fn() }))
vi.mock('@/services/sample-request.service', () => ({ updateSampleRequest: svc.update }))
vi.mock('@/lib/session', () => ({
  requireApiSession: vi.fn().mockResolvedValue({ user: { id: 'u1', name: 'S', organizationId: 'o1', roles: [], permissions: ['samples.update'] } }),
}))
vi.mock('@/lib/csrf', () => ({ validateCsrf: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { updateSampleRequestAction } from '@/app/samples/actions'

describe('updateSampleRequestAction', () => {
  it('passes the customer link and delivery details to the service', async () => {
    const input = {
      companyId: 'c1', contactId: null, deliveryAddressType: 'DIFFERENT', deliveryRecipientName: 'R', deliveryRecipientPhone: '9',
      deliveryCountry: 'India', deliveryState: 'Tamil Nadu', deliveryCity: 'Madurai', deliveryPinCode: '625001',
    }
    const res = await updateSampleRequestAction('s1', input as any)
    expect(res.success).toBe(true)
    expect(svc.update.mock.calls[0][1]).toMatchObject(input)
  })
})