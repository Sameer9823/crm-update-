import { describe, expect, it } from 'vitest'
import {
  buildCompanyIdentity,
  buildContactIdentity,
  duplicateContactNameMessage,
  getGstinState,
  isValidGstin,
  normalizeGstin,
  normalizeName,
} from '@/lib/customer-identity'

describe('normalizeName', () => {
  it('trims, collapses whitespace, and upper-cases', () => {
    expect(normalizeName('  Acme   Ltd. ')).toBe('ACME LTD.')
  })

  it('returns an empty string for blank values', () => {
    expect(normalizeName(null)).toBe('')
    expect(normalizeName(undefined)).toBe('')
    expect(normalizeName('   ')).toBe('')
  })
})

describe('normalizeGstin', () => {
  it('trims, upper-cases, and removes spaces/hyphens', () => {
    expect(normalizeGstin(' 27-aaacr 5055k1z7 ')).toBe('27AAACR5055K1Z7')
  })

  it('returns null for blank values', () => {
    expect(normalizeGstin(null)).toBeNull()
    expect(normalizeGstin('   ')).toBeNull()
  })
})

describe('isValidGstin', () => {
  it('accepts a valid GSTIN with checksum', () => {
    expect(isValidGstin('27AAACR5055K1Z7')).toBe(true)
    expect(isValidGstin('29AAACI1195H1ZI')).toBe(true)
  })

  it('accepts lowercase and spaced/hyphenated input', () => {
    expect(isValidGstin(' 27-aaacr 5055k1z7 ')).toBe(true)
  })

  it('rejects invalid check characters', () => {
    expect(isValidGstin('27AAACR5055K1Z0')).toBe(false)
    expect(isValidGstin('27AAACR5055K0Z7')).toBe(false)
  })

  it('rejects wrong length or shape', () => {
    expect(isValidGstin('27AAACR5055K1Z')).toBe(false)
    expect(isValidGstin('27AAACR5055K1Z78')).toBe(false)
    expect(isValidGstin('27AAACR5055K1XA7')).toBe(false)
    expect(isValidGstin(null)).toBe(false)
  })
})

describe('getGstinState', () => {
  it('maps the state code to a state name', () => {
    expect(getGstinState('27AAACR5055K1Z7')).toBe('Maharashtra')
    expect(getGstinState(' 29-aaaci 1195h1zi ')).toBe('Karnataka')
  })

  it('returns null for blank or unknown GSTIN', () => {
    expect(getGstinState(null)).toBeNull()
    expect(getGstinState('00AAACR5055K1ZN')).toBeNull()
  })
})

describe('buildCompanyIdentity', () => {
  it('builds normalized name and GSTIN keys', () => {
    expect(buildCompanyIdentity({ name: '  Acme   Ltd ', gstin: ' 27-aaacr 5055k1z7 ' })).toEqual({
      normalizedName: 'ACME LTD',
      gstinNormalized: '27AAACR5055K1Z7',
    })
  })

  it('uses null for blank identity values', () => {
    expect(buildCompanyIdentity({ name: '   ', gstin: '  ' })).toEqual({
      normalizedName: null,
      gstinNormalized: null,
    })
  })
})

describe('buildContactIdentity', () => {
  it('builds a normalized contact name', () => {
    expect(buildContactIdentity({ name: '  anjali   mehta ' }).normalizedName).toBe('ANJALI MEHTA')
  })
})

describe('duplicateContactNameMessage', () => {
  it('includes the company and existing contact name', () => {
    expect(duplicateContactNameMessage('Anjali Mehta', 'Acme')).toBe(
      'A contact with this name already exists at Acme (Anjali Mehta).',
    )
  })
})