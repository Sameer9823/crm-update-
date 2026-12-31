import { describe, expect, it } from 'vitest'
import {
  buildCompanyIdentity,
  buildContactIdentity,
  duplicateContactNameMessage,
  getGstinState,
  isValidGstin,
  normalizeGstin,
  normalizeName,
  normalizeStateName,
  statesMatch,
} from '@/lib/customer-identity'

describe('normalizeName', () => {
  it('trims, collapses whitespace, and upper-cases', () => {
    expect(normalizeName('  Acme   Ltd. ')).toBe('ACME LIMITED')
  })

  it('applies alias maps so variants dedupe to the same key', () => {
    expect(normalizeName('Acme Pvt Ltd')).toBe('ACME PRIVATE LIMITED')
    expect(normalizeName('Acme Pvt. Ltd.')).toBe('ACME PRIVATE LIMITED')
    expect(normalizeName('Acme Private Limited')).toBe('ACME PRIVATE LIMITED')
    expect(normalizeName('Acme Ltd')).toBe('ACME LIMITED')
    expect(normalizeName('Acme Limited')).toBe('ACME LIMITED')
    expect(normalizeName('Acme Corp')).toBe('ACME CORPORATION')
    expect(normalizeName('Acme Corporation')).toBe('ACME CORPORATION')
    expect(normalizeName('Acme Co')).toBe('ACME COMPANY')
    expect(normalizeName('Acme Company')).toBe('ACME COMPANY')
    expect(normalizeName('Acme & Co')).toBe('ACME AND COMPANY')
    expect(normalizeName('Acme and Company')).toBe('ACME AND COMPANY')
  })

  it('ignores periods and commas', () => {
    expect(normalizeName('Acme, Pvt. Ltd.')).toBe('ACME PRIVATE LIMITED')
    expect(normalizeName('Acme, Ltd.')).toBe('ACME LIMITED')
  })

  it('does not expand aliases inside unrelated words (word boundaries)', () => {
    expect(normalizeName('Eco Solutions')).toBe('ECO SOLUTIONS')
    expect(normalizeName('Micro Corp Ltd')).toBe('MICRO CORPORATION LIMITED')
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
      normalizedName: 'ACME LIMITED',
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

describe('normalizeStateName / statesMatch', () => {
  it('is case-, space- and "&"-insensitive', () => {
    expect(statesMatch('Maharashtra', 'maharashtra')).toBe(true)
    expect(statesMatch('Maharashtra', '  MAHARASHTRA ')).toBe(true)
    expect(statesMatch('Jammu & Kashmir', 'Jammu and Kashmir')).toBe(true)
    expect(statesMatch('Jammu and Kashmir', 'JAMMU&KASHMIR')).toBe(true)
  })

  it('accepts Orissa for Odisha', () => {
    expect(statesMatch('Orissa', 'Odisha')).toBe(true)
    expect(statesMatch('odisha', 'ORISSA')).toBe(true)
  })

  it('accepts Pondicherry for Puducherry', () => {
    expect(statesMatch('Pondicherry', 'Puducherry')).toBe(true)
    expect(statesMatch('puducherry', 'PONDICHERRY')).toBe(true)
  })

  it('accepts New Delhi for Delhi', () => {
    expect(statesMatch('New Delhi', 'Delhi')).toBe(true)
    expect(statesMatch('new delhi', 'DELHI')).toBe(true)
    expect(statesMatch('Delhi', 'NEW DELHI')).toBe(true)
  })

  it('rejects genuinely different states', () => {
    expect(statesMatch('Maharashtra', 'Karnataka')).toBe(false)
    expect(statesMatch('Orissa', 'Kerala')).toBe(false)
  })

  it('normalizeStateName canonicalizes aliases', () => {
    expect(normalizeStateName('New Delhi')).toBe('delhi')
    expect(normalizeStateName('Orissa')).toBe('odisha')
    expect(normalizeStateName('Pondicherry')).toBe('puducherry')
    expect(normalizeStateName('Jammu & Kashmir')).toBe('jammuandkashmir')
    expect(normalizeStateName('   ')).toBeNull()
    expect(normalizeStateName(null)).toBeNull()
  })
})

describe('duplicateContactNameMessage', () => {
  it('includes the company and existing contact name', () => {
    expect(duplicateContactNameMessage('Anjali Mehta', 'Acme')).toBe(
      'A contact with this name already exists at Acme (Anjali Mehta).',
    )
  })
})