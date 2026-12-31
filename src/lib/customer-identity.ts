import { getStateNameFromGstin } from './gstin-state'

const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z][ZDC][0-9A-Z]$/
const GSTIN_CHARSET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'

export function normalizeName(value: string | null | undefined): string {
  if (!value) return ''
  return value
    .normalize('NFKC')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase()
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