// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({ findFirst: vi.fn(), findUnique: vi.fn(), transaction: vi.fn() }))

vi.mock('@/lib/db', () => ({
  prisma: {
    sampleRequest: { findFirst: db.findFirst, findUnique: db.findUnique },
    product: { findMany: vi.fn(async () => [{ id: 'p1', name: 'Zinc', status: 'ACTIVE', isActive: true }]) },
    $transaction: db.transaction,
  },
}))
vi.mock('@/lib/session', () => ({
  requireApiSession: async () => ({ user: { id: 'u1', name: 'Asha', organizationId: 'o1', roles: ['ADMIN'], permissions: ['samples.update'] } }),
}))
vi.mock('@/lib/csrf', () => ({ validateCsrf: async () => {} }))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))

import { SampleRequestForm } from './sample-request-form'

// As the database returns an approved request: empty columns are null, dates are UTC midnight.
const row = {
  id: 's1', number: 7, organizationId: 'o1', dealId: 'd1', companyId: null, contactId: null, requestedById: 'u1',
  customerName: 'Acme', customerLocation: null, contactName: 'Meena',
  requestedDate: new Date('2027-01-01'), validityDate: new Date('2027-02-01'), expectedDeliveryDate: null, instructions: null,
  deliveryAddress: null, deliveryAddressType: 'COMPANY', deliveryRecipientName: null, deliveryRecipientPhone: null,
  deliveryCountry: null, deliveryState: null, deliveryCity: null, deliveryPinCode: null,
  selfDelivery: false, projectQuantity: null, projectPrice: null, status: 'APPROVED',
  items: [
    { id: 'i1', productId: 'p1', productName: 'Zinc', quantity: '2.000', uom: 'kg', batchCount: 1, price: null },
    { id: 'i2', productId: 'p1', productName: 'Zinc', quantity: '5.000', uom: 'kg', batchCount: 3, price: '120.50' },
  ],
}
// The project has values the saved request lacks; none of them may leak into an edit.
const prefill = {
  dealId: 'd1', companyId: 'c1', contactId: 'k1', customerName: 'Acme', customerLocation: 'Pune',
  salesPersonName: 'Ravi', companies: [{ id: 'c1', name: 'Acme' }], contacts: [], products: [], users: [], items: [],
}

const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 50)) })

async function saveForm(edit?: () => void) {
  db.findFirst.mockResolvedValue(row)
  db.findUnique.mockResolvedValue(row)
  db.transaction.mockResolvedValue(undefined)
  const onClose = vi.fn()
  const onSuccess = vi.fn()
  render(<SampleRequestForm mode="edit" prefill={prefill} request={JSON.parse(JSON.stringify(row))} onClose={onClose} onSuccess={onSuccess} />)
  await tick()
  edit?.()
  await act(async () => { fireEvent.submit(document.querySelector('form')!) })
  await tick()
  expect(onSuccess.mock.calls.length + onClose.mock.calls.length).toBeGreaterThan(0)
}

afterEach(() => { cleanup(); vi.clearAllMocks() })

describe('editing an approved sample request', () => {
  it('keeps the approval when nothing changed', async () => {
    await saveForm()
    expect(db.transaction).not.toHaveBeenCalled()
  })

  it('writes (and so asks for approval again) when a value changed', async () => {
    await saveForm(() => fireEvent.change(screen.getByLabelText(/contact person/i), { target: { value: 'Devi' } }))
    expect(db.transaction).toHaveBeenCalledTimes(1)
  })

  it('shows the project owner as sales person', async () => {
    await saveForm()
    expect((screen.getByLabelText(/sales person/i) as HTMLInputElement).value).toBe('Ravi')
  })
})