import { describe, it, expect } from 'vitest'
import { formatAddress } from '@/lib/address'

describe('formatAddress', () => {
  it('formats a full address', () => {
    expect(formatAddress({ address: '123 Main St', city: 'Chennai', state: 'Tamil Nadu', country: 'India', pinCode: '600001' })).toBe('123 Main St\nChennai, Tamil Nadu - 600001\nIndia')
  })
  it('formats a partial address (no street)', () => {
    expect(formatAddress({ address: null, city: 'Chennai', state: null, country: 'India', pinCode: '600001' })).toBe('Chennai - 600001\nIndia')
  })
  it('returns empty string when nothing is saved', () => {
    expect(formatAddress({ address: null, city: null, state: null, country: null, pinCode: null })).toBe('')
    expect(formatAddress(null)).toBe('')
    expect(formatAddress(undefined)).toBe('')
  })
})
