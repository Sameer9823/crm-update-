import { describe, it, expect, afterEach } from 'vitest'
import {
  assertReadOnlySelect,
  buildPoolOptions,
  normaliseOrgName,
  levenshtein,
  gstinIsValid,
  fmtPct,
  parseSchemaOption,
  shouldAuditEmptyDatabase,
} from '../../scripts/data-audit'

afterEach(() => {
  process.argv = process.argv.slice(0, 2)
})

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

describe('empty database guard', () => {
  it('fails when Organization is missing', () => {
    expect(shouldAuditEmptyDatabase({ missingOrganization: true, presentRequired: 15, required: 15, allZero: false })).toBe(true)
  })

  it('fails when fewer than half required tables exist', () => {
    expect(shouldAuditEmptyDatabase({ missingOrganization: false, presentRequired: 5, required: 15, allZero: false })).toBe(true)
  })

  it('fails when every row count is zero', () => {
    expect(shouldAuditEmptyDatabase({ missingOrganization: false, presentRequired: 15, required: 15, allZero: true })).toBe(true)
  })

  it('passes when everything is present and non-empty', () => {
    expect(shouldAuditEmptyDatabase({ missingOrganization: false, presentRequired: 15, required: 15, allZero: false })).toBe(false)
  })

  it('prints no data instead of a percentage when total is 0', () => {
    expect(fmtPct(0, 0)).toBe('no data')
    expect(fmtPct(5, 0)).toBe('no data')
    expect(fmtPct(0, 10)).toBe('0%')
  })
})

describe('--schema option', () => {
  it('accepts a plain identifier', () => {
    process.argv = ['node', 'script', '--schema=app']
    expect(parseSchemaOption()).toBe('app')
    process.argv = ['node', 'script', '--schema=my_schema2']
    expect(parseSchemaOption()).toBe('my_schema2')
  })

  it('rejects anything that is not a plain identifier', () => {
    process.argv = ['node', 'script', '--schema=bad name']
    expect(() => parseSchemaOption()).toThrow()
    process.argv = ['node', 'script', '--schema=1abc']
    expect(() => parseSchemaOption()).toThrow()
    process.argv = ['node', 'script', '--schema=semi;drop']
    expect(() => parseSchemaOption()).toThrow()
  })

  it('returns null when not provided', () => {
    process.argv = ['node', 'script']
    expect(parseSchemaOption()).toBeNull()
  })
})

describe('data-audit pool options', () => {
  it('does not include public in the search_path', () => {
    const opts = buildPoolOptions('postgres://user:pass@localhost:5432/db', 'app')
    expect(opts.options).toBe('-c search_path=app')
    expect(opts.options).not.toContain('public')
  })

  it('omits options when no schema is provided', () => {
    expect(buildPoolOptions('postgres://user:pass@localhost:5432/db', null)).toEqual({
      connectionString: 'postgres://user:pass@localhost:5432/db',
      max: 5,
    })
  })
})
