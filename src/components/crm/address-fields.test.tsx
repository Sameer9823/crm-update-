// @vitest-environment jsdom

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { AddressFields } from './address-fields'

describe('AddressFields controlled values', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => ({ states: [], cities: [] }) })))
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('updates the inputs when the parent supplies new values (company loaded)', () => {
    const { rerender } = render(
      <AddressFields values={{ country: 'India', address: '', city: '', state: '', pinCode: '' }} onChange={() => {}} />
    )

    const address = screen.getByPlaceholderText('Street address') as HTMLInputElement
    expect(address.value).toBe('')

    rerender(
      <AddressFields
        values={{ country: 'India', address: '123 Main St', city: 'Chennai', state: 'Tamil Nadu', pinCode: '600001' }}
        onChange={() => {}}
      />
    )

    expect(address.value).toBe('123 Main St')
    expect((screen.getByPlaceholderText('City') as HTMLInputElement).value).toBe('Chennai')
    expect((screen.getByPlaceholderText('Postal code') as HTMLInputElement).value).toBe('600001')
  })
})