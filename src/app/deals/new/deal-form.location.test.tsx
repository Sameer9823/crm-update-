// @vitest-environment jsdom

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import DealForm from './deal-form'

const { company } = vi.hoisted(() => {
  const company = {
    id: 'c1',
    name: 'Acme Test',
    city: 'Mumbai',
    address: '1 Test St',
    state: 'Maharashtra',
    country: 'India',
    pinCode: '400001',
  }
  return { company }
})

vi.mock('../actions', () => ({
  createDealAction: vi.fn(async () => ({ success: false })),
  getDealLineItemOptions: vi.fn(async () => []),
  getCompanyForDealForm: vi.fn(async () => ({ ...company, contacts: [] })),
}))

describe('DealForm company location loading', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => ({ states: [], cities: [] }) })))
  })

  it('loads the selected company address into the address fields', async () => {
    render(
      <DealForm
        companies={[company]}
        owners={[{ id: 'u1', name: 'Owner', email: 'owner@example.com' }]}
        currentUser={{ id: 'u1', name: 'Me', email: 'me@example.com' }}
        canAssign={false}
        productNames={[]}
        genericNames={{}}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Company' }))
    fireEvent.click(screen.getByText('Acme Test'))

    await waitFor(() => {
      expect(screen.getByPlaceholderText('Street address')).toHaveValue('1 Test St')
    })
    expect(screen.getByPlaceholderText('City')).toHaveValue('Mumbai')
    expect(screen.getByPlaceholderText('State / Region')).toHaveValue('Maharashtra')
    expect(screen.getByPlaceholderText('Postal code')).toHaveValue('400001')
  })
})