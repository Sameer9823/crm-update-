// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'

const actions = vi.hoisted(() => ({ create: vi.fn(), update: vi.fn() }))
vi.mock('@/app/samples/actions', () => ({ createSampleRequestAction: actions.create, updateSampleRequestAction: actions.update }))

import { SampleRequestForm } from './sample-request-form'

const prefill = {
  dealId: 'd1', customerName: '', items: [{ productId: 'deal-product', productName: 'From deal', quantity: 9, uom: 'kg', batchCount: 1 }],
  companies: [{ id: 'c1', name: 'Acme', city: 'Chennai' }, { id: 'c2', name: 'Zen Labs', city: 'Pune' }],
  contacts: [
    { id: 'k1', name: 'Ravi', companyId: 'c1', isPrimary: true },
    { id: 'k3', name: 'Mani', companyId: 'c2', isPrimary: true },
  ],
  products: [], users: [],
}
const saved = {
  id: 's1', dealId: 'd1', customerName: 'Old Customer', contactName: 'Meena', requestedDate: '2027-01-01', validityDate: '2027-02-01',
  deliveryAddressType: 'DIFFERENT', deliveryCity: 'Madurai', deliveryAddress: '5 Lane', deliveryCountry: 'India',
  items: [{ id: 'i1', productId: 'saved-product', productName: 'Saved', quantity: 2, uom: 'kg', batchCount: 1 }],
}

const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 30)) })
const click = async (el: Element) => { await act(async () => { fireEvent.mouseDown(el); fireEvent.click(el) }); await tick() }
const trigger = (text: string) => screen.getByText(text, { selector: 'button span' }).closest('button')!

async function open(request?: Record<string, unknown>, fill: Record<string, unknown> = prefill) {
  actions.create.mockResolvedValue({ success: true })
  actions.update.mockResolvedValue({ success: true })
  render(<SampleRequestForm mode={request ? 'edit' : 'create'} prefill={fill} request={request} onClose={() => {}} />)
  await tick()
  return async () => {
    await act(async () => { fireEvent.submit(document.querySelector('form')!) })
    await tick()
    return request ? actions.update.mock.calls.at(-1)![1] : actions.create.mock.calls.at(-1)![0]
  }
}
async function pick(current: string, option: string) {
  await click(trigger(current))
  await click(screen.getByRole('button', { name: option }))
}

afterEach(() => { cleanup(); vi.clearAllMocks() })

describe('sample request form', () => {
  it('editing keeps the saved lines, not the deal products', async () => {
    const submit = await open(saved)
    expect((await submit()).items).toMatchObject([{ id: 'i1', productId: 'saved-product', quantity: 2 }])
  })

  it('editing keeps the customer, contact and delivery details', async () => {
    const submit = await open(saved)
    expect(trigger('Old Customer')).toBeTruthy()
    expect((screen.getByLabelText('Different address') as HTMLInputElement).checked).toBe(true)
    expect(await submit()).toMatchObject({
      companyId: null, contactId: null, customerName: 'Old Customer', contactName: 'Meena',
      deliveryAddressType: 'DIFFERENT', deliveryCity: 'Madurai',
    })
  })

  it('picking a company sends its id, name and primary contact', async () => {
    const submit = await open(saved)
    await pick('Old Customer', 'Zen Labs')
    expect(await submit()).toMatchObject({ companyId: 'c2', customerName: 'Zen Labs', customerLocation: 'Pune', contactId: 'k3', contactName: 'Mani' })
  })

  it('a new request with an unlisted customer sends no ids', async () => {
    const submit = await open(undefined, { ...prefill, customerName: 'New Co' })
    const body = await submit()
    expect(body.customerName).toBe('New Co')
    expect(body.companyId).toBeUndefined()
    expect(body.contactId).toBeUndefined()
  })
})