// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'

vi.mock('@/app/quotes/actions', () => ({ getSellerStateAction: async () => 'Tamil Nadu' }))

import { QuotationForm, type CompanyChoice, type ContactChoice } from './quotation-form'

const companies: CompanyChoice[] = [
  { id: 'c1', name: 'Acme', address: '1 Road', city: 'Chennai', state: 'Tamil Nadu', gstin: '33AAAAA0000A1Z5' },
  { id: 'c2', name: 'Zen Labs', address: '2 Street', city: 'Pune', state: 'Maharashtra' },
]
const contacts: ContactChoice[] = [
  { id: 'k1', name: 'Ravi', email: null, phone: null, companyId: 'c1', isPrimary: true },
  { id: 'k2', name: 'Priya', email: null, phone: '099', companyId: 'c1', isPrimary: false },
  { id: 'k3', name: 'Mani', email: 'mani@zen.test', phone: '020', companyId: 'c2', isPrimary: true },
]
const items = [{ id: 'i1', productId: 'p1', productName: 'X', quantity: 1, unit: 'KG', unitPrice: 10, gstRate: 18 }]
const oldQuote = {
  dealId: 'd1', customerName: 'Old Customer', customerState: 'Tamil Nadu',
  contactName: 'Meena', contactEmail: 'meena@old.test', contactPhone: '98400',
  salespersonName: 'S', quotationDate: '2026-12-01', validityDate: '2027-01-30',
  billingBranchId: 'b1', deliveryAddressType: 'COMPANY', items,
}
const deal = (extra: Record<string, unknown> = {}) => ({
  id: 'd1', name: 'D', company: 'Brand New Co', owner: 'S', contactPerson: 'Meena',
  contactEmail: 'meena@old.test', contactMobile: '98400', companyState: 'Tamil Nadu', items, ...extra,
})

const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 30)) })
const click = async (el: Element) => { await act(async () => { fireEvent.mouseDown(el); fireEvent.click(el) }); await tick() }

async function open(props: Record<string, unknown>) {
  const sent: any[] = []
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init: any) => {
    sent.push(JSON.parse(init.body))
    return { ok: true, json: async () => ({ success: true }) }
  }))
  render(
    <QuotationForm
      {...({ deal: deal(), ...props } as any)}
      billingBranches={[{ id: 'b1', name: 'HO', state: 'Tamil Nadu' }]}
      termsTemplates={[]} products={[]} companies={companies} contacts={contacts} onClose={() => {}}
    />
  )
  await tick()
  return async () => {
    await act(async () => { fireEvent.submit(document.querySelector('form')!) })
    await tick()
    return sent.at(-1)
  }
}
const edit = (initialData: Record<string, unknown> = oldQuote, dealProps = deal()) =>
  open({ deal: dealProps, quotationId: 'q1', initialData })
const trigger = (text: string) => screen.getByText(text, { selector: 'button span' }).closest('button')!
async function pick(current: string, option: string) {
  await click(trigger(current))
  await click(screen.getByRole('button', { name: option }))
}
async function typeName(current: string, name: string) {
  await click(trigger(current))
  await act(async () => { fireEvent.change(screen.getByPlaceholderText('Search...'), { target: { value: name } }) })
  await click(screen.getByRole('button', { name: `Use "${name}"` }))
}
const value = (id: string) => (document.getElementById(id) as HTMLInputElement).value

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('quote customer pickers', () => {
  it('opening an old unlinked quote keeps every saved detail', async () => {
    const submit = await edit()
    expect(trigger('Old Customer')).toBeTruthy()
    expect(value('contactName')).toBe('Meena')
    expect(await submit()).toMatchObject({
      companyId: null, contactId: null, customerName: 'Old Customer',
      contactName: 'Meena', contactEmail: 'meena@old.test', contactPhone: '98400',
    })
  })

  it('a new quote for an unlisted company keeps the deal details and sends no ids', async () => {
    const submit = await open({})
    const body = await submit()
    expect(body).toMatchObject({ customerName: 'Brand New Co', contactName: 'Meena', contactEmail: 'meena@old.test' })
    expect(body).not.toHaveProperty('companyId')
    expect(body).not.toHaveProperty('contactId')
  })

  it('a new quote starts from the company and primary contact of the deal', async () => {
    const submit = await open({ deal: deal({ company: 'Acme', companyId: 'c1', contactPerson: undefined, contactEmail: undefined, contactMobile: undefined }) })
    expect(await submit()).toMatchObject({
      companyId: 'c1', contactId: 'k1', contactName: 'Ravi', customerName: 'Acme', customerGstin: '33AAAAA0000A1Z5',
    })
  })

  it('picking a company sends its id and its NAME, never the id as the name', async () => {
    const submit = await edit()
    await pick('Old Customer', 'Zen Labs')
    expect(await submit()).toMatchObject({
      companyId: 'c2', customerName: 'Zen Labs', customerState: 'Maharashtra',
      contactId: 'k3', contactName: 'Mani', contactEmail: 'mani@zen.test',
    })
  })

  it('a contact without email sends its own id and empty strings', async () => {
    const submit = await edit()
    await pick('Old Customer', 'Acme')
    await pick('Ravi', 'Priya')
    expect(await submit()).toMatchObject({ contactId: 'k2', contactName: 'Priya', contactEmail: '', contactPhone: '099' })
  })

  it('typing a new name after a linked company drops the old link and its details', async () => {
    const submit = await edit()
    await pick('Old Customer', 'Acme')
    await typeName('Acme', 'Nova Foods')
    expect(await submit()).toMatchObject({
      companyId: null, contactId: null, customerName: 'Nova Foods', customerGstin: '', contactName: '',
    })
    expect(trigger('Nova Foods')).toBeTruthy()
  })

  it('a linked record the user cannot see shows its saved name, not the id', async () => {
    await edit({ ...oldQuote, companyId: 'hidden-co', contactId: 'hidden-k' })
    expect(trigger('Old Customer')).toBeTruthy()
    expect(trigger('Meena')).toBeTruthy()
    expect(document.body.textContent).not.toContain('hidden-')
  })
})