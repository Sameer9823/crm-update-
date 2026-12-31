import { getStateNameFromGstin } from './gstin-state'

const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z][ZDC][0-9A-Z]$/
const GSTIN_CHARSET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'

// Canonical alias expansions applied during name normalization so that
// "Acme Pvt. Ltd." and "ACME PRIVATE LIMITED" dedupe to the same key.
// Longer/multi-word aliases are applied before single-word ones so they
// are not broken up by the single-word passes.
const NAME_ALIASES: [RegExp, string][] = [
  [/\bPVT\.?\s*LTD\.?\b/g, 'PRIVATE LIMITED'],
  [/\bLTD\.?\b/g, 'LIMITED'],
  [/\bCORP\.?\b/g, 'CORPORATION'],
  [/\bCO\b/g, 'COMPANY'],
  [/&/g, 'AND'],
]

export function normalizeName(value: string | null | undefined): string {
  if (!value) return ''
  let normalized = value
    .normalize('NFKC')
    .replace(/[.,]/g, '') // ignore . and ,
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase()
  for (const [pattern, replacement] of NAME_ALIASES) {
    normalized = normalized.replace(pattern, replacement)
  }
  return normalized.replace(/\s+/g, ' ').trim()
}

export function normalizeGstin(value: string | null | undefined): string | null {
  if (!value) return null
  const normalized = value.toUpperCase().replace(/[\s-]/g, '')
  return normalized || null
}

function gstinCheckDigit(first14: string): string {
  let sum = 0
  for (let index = 0; index < 14; index += 1) {
    const value = GSTIN_CHARSET.indexOf(first14[index])
    if (value === -1) return ''
    const product = value * (index % 2 === 0 ? 1 : 2)
    sum += Math.floor(product / 36) + (product % 36)
  }
  return GSTIN_CHARSET[(36 - (sum % 36)) % 36]
}

export function isValidGstin(value: string | null | undefined): boolean {
  const gstin = normalizeGstin(value)
  if (!gstin || gstin.length !== 15 || !GSTIN_PATTERN.test(gstin)) return false
  return gstinCheckDigit(gstin.slice(0, 14)) === gstin[14]
}

export function getGstinState(value: string | null | undefined): string | null {
  const gstin = normalizeGstin(value)
  return gstin ? getStateNameFromGstin(gstin) : null
}

// State-name aliases that are equivalent to the canonical GSTIN state names.
// Keys/values are compared in compacted form (lowercase, no spaces/punct,
// "&" expanded to "and"), so "New Delhi", "new delhi" and "DELHI" all agree.
const STATE_ALIASES: Record<string, string> = {
  orissa: 'odisha',
  pondicherry: 'puducherry',
  newdelhi: 'delhi',
}

/** Lowercase, expand "&" to "and", drop every non-alphanumeric character. */
function compactState(value: string): string {
  return value
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]/g, '')
}

/** Canonical compacted form of a state name, or null when empty. */
export function normalizeStateName(value: string | null | undefined): string | null {
  if (!value) return null
  const compact = compactState(value)
  if (!compact) return null
  return STATE_ALIASES[compact] ?? compact
}

/** True when two state names refer to the same state (case/space/"&"/alias insensitive). */
export function statesMatch(a: string | null | undefined, b: string | null | undefined): boolean {
  const ca = normalizeStateName(a)
  const cb = normalizeStateName(b)
  if (!ca || !cb) return false
  return ca === cb
}

export function buildCompanyIdentity(input: { name?: string | null; gstin?: string | null }) {
  return {
    normalizedName: normalizeName(input.name) || null,
    gstinNormalized: normalizeGstin(input.gstin),
  }
}

export function buildContactIdentity(input: { name?: string | null }) {
  return {
    normalizedName: normalizeName(input.name) || null,
  }
}

export function duplicateCompanyNameMessage(name: string): string {
  return `A company with this name already exists (${name}).`
}

export function duplicateCompanyGstinMessage(gstin: string): string {
  return `A company with this GSTIN already exists (${gstin}).`
}

export function duplicateContactNameMessage(name: string, companyName: string): string {
  return `A contact with this name already exists at ${companyName} (${name}).`
}