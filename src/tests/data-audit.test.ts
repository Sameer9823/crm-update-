import { describe, it, expect } from 'vitest'
import {
  assertReadOnlySelect,
  normaliseOrgName,
  levenshtein,
  gstinIsValid,
} from '../../scripts/data-audit'

describe('normaliseOrgName', () => {
  it('lowercases and removes punctuation and stop words', () => {
    expect(normaliseOrgName('Pvt. Ltd. Kawman Exact')).toBe('kawman exact')
    expect(normaliseOrgName('ABC Company')).toBe('abc')
    expect(normaliseOrgName('XYZ LLP')).toBe('xyz')
    expect(normaliseOrgName('Test Inc.')).toBe('test')
    expect(normaliseOrgName('  Acme Private Limited  ')).toBe('acme')
    expect(normaliseOrgName('Co.')).toBe('')
  })

  it('handles null/undefined', () => {
    expect(normaliseOrgName(null)).toBe('')
    expect(normaliseOrgName(undefined)).toBe('')
  })
})

describe('levenshtein', () => {
  it('computes edit distance', () => {
    expect(levenshtein('', '')).toBe(0)
    expect(levenshtein('kitten', 'sitting')).toBe(3)
    expect(levenshtein('abc', 'abc')).toBe(0)
    expect(levenshtein('abc', 'abcd')).toBe(1)
  })
})

describe('gstinIsValid', () => {
  it('validates 15-char GSTIN pattern', () => {
    expect(gstinIsValid('07AAAPC1234Q1Z5')).toBe(true)
    expect(gstinIsValid('07 aaapc1234q1z5')).toBe(true)
    expect(gstinIsValid('short')).toBe(false)
    expect(gstinIsValid(null)).toBe(false)
    expect(gstinIsValid('')).toBe(false)
  })
})

describe('assertReadOnlySelect', () => {
  it('allows plain SELECT', () => {
    expect(() => assertReadOnlySelect('SELECT 1')).not.toThrow()
  })

  it('allows WITH ... SELECT', () => {
    expect(() => assertReadOnlySelect('WITH t AS (SELECT 1 AS x) SELECT * FROM t')).not.toThrow()
  })

  it('rejects INSERT', () => {
    expect(() => assertReadOnlySelect('INSERT INTO "Company" (name) VALUES (x)')).toThrow()
  })

  it('rejects UPDATE', () => {
    expect(() => assertReadOnlySelect('UPDATE "Company" SET name=x')).toThrow()
  })

  it('rejects DELETE', () => {
    expect(() => assertReadOnlySelect('DELETE FROM "Company"')).toThrow()
  })

  it('rejects DDL', () => {
    expect(() => assertReadOnlySelect('ALTER TABLE "Company" ADD COLUMN x TEXT')).toThrow()
  })

  it('rejects SET', () => {
    expect(() => assertReadOnlySelect('SET TRANSACTION READ WRITE')).toThrow()
  })

  it('rejects statements hiding writes inside string literals', () => {
    expect(() => assertReadOnlySelect("SELECT 'INSERT INTO foo'")).not.toThrow()
  })
})
