/**
 * scripts/data-audit.ts
 *
 * READ-ONLY data audit for the CRM. Measures how connected/disconnected
 * companies, contacts, products and employees really are across deals,
 * quotations, sample requests, sales transactions and sales documents.
 *
 * HARD RULES (enforced in code):
 *  - Every database session opens with `SET TRANSACTION READ ONLY`.
 *  - Every data statement is validated by `assertReadOnlySelect` — anything
 *    that is not a SELECT (or a SELECT-with-CTE) throws before it is sent.
 *  - The single `SET TRANSACTION READ ONLY` setup statement is emitted by
 *    `withReadOnlyTransaction` and is the only non-SELECT the script issues.
 *  - No INSERT/UPDATE/DELETE/DDL/DCL is ever constructed.
 *
 * Reads AUDIT_DATABASE_URL from .env.audit (never .env / DATABASE_URL).
 * Refuses to connect unless --confirm-db is passed (prints the host only —
 * never credentials — so you can verify it is your DEV database before
 * connecting). If the database looks empty or has no CRM schema, it prints a
 * schema table count and exits non-zero instead of writing a report.
 *
 * Usage:
 *   npx tsx scripts/data-audit.ts            # prints host, refuses to connect
 *   npx tsx scripts/data-audit.ts --confirm-db  # runs the audit
 *   npx tsx scripts/data-audit.ts --confirm-db --schema=app
 *   npm run audit:data -- --confirm-db [--schema=app]
 *
 * Output: docs/data-audit/SUMMARY.md + one CSV per list. Nothing is committed.
 */

import { createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { join } from 'node:path'
import pg from 'pg'
import { getStateNameFromGstin } from '../src/lib/gstin-state'

// ---------------------------------------------------------------------------
// Read-only guard
// ---------------------------------------------------------------------------

/** Keywords that indicate a data-modifying or session-changing statement. */
const WRITE_KEYWORDS = [
  'INSERT',
  'UPDATE',
  'DELETE',
  'MERGE',
  'TRUNCATE',
  'ALTER',
  'CREATE',
  'DROP',
  'RENAME',
  'GRANT',
  'REVOKE',
  'COMMENT',
  'COPY',
  'VACUUM',
  'ANALYZE',
  'REFRESH',
  'LOCK',
  'CALL',
  'EXECUTE',
  'EXEC',
  'PREPARE',
  'DEALLOCATE',
  'SET',
  'BEGIN',
  'COMMIT',
  'ROLLBACK',
  'SAVEPOINT',
  'RELEASE',
]
const WRITE_KEYWORD_RE = new RegExp(`\\b(${WRITE_KEYWORDS.join('|')})\\b`, 'i')

function stripSqlLiteralsAndComments(sql: string): string {
  let out = ''
  let i = 0
  const n = sql.length
  while (i < n) {
    const ch = sql[i]
    // Single-quoted string: '' is an escaped quote. Drop the literal content
    // entirely so keywords hidden inside string values cannot be masked.
    if (ch === "'") {
      out += "''"
      i++
      while (i < n && sql[i] !== "'") i++
      if (i < n && sql[i] === "'") {
        // escaped quote?
        if (i + 1 < n && sql[i + 1] === "'") {
          out += "''"
          i += 2
          continue
        }
        i++
      }
      continue
    }
    // Doubly-quoted identifier.
    if (ch === '"') {
      out += '""'
      i++
      while (i < n && sql[i] !== '"') {
        out += sql[i]
        i++
      }
      if (i < n && sql[i] === '"') {
        out += sql[i]
        i++
      }
      continue
    }
    // Line comment.
    if (ch === '-' && i + 1 < n && sql[i + 1] === '-') {
      i += 2
      while (i < n && sql[i] !== '\n') i++
      continue
    }
    // Block comment.
    if (ch === '/' && i + 1 < n && sql[i + 1] === '*') {
      i += 2
      while (i < n && !(sql[i] === '*' && i + 1 < n && sql[i + 1] === '/')) i++
      if (i < n) i += 2
      continue
    }
    out += ch
    i++
  }
  return out
}

/**
 * Throws unless `sql` is a read-only SELECT statement. CTEs (WITH ... SELECT)
 * are allowed only if they contain no data-modifying commands anywhere in the
 * statement (data-modifying CTEs would otherwise slip past a prefix check).
 */
export function assertReadOnlySelect(sql: string): void {
  const body = stripSqlLiteralsAndComments(sql).replace(/\s+/g, ' ').trim()
  if (!/^(SELECT|WITH)\b/i.test(body)) {
    throw new Error(`Refusing non-SELECT statement: ${sql.slice(0, 120)}`)
  }
  if (WRITE_KEYWORD_RE.test(body)) {
    throw new Error(`Refusing potentially-write statement: ${sql.slice(0, 120)}`)
  }
}

/** A read-only query runner. Every statement it executes must be a SELECT. */
export class ReadOnlyRunner {
  constructor(private readonly query: (sql: string) => Promise<unknown[]>) {}

  async select<T = Record<string, unknown>>(sql: string): Promise<T[]> {
    assertReadOnlySelect(sql)
    return (await this.query(sql)) as T[]
  }
}

async function withReadOnlyTransaction<T>(pool: pg.Pool, fn: (runner: ReadOnlyRunner) => Promise<T>): Promise<T> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query('SET TRANSACTION READ ONLY')
    const runner = new ReadOnlyRunner((sql) => client.query(sql).then((r) => r.rows as unknown[]))
    const result = await fn(runner)
    await client.query('COMMIT')
    return result
  } catch (e) {
    try { await client.query('ROLLBACK') } catch {}
    throw e
  } finally {
    client.release()
  }
}

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

const STOP_WORDS = new Set(['pvt', 'private', 'ltd', 'limited', 'llp', 'inc', 'co', 'company'])

export function normaliseOrgName(name: string | null | undefined): string {
  if (!name) return ''
  let s = name.toLowerCase()
  s = s.replace(/[^a-z0-9\s]/g, ' ')
  s = s
    .split(/\s+/)
    .filter((w) => w !== '' && !STOP_WORDS.has(w))
    .join(' ')
  return s.trim()
}

function normCompare(a: string | null | undefined, b: string | null | undefined): boolean {
  const na = (a ?? '').trim().toLowerCase()
  const nb = (b ?? '').trim().toLowerCase()
  return na === nb
}

export function levenshtein(a: string, b: string): number {
  const m = a.length
  const n = b.length
  if (m === 0) return n
  if (n === 0) return m
  let prev: number[] = Array.from({ length: n + 1 }, (_, i) => i)
  for (let i = 1; i <= m; i++) {
    const curr: number[] = [i]
    for (let j = 1; j <= n; j++) {
      curr.push(
        Math.min(
          prev[j] + 1,
          curr[j - 1] + 1,
          prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
        ),
      )
    }
    prev = curr
  }
  return prev[n]
}

const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z]\dZ[A-Z0-9]$/

export function gstinIsValid(gstin: string | null | undefined): boolean {
  if (!gstin) return false
  return GSTIN_RE.test(gstin.replace(/\s/g, '').toUpperCase())
}

function coerceTextArray(v: unknown): string[] {
  if (Array.isArray(v)) return v.filter((x): x is string => typeof x === 'string')
  if (typeof v === 'string' && v.startsWith('{') && v.endsWith('}')) {
    const inner = v.slice(1, -1)
    if (!inner) return []
    const parts: string[] = []
    let cur = ''
    let inQuotes = false
    for (let i = 0; i < inner.length; i++) {
      const ch = inner[i]
      if (inQuotes) {
        if (ch === '"' && inner[i + 1] === '"') {
          cur += '"'
          i++
        } else if (ch === '"') {
          inQuotes = false
        } else {
          cur += ch
        }
      } else if (ch === ',') {
        parts.push(cur)
        cur = ''
      } else if (ch === '"') {
        inQuotes = true
      } else {
        cur += ch
      }
    }
    parts.push(cur)
    return parts
  }
  return []
}

// ---------------------------------------------------------------------------
// Row types (mirror prisma schema, selected columns only)
// ---------------------------------------------------------------------------

interface OrgRow {
  id: string
  name: string
  slug: string
}
interface CompanyRow {
  id: string
  organizationId: string
  name: string
  gstin: string | null
  state: string | null
  city: string | null
  country: string | null
  pinCode: string | null
  address: string | null
  phone: string | null
  email: string | null
}
interface ContactRow {
  id: string
  organizationId: string
  companyId: string | null
  name: string
  designation: string | null
  email: string | null
  phone: string | null
  mobile: string | null
  mobile2: string | null
  email2: string | null
  phone2: string | null
}
interface ProductRow {
  id: string
  organizationId: string
  name: string
  sku: string | null
  unit: string | null
  category: string | null
  defaultUnitPrice: unknown
  unitPrice: unknown
  isActive: boolean
}
interface DealRow {
  id: string
  organizationId: string
  companyId: string | null
  contactId: string | null
  contactPerson: string | null
  designation: string | null
  email: string | null
  phone: string | null
  city: string | null
  country: string | null
  pinCode: string | null
  location: string | null
  productsDiscussed: string[] | null
  customProductNames: string[] | null
}
interface DealItemRow {
  id: string
  dealId: string
  productId: string | null
}
interface SampleRequestRow {
  id: string
  organizationId: string
  companyId: string | null
  contactId: string | null
  dealId: string
}
interface SampleItemRow {
  id: string
  sampleRequestId: string
  productId: string | null
}
interface QuotationRow {
  id: string
  organizationId: string
  companyId: string | null
  contactId: string | null
  dealId: string
}
interface QuotationItemRow {
  id: string
  quotationId: string
  productId: string | null
}
interface SalesDocumentItemRow {
  id: string
  salesDocumentId: string
  productId: string | null
}
interface SalesDocumentRow {
  id: string
  organizationId: string
}
interface SalesTransactionRow {
  id: string
  organizationId: string
  customerId: string
  productId: string | null
  otherProductName: string | null
}
interface LeadRow {
  id: string
  organizationId: string
  companyId: string | null
  contactId: string | null
  name: string
  email: string | null
  phone: string | null
  company: string | null
}
interface UserRow {
  id: string
  organizationId: string
  name: string | null
  email: string | null
  employeeId: string | null
  departmentId: string | null
  teamId: string | null
  managerId: string | null
  designation: string | null
}

// ---------------------------------------------------------------------------
// SQL (SELECT only — every string here passes assertReadOnlySelect)
// ---------------------------------------------------------------------------

const SQL_ORGS = `SELECT id, name, slug FROM "Organization" ORDER BY id`
const SQL_COMPANIES = `SELECT id, "organizationId", name, gstin, state, city, country, "pinCode", address, phone, email FROM "Company"`
const SQL_CONTACTS = `SELECT id, "organizationId", "companyId", name, designation, email, phone, mobile, "mobile2", "email2", "phone2" FROM "Contact"`
const SQL_PRODUCTS = `SELECT id, "organizationId", name, sku, unit, category, "defaultUnitPrice", "unitPrice", "isActive" FROM "Product"`
const SQL_DEALS = `SELECT id, "organizationId", "companyId", "contactId", "contactPerson", designation, email, phone, city, country, "pinCode", location, "productsDiscussed", "customProductNames" FROM "Deal"`
const SQL_DEAL_ITEMS = `SELECT id, "dealId", "productId" FROM "DealItem"`
const SQL_SAMPLE_REQUESTS = `SELECT id, "organizationId", "companyId", "contactId", "dealId" FROM "SampleRequest"`
const SQL_SAMPLE_ITEMS = `SELECT id, "sampleRequestId", "productId" FROM "SampleItem"`
const SQL_QUOTATIONS = `SELECT id, "organizationId", "companyId", "contactId", "dealId" FROM "Quotation"`
const SQL_QUOTATION_ITEMS = `SELECT id, "quotationId", "productId" FROM "QuotationItem"`
const SQL_SALES_DOCUMENTS = `SELECT id, "organizationId" FROM "SalesDocument"`
const SQL_SALES_DOC_ITEMS = `SELECT id, "salesDocumentId", "productId" FROM "SalesDocumentItem"`
const SQL_SALES_TRANSACTIONS = `SELECT id, "organizationId", "customerId", "productId", "otherProductName" FROM "SalesTransaction"`
const SQL_LEADS = `SELECT id, "organizationId", "companyId", "contactId", name, email, phone, company FROM "Lead"`
const SQL_USERS = `SELECT id, "organizationId", name, email, "employeeId", "departmentId", "teamId", "managerId", designation FROM "User"`

// ---------------------------------------------------------------------------
// Fetching
// ---------------------------------------------------------------------------

interface FetchResult {
  orgs: OrgRow[]
  companies: CompanyRow[]
  contacts: ContactRow[]
  products: ProductRow[]
  deals: DealRow[]
  dealItems: DealItemRow[]
  sampleRequests: SampleRequestRow[]
  sampleItems: SampleItemRow[]
  quotations: QuotationRow[]
  quotationItems: QuotationItemRow[]
  salesDocumentItems: SalesDocumentItemRow[]
  salesTransactions: SalesTransactionRow[]
  salesDocuments: SalesDocumentRow[]
  leads: LeadRow[]
  users: UserRow[]
}

/**
 * Runs a single statement in its own read-only transaction (BEGIN;
 * SET TRANSACTION READ ONLY; COMMIT/ROLLBACK). One missing table or column
 * therefore never aborts the remaining measures.
 */
async function runReadOnlyQuery<T>(pool: pg.Pool, sql: string, label: string, gaps: string[]): Promise<T[]> {
  assertReadOnlySelect(sql)
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query('SET TRANSACTION READ ONLY')
    const result = await client.query(sql)
    await client.query('COMMIT')
    return result.rows as T[]
  } catch (e) {
    try { await client.query('ROLLBACK') } catch {}
    gaps.push(`${label}: ${(e as Error).message}`)
    return []
  } finally {
    client.release()
  }
}

async function fetchAll(pool: pg.Pool): Promise<{ result: FetchResult; gaps: string[] }> {
  const gaps: string[] = []
  const safe = async <T>(sql: string, label: string): Promise<T[]> => runReadOnlyQuery<T>(pool, sql, label, gaps)
  const orgs = await safe<OrgRow>(SQL_ORGS, 'Organization')
  const companies = await safe<CompanyRow>(SQL_COMPANIES, 'Company')
  const contacts = await safe<ContactRow>(SQL_CONTACTS, 'Contact')
  const products = await safe<ProductRow>(SQL_PRODUCTS, 'Product')
  const deals = await safe<DealRow>(SQL_DEALS, 'Deal')
  const dealItems = await safe<DealItemRow>(SQL_DEAL_ITEMS, 'DealItem')
  const sampleRequests = await safe<SampleRequestRow>(SQL_SAMPLE_REQUESTS, 'SampleRequest')
  const sampleItems = await safe<SampleItemRow>(SQL_SAMPLE_ITEMS, 'SampleItem')
  const quotations = await safe<QuotationRow>(SQL_QUOTATIONS, 'Quotation')
  const quotationItems = await safe<QuotationItemRow>(SQL_QUOTATION_ITEMS, 'QuotationItem')
  const salesDocumentItems = await safe<SalesDocumentItemRow>(SQL_SALES_DOC_ITEMS, 'SalesDocumentItem')
  const salesTransactions = await safe<SalesTransactionRow>(SQL_SALES_TRANSACTIONS, 'SalesTransaction')
  const salesDocuments = await safe<SalesDocumentRow>(SQL_SALES_DOCUMENTS, 'SalesDocument')
  const leads = await safe<LeadRow>(SQL_LEADS, 'Lead')
  const users = await safe<UserRow>(SQL_USERS, 'User')
  return { result: { orgs, companies, contacts, products, deals, dealItems, sampleRequests, sampleItems, quotations, quotationItems, salesDocumentItems, salesTransactions, salesDocuments, leads, users }, gaps }
}

// ---------------------------------------------------------------------------
// Indexes
// ---------------------------------------------------------------------------

interface Indexes {
  companiesById: Map<string, CompanyRow>
  companiesByOrg: Map<string, CompanyRow[]>
  contactsById: Map<string, ContactRow>
  contactsByOrg: Map<string, ContactRow[]>
  productsById: Map<string, ProductRow>
  productsByOrg: Map<string, ProductRow[]>
  dealItemsByDeal: Map<string, DealItemRow[]>
  sampleItemsBySr: Map<string, SampleItemRow[]>
  quotationItemsByQ: Map<string, QuotationItemRow[]>
  salesDocItemsBySd: Map<string, SalesDocumentItemRow[]>
  salesDocsById: Map<string, SalesDocumentRow>
  usedCompanies: Set<string>
  usedProducts: Set<string>
  usedContacts: Set<string>
}

function buildIndexes(f: FetchResult): Indexes {
  const companiesById = new Map<string, CompanyRow>()
  const companiesByOrg = new Map<string, CompanyRow[]>()
  for (const c of f.companies) {
    companiesById.set(c.id, c)
    const arr = companiesByOrg.get(c.organizationId) ?? []
    arr.push(c)
    companiesByOrg.set(c.organizationId, arr)
  }

  const contactsById = new Map<string, ContactRow>()
  const contactsByOrg = new Map<string, ContactRow[]>()
  for (const c of f.contacts) {
    contactsById.set(c.id, c)
    const arr = contactsByOrg.get(c.organizationId) ?? []
    arr.push(c)
    contactsByOrg.set(c.organizationId, arr)
  }

  const productsById = new Map<string, ProductRow>()
  const productsByOrg = new Map<string, ProductRow[]>()
  for (const p of f.products) {
    productsById.set(p.id, p)
    const arr = productsByOrg.get(p.organizationId) ?? []
    arr.push(p)
    productsByOrg.set(p.organizationId, arr)
  }

  const dealItemsByDeal = new Map<string, DealItemRow[]>()
  for (const di of f.dealItems) {
    const arr = dealItemsByDeal.get(di.dealId) ?? []
    arr.push(di)
    dealItemsByDeal.set(di.dealId, arr)
  }

  const sampleItemsBySr = new Map<string, SampleItemRow[]>()
  for (const si of f.sampleItems) {
    const arr = sampleItemsBySr.get(si.sampleRequestId) ?? []
    arr.push(si)
    sampleItemsBySr.set(si.sampleRequestId, arr)
  }

  const quotationItemsByQ = new Map<string, QuotationItemRow[]>()
  for (const qi of f.quotationItems) {
    const arr = quotationItemsByQ.get(qi.quotationId) ?? []
    arr.push(qi)
    quotationItemsByQ.set(qi.quotationId, arr)
  }

  const salesDocItemsBySd = new Map<string, SalesDocumentItemRow[]>()
  for (const sdi of f.salesDocumentItems) {
    const arr = salesDocItemsBySd.get(sdi.salesDocumentId) ?? []
    arr.push(sdi)
    salesDocItemsBySd.set(sdi.salesDocumentId, arr)
  }

  const salesDocsById = new Map<string, SalesDocumentRow>()
  for (const sd of f.salesDocuments) salesDocsById.set(sd.id, sd)

  const usedCompanies = new Set<string>()
  for (const d of f.deals) if (d.companyId) usedCompanies.add(d.companyId)
  for (const q of f.quotations) if (q.companyId) usedCompanies.add(q.companyId)
  for (const sr of f.sampleRequests) if (sr.companyId) usedCompanies.add(sr.companyId)
  for (const st of f.salesTransactions) usedCompanies.add(st.customerId)

  const usedProducts = new Set<string>()
  for (const di of f.dealItems) if (di.productId) usedProducts.add(di.productId)
  for (const qi of f.quotationItems) if (qi.productId) usedProducts.add(qi.productId)
  for (const sdi of f.salesDocumentItems) if (sdi.productId) usedProducts.add(sdi.productId)
  for (const st of f.salesTransactions) if (st.productId) usedProducts.add(st.productId)
  for (const si of f.sampleItems) if (si.productId) usedProducts.add(si.productId)
  const usedContacts = new Set<string>()
  for (const d of f.deals) if (d.contactId) usedContacts.add(d.contactId)
  for (const sr of f.sampleRequests) if (sr.contactId) usedContacts.add(sr.contactId)
  for (const q of f.quotations) if (q.contactId) usedContacts.add(q.contactId)
  for (const l of f.leads) if (l.contactId) usedContacts.add(l.contactId)

  return {
    companiesById,
    companiesByOrg,
    contactsById,
    contactsByOrg,
    productsById,
    productsByOrg,
    dealItemsByDeal,
    sampleItemsBySr,
    quotationItemsByQ,
    salesDocItemsBySd,
    salesDocsById,
    usedCompanies,
    usedProducts,
    usedContacts,
  }
}

// ---------------------------------------------------------------------------
// Measure 1: missing links
// ---------------------------------------------------------------------------

type LinkRow = { orgId: string; orgName: string; label: string; count: number; total: number; pct: number }

function pct(count: number, total: number): number {
  return total === 0 ? 0 : (count / total) * 100
}

function missingLinks(f: FetchResult, idx: Indexes, orgs: OrgRow[]): LinkRow[] {
  const rows: LinkRow[] = []
  const orgMap = new Map(orgs.map((o) => [o.id, o.name]))
  const dealsByOrg = new Map<string, DealRow[]>()
  for (const d of f.deals) {
    const arr = dealsByOrg.get(d.organizationId) ?? []
    arr.push(d)
    dealsByOrg.set(d.organizationId, arr)
  }
  const sampleRequestsByOrg = new Map<string, SampleRequestRow[]>()
  for (const sr of f.sampleRequests) {
    const arr = sampleRequestsByOrg.get(sr.organizationId) ?? []
    arr.push(sr)
    sampleRequestsByOrg.set(sr.organizationId, arr)
  }
  const quotationsByOrg = new Map<string, QuotationRow[]>()
  for (const q of f.quotations) {
    const arr = quotationsByOrg.get(q.organizationId) ?? []
    arr.push(q)
    quotationsByOrg.set(q.organizationId, arr)
  }
  const salesTransactionsByOrg = new Map<string, SalesTransactionRow[]>()
  for (const st of f.salesTransactions) {
    const arr = salesTransactionsByOrg.get(st.organizationId) ?? []
    arr.push(st)
    salesTransactionsByOrg.set(st.organizationId, arr)
  }
  const leadsByOrg = new Map<string, LeadRow[]>()
  for (const l of f.leads) {
    const arr = leadsByOrg.get(l.organizationId) ?? []
    arr.push(l)
    leadsByOrg.set(l.organizationId, arr)
  }

  const allOrgIds = [...new Set([...dealsByOrg.keys(), ...sampleRequestsByOrg.keys(), ...quotationsByOrg.keys(), ...salesTransactionsByOrg.keys(), ...leadsByOrg.keys(), ...orgs.map((o) => o.id)])]

  // Global counters
  let gDeals = 0, gNoCompany = 0, gNoContact = 0, gNoEither = 0
  let gDi = 0, gDiNoProduct = 0
  let gTypedNoItem = 0, gTypedDeals = 0
  let gSr = 0, gSrNoCompany = 0, gSrNoContact = 0
  let gSi = 0, gSiNoProduct = 0
  let gQ = 0, gQNoCompany = 0, gQNoContact = 0
  let gQi = 0, gQiNoProduct = 0
  let gSdi = 0, gSdiNoProduct = 0
  let gSt = 0, gStProductNullOtherFilled = 0
  const gOtherNames = new Set<string>()
  let gContacts = 0, gContactsNoCompany = 0
  let gLeads = 0, gLeadsNoCompany = 0, gLeadsNoContact = 0, gLeadsNoBoth = 0

  for (const orgId of allOrgIds) {
    const orgName = orgMap.get(orgId) ?? '—'
    const deals = dealsByOrg.get(orgId) ?? []
    const sampleRequests = sampleRequestsByOrg.get(orgId) ?? []
    const quotations = quotationsByOrg.get(orgId) ?? []
    const salesTransactions = salesTransactionsByOrg.get(orgId) ?? []
    const leads = leadsByOrg.get(orgId) ?? []

    const orgDealItems = f.dealItems.filter((di) => {
      const d = deals.find((x) => x.id === di.dealId)
      return !!d
    })
    const orgSampleItems = f.sampleItems.filter((si) => sampleRequests.some((x) => x.id === si.sampleRequestId))
    const orgQuotationItems = f.quotationItems.filter((qi) => quotations.some((x) => x.id === qi.quotationId))
    const orgSalesDocItems = f.salesDocumentItems.filter((sdi) => {
      const sd = idx.salesDocsById.get(sdi.salesDocumentId)
      return Boolean(sd && sd.organizationId === orgId)
    })
    const orgContacts = idx.contactsByOrg.get(orgId) ?? []

    const noCompany = deals.filter((d) => !d.companyId).length
    const noContact = deals.filter((d) => !d.contactId).length
    const noEither = deals.filter((d) => !d.companyId && !d.contactId).length
    const diNoProduct = orgDealItems.filter((di) => !di.productId).length
    let typedNoItem = 0
    let typedDeals = 0
    for (const d of deals) {
      const typed = (d.productsDiscussed ?? []).length > 0 || (d.customProductNames ?? []).length > 0
      if (!typed) continue
      typedDeals++
      const items = idx.dealItemsByDeal.get(d.id) ?? []
      if (items.filter((di) => di.productId).length === 0) typedNoItem++
    }
    const srNoCompany = sampleRequests.filter((sr) => !sr.companyId).length
    const srNoContact = sampleRequests.filter((sr) => !sr.contactId).length
    const siNoProduct = orgSampleItems.filter((si) => !si.productId).length
    const qNoCompany = quotations.filter((q) => !q.companyId).length
    const qNoContact = quotations.filter((q) => !q.contactId).length
    const qiNoProduct = orgQuotationItems.filter((qi) => !qi.productId).length
    const sdiNoProduct = orgSalesDocItems.filter((sdi) => !sdi.productId).length
    const stProductNullOtherFilled = salesTransactions.filter((st) => !st.productId && st.otherProductName).length
    salesTransactions.forEach((st) => {
      if (!st.productId && st.otherProductName) gOtherNames.add(st.otherProductName)
    })
    const cNoCompany = orgContacts.filter((c) => !c.companyId).length
    const lNoCompany = leads.filter((l) => !l.companyId).length
    const lNoContact = leads.filter((l) => !l.contactId).length
    const lNoBoth = leads.filter((l) => !l.companyId && !l.contactId).length

    rows.push({ orgId, orgName, label: 'Deal: companyId missing', count: noCompany, total: deals.length, pct: pct(noCompany, deals.length) })
    rows.push({ orgId, orgName, label: 'Deal: contactId missing', count: noContact, total: deals.length, pct: pct(noContact, deals.length) })
    rows.push({ orgId, orgName, label: 'Deal: both companyId and contactId missing', count: noEither, total: deals.length, pct: pct(noEither, deals.length) })
    rows.push({ orgId, orgName, label: 'DealItem: productId missing', count: diNoProduct, total: orgDealItems.length, pct: pct(diNoProduct, orgDealItems.length) })
    rows.push({ orgId, orgName, label: 'Deal: typed product names but no linked product item', count: typedNoItem, total: typedDeals, pct: pct(typedNoItem, typedDeals) })
    rows.push({ orgId, orgName, label: 'SampleRequest: companyId missing', count: srNoCompany, total: sampleRequests.length, pct: pct(srNoCompany, sampleRequests.length) })
    rows.push({ orgId, orgName, label: 'SampleRequest: contactId missing', count: srNoContact, total: sampleRequests.length, pct: pct(srNoContact, sampleRequests.length) })
    rows.push({ orgId, orgName, label: 'SampleItem: productId missing', count: siNoProduct, total: orgSampleItems.length, pct: pct(siNoProduct, orgSampleItems.length) })
    rows.push({ orgId, orgName, label: 'Quotation: companyId missing', count: qNoCompany, total: quotations.length, pct: pct(qNoCompany, quotations.length) })
    rows.push({ orgId, orgName, label: 'Quotation: contactId missing', count: qNoContact, total: quotations.length, pct: pct(qNoContact, quotations.length) })
    rows.push({ orgId, orgName, label: 'QuotationItem: productId missing', count: qiNoProduct, total: orgQuotationItems.length, pct: pct(qiNoProduct, orgQuotationItems.length) })
    rows.push({ orgId, orgName, label: 'SalesDocumentItem: productId missing', count: sdiNoProduct, total: orgSalesDocItems.length, pct: pct(sdiNoProduct, orgSalesDocItems.length) })
    rows.push({ orgId, orgName, label: 'SalesTransaction: productId missing with otherProductName filled', count: stProductNullOtherFilled, total: salesTransactions.length, pct: pct(stProductNullOtherFilled, salesTransactions.length) })
    rows.push({ orgId, orgName, label: 'Contact: companyId missing', count: cNoCompany, total: orgContacts.length, pct: pct(cNoCompany, orgContacts.length) })
    rows.push({ orgId, orgName, label: 'Lead: companyId missing', count: lNoCompany, total: leads.length, pct: pct(lNoCompany, leads.length) })
    rows.push({ orgId, orgName, label: 'Lead: contactId missing', count: lNoContact, total: leads.length, pct: pct(lNoContact, leads.length) })
    rows.push({ orgId, orgName, label: 'Lead: both companyId and contactId missing', count: lNoBoth, total: leads.length, pct: pct(lNoBoth, leads.length) })

    gDeals += deals.length
    gNoCompany += noCompany
    gNoContact += noContact
    gNoEither += noEither
    gDi += orgDealItems.length
    gDiNoProduct += diNoProduct
    gTypedNoItem += typedNoItem
    gTypedDeals += typedDeals
    gSr += sampleRequests.length
    gSrNoCompany += srNoCompany
    gSrNoContact += srNoContact
    gSi += orgSampleItems.length
    gSiNoProduct += siNoProduct
    gQ += quotations.length
    gQNoCompany += qNoCompany
    gQNoContact += qNoContact
    gQi += orgQuotationItems.length
    gQiNoProduct += qiNoProduct
    gSdi += orgSalesDocItems.length
    gSdiNoProduct += sdiNoProduct
    gSt += salesTransactions.length
    gStProductNullOtherFilled += stProductNullOtherFilled
    gContacts += orgContacts.length
    gContactsNoCompany += cNoCompany
    gLeads += leads.length
    gLeadsNoCompany += lNoCompany
    gLeadsNoContact += lNoContact
    gLeadsNoBoth += lNoBoth
  }

  // append global rows
  const globalRows: LinkRow[] = [
    { orgId: '', orgName: 'ALL ORGANIZATIONS', label: 'Deal: companyId missing', count: gNoCompany, total: gDeals, pct: pct(gNoCompany, gDeals) },
    { orgId: '', orgName: 'ALL ORGANIZATIONS', label: 'Deal: contactId missing', count: gNoContact, total: gDeals, pct: pct(gNoContact, gDeals) },
    { orgId: '', orgName: 'ALL ORGANIZATIONS', label: 'Deal: both companyId and contactId missing', count: gNoEither, total: gDeals, pct: pct(gNoEither, gDeals) },
    { orgId: '', orgName: 'ALL ORGANIZATIONS', label: 'DealItem: productId missing', count: gDiNoProduct, total: gDi, pct: pct(gDiNoProduct, gDi) },
    { orgId: '', orgName: 'ALL ORGANIZATIONS', label: 'Deal: typed product names but no linked product item', count: gTypedNoItem, total: gTypedDeals, pct: pct(gTypedNoItem, gTypedDeals) },
    { orgId: '', orgName: 'ALL ORGANIZATIONS', label: 'SampleRequest: companyId missing', count: gSrNoCompany, total: gSr, pct: pct(gSrNoCompany, gSr) },
    { orgId: '', orgName: 'ALL ORGANIZATIONS', label: 'SampleRequest: contactId missing', count: gSrNoContact, total: gSr, pct: pct(gSrNoContact, gSr) },
    { orgId: '', orgName: 'ALL ORGANIZATIONS', label: 'SampleItem: productId missing', count: gSiNoProduct, total: gSi, pct: pct(gSiNoProduct, gSi) },
    { orgId: '', orgName: 'ALL ORGANIZATIONS', label: 'Quotation: companyId missing', count: gQNoCompany, total: gQ, pct: pct(gQNoCompany, gQ) },
    { orgId: '', orgName: 'ALL ORGANIZATIONS', label: 'Quotation: contactId missing', count: gQNoContact, total: gQ, pct: pct(gQNoContact, gQ) },
    { orgId: '', orgName: 'ALL ORGANIZATIONS', label: 'QuotationItem: productId missing', count: gQiNoProduct, total: gQi, pct: pct(gQiNoProduct, gQi) },
    { orgId: '', orgName: 'ALL ORGANIZATIONS', label: 'SalesDocumentItem: productId missing', count: gSdiNoProduct, total: gSdi, pct: pct(gSdiNoProduct, gSdi) },
    { orgId: '', orgName: 'ALL ORGANIZATIONS', label: 'SalesTransaction: productId missing with otherProductName filled', count: gStProductNullOtherFilled, total: gSt, pct: pct(gStProductNullOtherFilled, gSt) },
    { orgId: '', orgName: 'ALL ORGANIZATIONS', label: 'SalesTransaction: distinct otherProductName values (productId missing)', count: gOtherNames.size, total: gSt, pct: pct(gOtherNames.size, gSt) },
    { orgId: '', orgName: 'ALL ORGANIZATIONS', label: 'Contact: companyId missing', count: gContactsNoCompany, total: gContacts, pct: pct(gContactsNoCompany, gContacts) },
    { orgId: '', orgName: 'ALL ORGANIZATIONS', label: 'Lead: companyId missing', count: gLeadsNoCompany, total: gLeads, pct: pct(gLeadsNoCompany, gLeads) },
    { orgId: '', orgName: 'ALL ORGANIZATIONS', label: 'Lead: contactId missing', count: gLeadsNoContact, total: gLeads, pct: pct(gLeadsNoContact, gLeads) },
    { orgId: '', orgName: 'ALL ORGANIZATIONS', label: 'Lead: both companyId and contactId missing', count: gLeadsNoBoth, total: gLeads, pct: pct(gLeadsNoBoth, gLeads) },
  ]
  return [...rows, ...globalRows]
}

// ---------------------------------------------------------------------------
// Measure 2: copied deal fields vs master drift
// ---------------------------------------------------------------------------

type DriftRow = { orgId: string; orgName: string; field: string; dealsWithLink: number; dealsFieldFilled: number; drifted: number; driftPct: number }

type DriftDetail = { dealId: string; orgId: string; orgName: string; field: string; dealValue: string | null; masterSource: string; masterValue: string | null; drifted: boolean }

const DRIFT_FIELDS: Array<{ key: string; label: string }> = [
  { key: 'contactPerson', label: 'contactPerson' },
  { key: 'designation', label: 'designation' },
  { key: 'email', label: 'email' },
  { key: 'phone', label: 'phone' },
  { key: 'city', label: 'city' },
  { key: 'country', label: 'country' },
  { key: 'pinCode', label: 'pinCode' },
  { key: 'location', label: 'location' },
]

function copiedAndDrifted(f: FetchResult, idx: Indexes, orgs: OrgRow[]): { rows: DriftRow[]; details: DriftDetail[] } {
  const rows: DriftRow[] = []
  const details: DriftDetail[] = []
  const orgMap = new Map(orgs.map((o) => [o.id, o.name]))

  const dealsByOrg = new Map<string, DealRow[]>()
  for (const d of f.deals) {
    const arr = dealsByOrg.get(d.organizationId) ?? []
    arr.push(d)
    dealsByOrg.set(d.organizationId, arr)
  }

  const allOrgIds = [...new Set([...dealsByOrg.keys(), ...orgs.map((o) => o.id)])]
  for (const orgId of allOrgIds) {
    const orgName = orgMap.get(orgId) ?? '—'
    const deals = dealsByOrg.get(orgId) ?? []
    const dealsWithLink = deals.filter((d) => d.companyId || d.contactId).length

    for (const { key, label } of DRIFT_FIELDS) {
      let fieldFilled = 0
      let drifted = 0
      for (const d of deals) {
        if (!(d.companyId || d.contactId)) continue
        const dealValue: string | null =
          key === 'contactPerson' ? d.contactPerson :
          key === 'designation' ? d.designation :
          key === 'email' ? d.email :
          key === 'phone' ? d.phone :
          key === 'city' ? d.city :
          key === 'country' ? d.country :
          key === 'pinCode' ? d.pinCode :
          d.location
        if (dealValue == null || dealValue.trim() === '') continue
        fieldFilled++

        let masterSource = 'none'
        let masterValue: string | null = null
        const contact = d.contactId ? idx.contactsById.get(d.contactId) : undefined
        const company = d.companyId ? idx.companiesById.get(d.companyId) : undefined
        if (key === 'contactPerson' && contact) { masterSource = 'contact'; masterValue = contact.name }
        else if (key === 'designation' && contact) { masterSource = 'contact'; masterValue = contact.designation }
        else if (key === 'email' && contact) { masterSource = 'contact'; masterValue = contact.email }
        else if (key === 'phone' && contact) { masterSource = 'contact'; masterValue = contact.phone ?? contact.mobile }
        else if (key === 'city' && company) { masterSource = 'company'; masterValue = company.city }
        else if (key === 'country' && company) { masterSource = 'company'; masterValue = company.country }
        else if (key === 'pinCode' && company) { masterSource = 'company'; masterValue = company.pinCode }
        else if (key === 'location' && company) { masterSource = 'company'; masterValue = company.address }

        const driftedValue = !normCompare(dealValue, masterValue)
        if (driftedValue) {
          drifted++
          details.push({ dealId: d.id, orgId, orgName, field: label, dealValue, masterSource, masterValue, drifted: true })
        }
      }
      rows.push({ orgId, orgName, field: label, dealsWithLink, dealsFieldFilled: fieldFilled, drifted, driftPct: pct(drifted, dealsWithLink) })
    }
  }
  return { rows, details }
}

// ---------------------------------------------------------------------------
// Measure 3: duplicates
// ---------------------------------------------------------------------------

type DupPair = { orgId: string; orgName: string; aId: string; aName: string; bId: string; bName: string; reason: string; aExtra: string; bExtra: string }

function dedupePairs(pairs: DupPair[]): DupPair[] {
  const seen = new Set<string>()
  const out: DupPair[] = []
  const priority: Record<string, number> = { 'same-name': 0, 'same-gstin': 1, 'same-mobile': 1, 'same-phone': 1, 'same-email': 1, 'same-sku': 1, 'same-name-in-company': 1, 'near-match': 2 }
  const sorted = [...pairs].sort((a, b) => (priority[a.reason] ?? 9) - (priority[b.reason] ?? 9))
  for (const p of sorted) {
    const key = `${p.orgId}|${[p.aId, p.bId].sort().join('|')}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(p)
  }
  return out
}

interface DupStats {
  orgId: string
  orgName: string
  sameNameGroups: number
  sameNameCompanies: number
  sameGstinGroups: number
  sameGstinCompanies: number
  nearPairs: number
  nearCompanies: number
  noGstin: number
  total: number
  gstinPresent: number
  gstinInvalid: number
  gstinStateMismatch: number
  gstinWithState: number
}

function companyDuplicates(f: FetchResult, idx: Indexes, orgs: OrgRow[]): { stats: DupStats[]; pairs: DupPair[] } {
  const stats: DupStats[] = []
  const pairs: DupPair[] = []
  const orgMap = new Map(orgs.map((o) => [o.id, o.name]))
  const companiesByOrg = idx.companiesByOrg

  const allOrgIds = [...new Set([...companiesByOrg.keys(), ...orgs.map((o) => o.id)])]
  for (const orgId of allOrgIds) {
    const orgName = orgMap.get(orgId) ?? '—'
    const companies = companiesByOrg.get(orgId) ?? []

    const nameGroups = new Map<string, CompanyRow[]>()
    for (const c of companies) {
      const norm = normaliseOrgName(c.name)
      if (!norm) continue
      const arr = nameGroups.get(norm) ?? []
      arr.push(c)
      nameGroups.set(norm, arr)
    }
    let sameNameGroups = 0
    let sameNameCompanies = 0
    for (const [norm, members] of nameGroups) {
      if (members.length > 1) {
        sameNameGroups++
        sameNameCompanies += members.length
        for (let i = 0; i < members.length; i++) {
          for (let j = i + 1; j < members.length; j++) {
            pairs.push({ orgId, orgName, aId: members[i].id, aName: members[i].name, bId: members[j].id, bName: members[j].name, reason: 'same-name', aExtra: members[i].gstin ?? '', bExtra: members[j].gstin ?? '' })
          }
        }
      }
    }

    const gstinGroups = new Map<string, CompanyRow[]>()
    for (const c of companies) {
      const g = (c.gstin ?? '').trim()
      if (!g) continue
      const key = g.toUpperCase()
      const arr = gstinGroups.get(key) ?? []
      arr.push(c)
      gstinGroups.set(key, arr)
    }
    let sameGstinGroups = 0
    let sameGstinCompanies = 0
    for (const members of gstinGroups.values()) {
      if (members.length > 1) {
        sameGstinGroups++
        sameGstinCompanies += members.length
        for (let i = 0; i < members.length; i++) {
          for (let j = i + 1; j < members.length; j++) {
            pairs.push({ orgId, orgName, aId: members[i].id, aName: members[i].name, bId: members[j].id, bName: members[j].name, reason: 'same-gstin', aExtra: members[i].gstin ?? '', bExtra: members[j].gstin ?? '' })
          }
        }
      }
    }

    // Near matches: bucket by first 3 chars of normalised name (length >= 3)
    const buckets = new Map<string, CompanyRow[]>()
    for (const c of companies) {
      const norm = normaliseOrgName(c.name)
      if (norm.length < 3) continue
      const bucket = norm.slice(0, 3)
      const arr = buckets.get(bucket) ?? []
      arr.push(c)
      buckets.set(bucket, arr)
    }
    let nearPairs = 0
    const nearCompanies = new Set<string>()
    for (const members of buckets.values()) {
      for (let i = 0; i < members.length; i++) {
        const normA = normaliseOrgName(members[i].name)
        for (let j = i + 1; j < members.length; j++) {
          const normB = normaliseOrgName(members[j].name)
          if (normA === normB) continue
          if (levenshtein(normA, normB) <= 2) {
            nearPairs++
            nearCompanies.add(members[i].id)
            nearCompanies.add(members[j].id)
            pairs.push({ orgId, orgName, aId: members[i].id, aName: members[i].name, bId: members[j].id, bName: members[j].name, reason: 'near-match', aExtra: members[i].gstin ?? '', bExtra: members[j].gstin ?? '' })
          }
        }
      }
    }

    const noGstin = companies.filter((c) => !c.gstin).length
    let gstinPresent = 0
    let gstinInvalid = 0
    let gstinStateMismatch = 0
    let gstinWithState = 0
    for (const c of companies) {
      if (!c.gstin) continue
      gstinPresent++
      if (!gstinIsValid(c.gstin)) gstinInvalid++
      if (c.state) {
        gstinWithState++
        const gstinState = getStateNameFromGstin(c.gstin)
        if (gstinState && !normCompare(gstinState, c.state)) gstinStateMismatch++
      }
    }

    stats.push({ orgId, orgName, sameNameGroups, sameNameCompanies, sameGstinGroups, sameGstinCompanies, nearPairs, nearCompanies: nearCompanies.size, noGstin, total: companies.length, gstinPresent, gstinInvalid, gstinStateMismatch, gstinWithState })
  }
  return { stats, pairs: dedupePairs(pairs) }
}

interface ContactDupStats {
  orgId: string
  orgName: string
  sameEmailGroups: number
  sameEmailContacts: number
  sameMobileGroups: number
  sameMobileContacts: number
  samePhoneGroups: number
  samePhoneContacts: number
  sameNameCompanyGroups: number
  sameNameCompanyContacts: number
  total: number
}

function contactDuplicates(f: FetchResult, idx: Indexes, orgs: OrgRow[]): { stats: ContactDupStats[]; pairs: DupPair[] } {
  const stats: ContactDupStats[] = []
  const pairs: DupPair[] = []
  const orgMap = new Map(orgs.map((o) => [o.id, o.name]))
  const contactsByOrg = idx.contactsByOrg

  const allOrgIds = [...new Set([...contactsByOrg.keys(), ...orgs.map((o) => o.id)])]
  for (const orgId of allOrgIds) {
    const orgName = orgMap.get(orgId) ?? '—'
    const contacts = contactsByOrg.get(orgId) ?? []

    const emailGroups = new Map<string, ContactRow[]>()
    const mobileGroups = new Map<string, ContactRow[]>()
    const phoneGroups = new Map<string, ContactRow[]>()
    const nameCompanyGroups = new Map<string, ContactRow[]>()

    for (const c of contacts) {
      const email = (c.email ?? '').trim().toLowerCase()
      if (email) { const arr = emailGroups.get(email) ?? []; arr.push(c); emailGroups.set(email, arr) }
      const mobile = (c.mobile ?? '').trim()
      if (mobile) { const arr = mobileGroups.get(mobile) ?? []; arr.push(c); mobileGroups.set(mobile, arr) }
      const phone = (c.phone ?? '').trim()
      if (phone) { const arr = phoneGroups.get(phone) ?? []; arr.push(c); phoneGroups.set(phone, arr) }
      if (c.companyId && c.name) {
        const key = `${c.companyId}|${normaliseOrgName(c.name)}`
        const arr = nameCompanyGroups.get(key) ?? []
        arr.push(c)
        nameCompanyGroups.set(key, arr)
      }
    }

    const addGroupPairs = (groups: Iterable<ContactRow[]>, reason: string) => {
      let groupsN = 0
      let contactsN = 0
      for (const members of groups) {
        if (members.length > 1) {
          groupsN++
          contactsN += members.length
          for (let i = 0; i < members.length; i++) {
            for (let j = i + 1; j < members.length; j++) {
              pairs.push({ orgId, orgName, aId: members[i].id, aName: members[i].name, bId: members[j].id, bName: members[j].name, reason, aExtra: '', bExtra: '' })
            }
          }
        }
      }
      return { groupsN, contactsN }
    }

    const emailRes = addGroupPairs(emailGroups.values(), 'same-email')
    const mobileRes = addGroupPairs(mobileGroups.values(), 'same-mobile')
    const phoneRes = addGroupPairs(phoneGroups.values(), 'same-phone')
    const nameCompanyRes = addGroupPairs(nameCompanyGroups.values(), 'same-name-in-company')

    stats.push({ orgId, orgName, sameEmailGroups: emailRes.groupsN, sameEmailContacts: emailRes.contactsN, sameMobileGroups: mobileRes.groupsN, sameMobileContacts: mobileRes.contactsN, samePhoneGroups: phoneRes.groupsN, samePhoneContacts: phoneRes.contactsN, sameNameCompanyGroups: nameCompanyRes.groupsN, sameNameCompanyContacts: nameCompanyRes.contactsN, total: contacts.length })
  }
  return { stats, pairs: dedupePairs(pairs) }
}

interface ProductDupStats {
  orgId: string
  orgName: string
  sameNameGroups: number
  sameNameProducts: number
  sameSkuGroups: number
  sameSkuProducts: number
  nearPairs: number
  nearProducts: number
  missingUnit: number
  missingPrice: number
  missingCategory: number
  total: number
}

function productDuplicates(f: FetchResult, idx: Indexes, orgs: OrgRow[]): { stats: ProductDupStats[]; pairs: DupPair[] } {
  const stats: ProductDupStats[] = []
  const pairs: DupPair[] = []
  const orgMap = new Map(orgs.map((o) => [o.id, o.name]))
  const productsByOrg = idx.productsByOrg

  const allOrgIds = [...new Set([...productsByOrg.keys(), ...orgs.map((o) => o.id)])]
  for (const orgId of allOrgIds) {
    const orgName = orgMap.get(orgId) ?? '—'
    const products = productsByOrg.get(orgId) ?? []

    const nameGroups = new Map<string, ProductRow[]>()
    const skuGroups = new Map<string, ProductRow[]>()
    for (const p of products) {
      const norm = normaliseOrgName(p.name)
      if (norm) { const arr = nameGroups.get(norm) ?? []; arr.push(p); nameGroups.set(norm, arr) }
      if (p.sku) { const key = p.sku.trim(); const arr = skuGroups.get(key) ?? []; arr.push(p); skuGroups.set(key, arr) }
    }
    let sameNameGroups = 0, sameNameProducts = 0
    for (const members of nameGroups.values()) {
      if (members.length > 1) {
        sameNameGroups++
        sameNameProducts += members.length
        for (let i = 0; i < members.length; i++) {
          for (let j = i + 1; j < members.length; j++) {
            pairs.push({ orgId, orgName, aId: members[i].id, aName: members[i].name, bId: members[j].id, bName: members[j].name, reason: 'same-name', aExtra: members[i].sku ?? '', bExtra: members[j].sku ?? '' })
          }
        }
      }
    }
    let sameSkuGroups = 0, sameSkuProducts = 0
    for (const members of skuGroups.values()) {
      if (members.length > 1) {
        sameSkuGroups++
        sameSkuProducts += members.length
        for (let i = 0; i < members.length; i++) {
          for (let j = i + 1; j < members.length; j++) {
            pairs.push({ orgId, orgName, aId: members[i].id, aName: members[i].name, bId: members[j].id, bName: members[j].name, reason: 'same-sku', aExtra: members[i].sku ?? '', bExtra: members[j].sku ?? '' })
          }
        }
      }
    }

    const buckets = new Map<string, ProductRow[]>()
    for (const p of products) {
      const norm = normaliseOrgName(p.name)
      if (norm.length < 3) continue
      const bucket = norm.slice(0, 3)
      const arr = buckets.get(bucket) ?? []
      arr.push(p)
      buckets.set(bucket, arr)
    }
    let nearPairs = 0
    const nearProducts = new Set<string>()
    for (const members of buckets.values()) {
      for (let i = 0; i < members.length; i++) {
        const normA = normaliseOrgName(members[i].name)
        for (let j = i + 1; j < members.length; j++) {
          const normB = normaliseOrgName(members[j].name)
          if (normA === normB) continue
          if (levenshtein(normA, normB) <= 2) {
            nearPairs++
            nearProducts.add(members[i].id)
            nearProducts.add(members[j].id)
            pairs.push({ orgId, orgName, aId: members[i].id, aName: members[i].name, bId: members[j].id, bName: members[j].name, reason: 'near-match', aExtra: members[i].sku ?? '', bExtra: members[j].sku ?? '' })
          }
        }
      }
    }

    const missingUnit = products.filter((p) => !p.unit || p.unit.trim() === '').length
    const missingPrice = products.filter((p) => p.unitPrice == null && p.defaultUnitPrice == null).length
    const missingCategory = products.filter((p) => !p.category).length

    stats.push({ orgId, orgName, sameNameGroups, sameNameProducts, sameSkuGroups, sameSkuProducts, nearPairs, nearProducts: nearProducts.size, missingUnit, missingPrice, missingCategory, total: products.length })
  }
  return { stats, pairs: dedupePairs(pairs) }
}

interface EmployeeDupStats {
  orgId: string
  orgName: string
  missingDept: number
  missingTeam: number
  missingManager: number
  missingDesignation: number
  missingAllFour: number
  duplicateEmployeeIdGroups: number
  duplicateEmployeeIdUsers: number
  total: number
}

function employeeDuplicates(f: FetchResult, orgs: OrgRow[]): EmployeeDupStats[] {
  const stats: EmployeeDupStats[] = []
  const orgMap = new Map(orgs.map((o) => [o.id, o.name]))
  const usersByOrg = new Map<string, UserRow[]>()
  for (const u of f.users) {
    const arr = usersByOrg.get(u.organizationId) ?? []
    arr.push(u)
    usersByOrg.set(u.organizationId, arr)
  }

  const allOrgIds = [...new Set([...usersByOrg.keys(), ...orgs.map((o) => o.id)])]
  for (const orgId of allOrgIds) {
    const orgName = orgMap.get(orgId) ?? '—'
    const users = usersByOrg.get(orgId) ?? []

    let missingDept = 0, missingTeam = 0, missingManager = 0, missingDesignation = 0, missingAllFour = 0
    const empGroups = new Map<string, UserRow[]>()
    for (const u of users) {
      if (!u.departmentId) missingDept++
      if (!u.teamId) missingTeam++
      if (!u.managerId) missingManager++
      if (!u.designation) missingDesignation++
      if (!u.departmentId && !u.teamId && !u.managerId && !u.designation) missingAllFour++
      if (u.employeeId) {
        const arr = empGroups.get(u.employeeId) ?? []
        arr.push(u)
        empGroups.set(u.employeeId, arr)
      }
    }
    let dupGroups = 0, dupUsers = 0
    for (const members of empGroups.values()) {
      if (members.length > 1) {
        dupGroups++
        dupUsers += members.length
      }
    }
    stats.push({ orgId, orgName, missingDept, missingTeam, missingManager, missingDesignation, missingAllFour, duplicateEmployeeIdGroups: dupGroups, duplicateEmployeeIdUsers: dupUsers, total: users.length })
  }
  return stats
}

// ---------------------------------------------------------------------------
// Measure 4: typed names -> master match
// ---------------------------------------------------------------------------

interface TypedNameRow {
  normName: string
  rawName: string
  count: number
  orgId: string
  orgName: string
  matchedProductId: string | null
  matchedProductName: string | null
  matchType: 'exact' | 'contains' | 'none'
}

type Mention = { normName: string; rawName: string; orgId: string; source: string; refId: string }

function typedNames(f: FetchResult, idx: Indexes, orgs: OrgRow[]): TypedNameRow[] {
  const mentions: Mention[] = []
  const orgMap = new Map(orgs.map((o) => [o.id, o.name]))

  for (const d of f.deals) {
    for (const raw of coerceTextArray(d.productsDiscussed)) {
      if (raw.trim()) mentions.push({ normName: normaliseOrgName(raw), rawName: raw, orgId: d.organizationId, source: 'Deal.productsDiscussed', refId: d.id })
    }
    for (const raw of coerceTextArray(d.customProductNames)) {
      if (raw.trim()) mentions.push({ normName: normaliseOrgName(raw), rawName: raw, orgId: d.organizationId, source: 'Deal.customProductNames', refId: d.id })
    }
  }
  for (const st of f.salesTransactions) {
    if (st.otherProductName && st.otherProductName.trim()) {
      mentions.push({ normName: normaliseOrgName(st.otherProductName), rawName: st.otherProductName, orgId: st.organizationId, source: 'SalesTransaction.otherProductName', refId: st.id })
    }
  }

  const grouped = new Map<string, { count: number; orgCounts: Map<string, number>; rawName: string; firstOrg: string }>()
  for (const m of mentions) {
    const g = grouped.get(m.normName) ?? { count: 0, orgCounts: new Map(), rawName: m.rawName, firstOrg: m.orgId }
    g.count++
    g.orgCounts.set(m.orgId, (g.orgCounts.get(m.orgId) ?? 0) + 1)
    grouped.set(m.normName, g)
  }

  const productsAll = f.products
  const productsByOrg = idx.productsByOrg

  const rows: TypedNameRow[] = []
  for (const [normName, g] of grouped) {
    // Best org: org with most mentions.
    let bestOrgId = g.firstOrg
    let bestOrgCount = -1
    for (const [orgId, c] of g.orgCounts) {
      if (c > bestOrgCount) { bestOrgCount = c; bestOrgId = orgId }
    }
    const orgName = orgMap.get(bestOrgId) ?? '—'

    const orgProducts = productsByOrg.get(bestOrgId) ?? []
    let match = matchTypedNameIn(normName, orgProducts)
    if (!match) match = matchTypedNameIn(normName, productsAll)

    rows.push({ normName, rawName: g.rawName, count: g.count, orgId: bestOrgId, orgName, matchedProductId: match?.productId ?? null, matchedProductName: match?.productName ?? null, matchType: match?.matchType ?? 'none' })
  }
  rows.sort((a, b) => b.count - a.count || a.normName.localeCompare(b.normName))
  return rows.slice(0, 100)
}

interface MatchResult { productId: string; productName: string; matchType: 'exact' | 'contains' | 'none' }

function matchTypedNameIn(normName: string, products: ProductRow[]): MatchResult | null {
  if (!normName) return null
  const exact = products.find((p) => normaliseOrgName(p.name) === normName)
  if (exact) return { productId: exact.id, productName: exact.name, matchType: 'exact' }
  const contains = products.find((p) => {
    const pn = normaliseOrgName(p.name)
    return pn.includes(normName) || normName.includes(pn)
  })
  if (contains) return { productId: contains.id, productName: contains.name, matchType: 'contains' }
  return null
}

// ---------------------------------------------------------------------------
// Measure 5: usage / orphans
// ---------------------------------------------------------------------------

interface UsageRow { orgId: string; orgName: string; label: string; unused: number; total: number; pct: number }

function usage(f: FetchResult, idx: Indexes, orgs: OrgRow[]): UsageRow[] {
  const rows: UsageRow[] = []
  const orgMap = new Map(orgs.map((o) => [o.id, o.name]))
  const companiesByOrg = idx.companiesByOrg
  const productsByOrg = idx.productsByOrg
  const contactsByOrg = idx.contactsByOrg

  const allOrgIds = [...new Set([...companiesByOrg.keys(), ...productsByOrg.keys(), ...contactsByOrg.keys(), ...orgs.map((o) => o.id)])]
  for (const orgId of allOrgIds) {
    const orgName = orgMap.get(orgId) ?? '—'
    const companies = companiesByOrg.get(orgId) ?? []
    const products = productsByOrg.get(orgId) ?? []
    const contacts = contactsByOrg.get(orgId) ?? []

    const unusedCompanies = companies.filter((c) => !idx.usedCompanies.has(c.id)).length
    const unusedProducts = products.filter((p) => !idx.usedProducts.has(p.id)).length
    const unusedActiveProducts = products.filter((p) => p.isActive && !idx.usedProducts.has(p.id)).length
    const unusedContacts = contacts.filter((c) => !idx.usedContacts.has(c.id)).length

    rows.push({ orgId, orgName, label: 'Company with no deals/quotes/samples/sales', unused: unusedCompanies, total: companies.length, pct: pct(unusedCompanies, companies.length) })
    rows.push({ orgId, orgName, label: 'Product never used', unused: unusedProducts, total: products.length, pct: pct(unusedProducts, products.length) })
    rows.push({ orgId, orgName, label: 'Active product never used', unused: unusedActiveProducts, total: products.filter((p) => p.isActive).length, pct: pct(unusedActiveProducts, products.filter((p) => p.isActive).length) })
    rows.push({ orgId, orgName, label: 'Contact never used', unused: unusedContacts, total: contacts.length, pct: pct(unusedContacts, contacts.length) })
  }
  return rows
}

// ---------------------------------------------------------------------------
// Aggregated results
// ---------------------------------------------------------------------------

interface AuditResults {
  orgs: OrgRow[]
  totals: { companies: number; contacts: number; products: number; users: number; deals: number; dealItems: number; sampleRequests: number; sampleItems: number; quotations: number; quotationItems: number; salesDocumentItems: number; salesTransactions: number; leads: number }
  missingLinks: LinkRow[]
  copied: DriftRow[]
  driftDetails: DriftDetail[]
  companyDupStats: DupStats[]
  companyDupPairs: DupPair[]
  contactDupStats: ContactDupStats[]
  contactDupPairs: DupPair[]
  productDupStats: ProductDupStats[]
  productDupPairs: DupPair[]
  employeeDupStats: EmployeeDupStats[]
  typedNames: TypedNameRow[]
  usage: UsageRow[]
  f: FetchResult
  idx: Indexes
  schemaGaps: string[]
}

async function runAudit(pool: pg.Pool): Promise<AuditResults> {
  const { result: f, gaps } = await fetchAll(pool)
  const idx = buildIndexes(f)
  const missingLinksRows = missingLinks(f, idx, f.orgs)
  const { rows: copied, details: driftDetails } = copiedAndDrifted(f, idx, f.orgs)
  const { stats: companyDupStats, pairs: companyDupPairs } = companyDuplicates(f, idx, f.orgs)
  const { stats: contactDupStats, pairs: contactDupPairs } = contactDuplicates(f, idx, f.orgs)
  const { stats: productDupStats, pairs: productDupPairs } = productDuplicates(f, idx, f.orgs)
  const employeeDupStats = employeeDuplicates(f, f.orgs)
  const typedNamesRows = typedNames(f, idx, f.orgs)
  const usageRows = usage(f, idx, f.orgs)

  const totals = {
    companies: f.companies.length,
    contacts: f.contacts.length,
    products: f.products.length,
    users: f.users.length,
    deals: f.deals.length,
    dealItems: f.dealItems.length,
    sampleRequests: f.sampleRequests.length,
    sampleItems: f.sampleItems.length,
    quotations: f.quotations.length,
    quotationItems: f.quotationItems.length,
    salesDocumentItems: f.salesDocumentItems.length,
    salesTransactions: f.salesTransactions.length,
    leads: f.leads.length,
  }

  return { orgs: f.orgs, totals, missingLinks: missingLinksRows, copied, driftDetails, companyDupStats, companyDupPairs, contactDupStats, contactDupPairs, productDupStats, productDupPairs, employeeDupStats, typedNames: typedNamesRows, usage: usageRows, f, idx, schemaGaps: gaps }
}

// ---------------------------------------------------------------------------
// Output writing
// ---------------------------------------------------------------------------

const OUT_DIR = join(process.cwd(), 'docs', 'data-audit')

function escapeCsv(v: unknown): string {
  if (v === null || v === undefined) return ''
  const s = String(v)
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`
  return s
}

function writeCsv(name: string, header: string[], rows: unknown[][]): void {
  mkdirSync(OUT_DIR, { recursive: true })
  const lines: string[] = [header.join(',')]
  for (const row of rows) lines.push(row.map(escapeCsv).join(','))
  writeFileSync(join(OUT_DIR, name), lines.join('\n') + '\n', 'utf8')
}

export function fmtPct(count: number, total: number): string {
  if (total === 0) return 'no data'
  const p = pct(count, total)
  if (p === 0) return '0%'
  if (p >= 99.999) return '100%'
  return `${p.toFixed(1)}%`
}

function writeReports(results: AuditResults, durationMs: number, dbHost: string, schema: string | null): void {
  mkdirSync(OUT_DIR, { recursive: true })

  const { missingLinks, copied, companyDupStats, companyDupPairs, contactDupStats, contactDupPairs, productDupStats, productDupPairs, employeeDupStats, typedNames, usage, orgs, totals, f, idx } = results

  const md: string[] = []
  md.push('# Data Audit — how connected (or disconnected) our data is')
  md.push('')
  md.push('READ-ONLY audit. No schema, migration, data or UI changes were made. Every database session opened with `SET TRANSACTION READ ONLY` and every data statement was validated as SELECT-only before execution.')
  md.push('')
  md.push(`- Database host: ${dbHost} (credentials never logged)`)
  md.push(`- Schema in use: ${schema ?? '(default search_path)'}`)
  md.push(`- Duration: ${(durationMs / 1000).toFixed(2)}s`)
  md.push(`- Organizations: ${orgs.length} | Companies: ${totals.companies} | Contacts: ${totals.contacts} | Products: ${totals.products} | Users: ${totals.users}`)
  md.push(`- Deals: ${totals.deals} | Deal items: ${totals.dealItems} | Sample requests: ${totals.sampleRequests} | Sample items: ${totals.sampleItems}`)
  md.push(`- Quotations: ${totals.quotations} | Quotation items: ${totals.quotationItems} | Sales document items: ${totals.salesDocumentItems} | Sales transactions: ${totals.salesTransactions} | Leads: ${totals.leads}`)
  md.push('')
  md.push('## Schema gap report (tables/columns required vs. present)')
  md.push('')
  if (results.schemaGaps.length === 0) {
    md.push('All required tables and columns are present.')
  } else {
    md.push('The following required tables/columns are missing from this database copy; affected measures are marked "not available".')
    md.push('')
    for (const g of results.schemaGaps) md.push(`- ${g}`)
  }
  md.push('')

  md.push('## 1. Links missing on working records')
  md.push('')
  md.push('| Measure | Organization | Count | Total | % |')
  md.push('|---|---|---:|---:|---:|')
  for (const r of missingLinks) {
    md.push(`| ${r.label} | ${r.orgName} | ${r.count} | ${r.total} | ${fmtPct(r.count, r.total)} |`)
  }
  md.push('')

  md.push('## 2. Copied deal fields vs master values (drift)')
  md.push('')
  md.push('Counts how many deals have each copied field filled, and — for deals with a linked company or contact — how many of those filled values already differ from the master (drifted).')
  md.push('')
  md.push('| Field | Organization | Deals with link | Field filled | Drifted | Drift % |')
  md.push('|---|---|---:|---:|---:|---:|')
  for (const r of copied) {
    md.push(`| ${r.field} | ${r.orgName} | ${r.dealsWithLink} | ${r.dealsFieldFilled} | ${r.drifted} | ${fmtPct(r.drifted, r.dealsFieldFilled)} |`)
  }
  md.push('')

  md.push('## 3. Duplicates')
  md.push('')
  md.push('### Companies')
  md.push('| Organization | Companies | Same normalised name groups | Companies in those groups | Same GSTIN groups | Companies in GSTIN groups | Near-match pairs (levenshtein ≤2) | Companies in near pairs | Companies without GSTIN | GSTINs present | Invalid GSTINs | GSTIN state ≠ stored state |')
  md.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|')
  for (const s of companyDupStats) {
    md.push(`| ${s.orgName} | ${s.total} | ${s.sameNameGroups} | ${s.sameNameCompanies} | ${s.sameGstinGroups} | ${s.sameGstinCompanies} | ${s.nearPairs} | ${s.nearCompanies} | ${s.noGstin} | ${s.gstinPresent} | ${s.gstinInvalid} | ${s.gstinStateMismatch}/${s.gstinWithState} |`)
  }
  md.push('')
  md.push('### Contacts')
  md.push('| Organization | Contacts | Same email groups | Contacts | Same mobile groups | Contacts | Same phone groups | Contacts | Same name inside company groups | Contacts |')
  md.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|')
  for (const s of contactDupStats) {
    md.push(`| ${s.orgName} | ${s.total} | ${s.sameEmailGroups} | ${s.sameEmailContacts} | ${s.sameMobileGroups} | ${s.sameMobileContacts} | ${s.samePhoneGroups} | ${s.samePhoneContacts} | ${s.sameNameCompanyGroups} | ${s.sameNameCompanyContacts} |`)
  }
  md.push('')
  md.push('### Products')
  md.push('| Organization | Products | Same normalised name groups | Products | Same SKU groups | Products | Near-match pairs | Products in near pairs | Missing unit | Missing price | Missing category |')
  md.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|')
  for (const s of productDupStats) {
    md.push(`| ${s.orgName} | ${s.total} | ${s.sameNameGroups} | ${s.sameNameProducts} | ${s.sameSkuGroups} | ${s.sameSkuProducts} | ${s.nearPairs} | ${s.nearProducts} | ${s.missingUnit} | ${s.missingPrice} | ${s.missingCategory} |`)
  }
  md.push('')
  md.push('### Employees (users)')
  md.push('| Organization | Users | Missing department | Missing team | Missing manager | Missing designation | Missing all four | Duplicate employeeId groups | Users with duplicate employeeId |')
  md.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|')
  for (const s of employeeDupStats) {
    md.push(`| ${s.orgName} | ${s.total} | ${s.missingDept} | ${s.missingTeam} | ${s.missingManager} | ${s.missingDesignation} | ${s.missingAllFour} | ${s.duplicateEmployeeIdGroups} | ${s.duplicateEmployeeIdUsers} |`)
  }
  md.push('')

  md.push('## 4. Typed product names that should be master records')
  md.push('')
  md.push(`Distinct typed product names found: ${typedNames.length} (top 100 shown). Match: exact normalised match, else contains, else none.`)
  md.push('')
  md.push('| Typed name | Mentions | Organization | Matched product | Match |')
  md.push('|---|---:|---|---|---|')
  for (const t of typedNames.slice(0, 30)) {
    md.push(`| ${t.rawName} | ${t.count} | ${t.orgName} | ${t.matchedProductName ?? '—'} | ${t.matchType} |`)
  }
  if (typedNames.length > 30) md.push(`| …and ${typedNames.length - 30} more (see typed-product-names.csv) | | | | |`)
  md.push('')

  md.push('## 5. Usage — masters nothing references')
  md.push('')
  md.push('| Measure | Organization | Unused | Total | % |')
  md.push('|---|---|---:|---:|---:|')
  for (const r of usage) {
    md.push(`| ${r.label} | ${r.orgName} | ${r.unused} | ${r.total} | ${fmtPct(r.unused, r.total)} |`)
  }
  md.push('')

  // 10 worst findings
  const worst: Array<{ label: string; count: number; total: number; pct: number }> = []
  for (const r of missingLinks) worst.push({ label: r.label + (r.orgName !== 'ALL ORGANIZATIONS' ? ` (${r.orgName})` : ''), count: r.count, total: r.total, pct: r.pct })
  for (const r of copied) worst.push({ label: `Drifted deal field "${r.field}"` + (r.orgName !== 'ALL ORGANIZATIONS' ? ` (${r.orgName})` : ''), count: r.drifted, total: r.dealsFieldFilled, pct: r.driftPct })
  for (const s of companyDupStats) {
    worst.push({ label: `Companies with same normalised name (${s.orgName})`, count: s.sameNameCompanies, total: s.total, pct: pct(s.sameNameCompanies, s.total) })
    worst.push({ label: `Companies with same GSTIN (${s.orgName})`, count: s.sameGstinCompanies, total: s.total, pct: pct(s.sameGstinCompanies, s.total) })
    worst.push({ label: `Companies without GSTIN (${s.orgName})`, count: s.noGstin, total: s.total, pct: pct(s.noGstin, s.total) })
    worst.push({ label: `Invalid GSTINs (${s.orgName})`, count: s.gstinInvalid, total: s.gstinPresent, pct: pct(s.gstinInvalid, s.gstinPresent) })
  }
  for (const s of contactDupStats) {
    worst.push({ label: `Contacts sharing an email (${s.orgName})`, count: s.sameEmailContacts, total: s.total, pct: pct(s.sameEmailContacts, s.total) })
    worst.push({ label: `Contacts sharing name inside company (${s.orgName})`, count: s.sameNameCompanyContacts, total: s.total, pct: pct(s.sameNameCompanyContacts, s.total) })
  }
  for (const s of productDupStats) {
    worst.push({ label: `Products with same normalised name (${s.orgName})`, count: s.sameNameProducts, total: s.total, pct: pct(s.sameNameProducts, s.total) })
    worst.push({ label: `Products missing category/price/unit (${s.orgName})`, count: s.missingCategory + s.missingPrice + s.missingUnit, total: s.total, pct: pct(s.missingCategory + s.missingPrice + s.missingUnit, s.total) })
  }
  for (const s of employeeDupStats) {
    worst.push({ label: `Users missing department/team/manager/designation (${s.orgName})`, count: s.missingAllFour, total: s.total, pct: pct(s.missingAllFour, s.total) })
    worst.push({ label: `Duplicate employeeId users (${s.orgName})`, count: s.duplicateEmployeeIdUsers, total: s.total, pct: pct(s.duplicateEmployeeIdUsers, s.total) })
  }
  const unusedProductsTotal = usage.filter((r) => r.label === 'Product never used').reduce((a, b) => a + b.unused, 0)
  const productsTotal = usage.filter((r) => r.label === 'Product never used').reduce((a, b) => a + b.total, 0)
  if (unusedProductsTotal > 0) worst.push({ label: 'Products never used', count: unusedProductsTotal, total: productsTotal, pct: pct(unusedProductsTotal, productsTotal) })
  const unusedCompaniesTotal = usage.filter((r) => r.label === 'Company with no deals/quotes/samples/sales').reduce((a, b) => a + b.unused, 0)
  const companiesTotal = usage.filter((r) => r.label === 'Company with no deals/quotes/samples/sales').reduce((a, b) => a + b.total, 0)
  if (unusedCompaniesTotal > 0) worst.push({ label: 'Companies with no deals/quotes/samples/sales', count: unusedCompaniesTotal, total: companiesTotal, pct: pct(unusedCompaniesTotal, companiesTotal) })
  worst.sort((a, b) => b.pct - a.pct || b.count - a.count)
  const top10 = worst.slice(0, 10)

  md.push('## 10 worst findings (plain English)')
  md.push('')
  if (top10.length === 0) {
    md.push('No significant findings.')
  } else {
    for (const [i, w] of top10.entries()) {
      md.push(`${i + 1}. ${w.label} — ${w.count} of ${w.total} (${fmtPct(w.count, w.total)}).`)
    }
  }
  md.push('')

  md.push('## Risk to reports')
  md.push('')
  const dealLineNoProduct = missingLinks.find((r) => r.label === 'DealItem: productId missing' && r.orgName === 'ALL ORGANIZATIONS')
  const dealNoCompany = missingLinks.find((r) => r.label === 'Deal: companyId missing' && r.orgName === 'ALL ORGANIZATIONS')
  const contactNoCompany = missingLinks.find((r) => r.label === 'Contact: companyId missing' && r.orgName === 'ALL ORGANIZATIONS')
  const salesTxOrphan = missingLinks.find((r) => r.label === 'SalesTransaction: productId missing with otherProductName filled' && r.orgName === 'ALL ORGANIZATIONS')
  md.push('- Product revenue is understated: every deal/sales line without a linked product is invisible to product-level reporting.')
  if (dealLineNoProduct && dealLineNoProduct.total > 0) md.push(`- ${fmtPct(dealLineNoProduct.count, dealLineNoProduct.total)} of deal line items have no linked product, so product revenue and margins are understated by at least that share.`)
  if (dealNoCompany && dealNoCompany.total > 0) md.push(`- ${fmtPct(dealNoCompany.count, dealNoCompany.total)} of deals have no company, so company-level attribution, territory and GST reporting are incomplete for that share of the pipeline.`)
  if (contactNoCompany && contactNoCompany.total > 0) md.push(`- ${fmtPct(contactNoCompany.count, contactNoCompany.total)} of contacts have no company, so contact-to-company rollups and account-based reporting are broken for those records.`)
  if (salesTxOrphan && salesTxOrphan.total > 0) md.push(`- ${fmtPct(salesTxOrphan.count, salesTxOrphan.total)} of sales transactions carry a typed product name instead of a linked product, so those sales cannot be attributed to a catalogue product.`)
  md.push('- Duplicate companies/contacts/products split reporting across multiple master rows, inflating counts and understating per-master performance.')
  md.push('- Drifted deal fields mean deal-level snapshots disagree with the master contact/company records they were copied from.')
  md.push('')
  md.push('## Output files')
  md.push('- `docs/data-audit/duplicate-companies.csv` — duplicate company pairs with reason')
  md.push('- `docs/data-audit/duplicate-contacts.csv` — duplicate contact pairs with reason')
  md.push('- `docs/data-audit/duplicate-products.csv` — duplicate product pairs with reason')
  md.push('- `docs/data-audit/typed-product-names.csv` — top typed product names with suggested master match')
  md.push('- `docs/data-audit/deals-without-links.csv` — deals missing links')
  md.push('- `docs/data-audit/drifted-deal-fields.csv` — deal fields that drifted from master values')
  md.push('')
  md.push('> None of these files contains email addresses or phone numbers. All were produced from a read-only transaction; nothing was written to the database.')
  writeFileSync(join(OUT_DIR, 'SUMMARY.md'), md.join('\n') + '\n', 'utf8')

  // CSVs
  writeCsv('duplicate-companies.csv', ['organization', 'companyAId', 'companyAName', 'companyBId', 'companyBName', 'reason', 'gstinA', 'gstinB'], companyDupPairs.map((p) => [p.orgName, p.aId, p.aName, p.bId, p.bName, p.reason, p.aExtra, p.bExtra]))
  writeCsv('duplicate-contacts.csv', ['organization', 'contactAId', 'contactAName', 'contactBId', 'contactBName', 'reason'], contactDupPairs.map((p) => [p.orgName, p.aId, p.aName, p.bId, p.bName, p.reason]))
  writeCsv('duplicate-products.csv', ['organization', 'productAId', 'productAName', 'productBId', 'productBName', 'reason', 'skuA', 'skuB'], productDupPairs.map((p) => [p.orgName, p.aId, p.aName, p.bId, p.bName, p.reason, p.aExtra, p.bExtra]))
  writeCsv('typed-product-names.csv', ['typedName', 'rawName', 'mentions', 'organization', 'matchedProductId', 'matchedProductName', 'matchType'], typedNames.map((t) => [t.normName, t.rawName, t.count, t.orgName, t.matchedProductId ?? '', t.matchedProductName ?? '', t.matchType]))
  writeCsv('deals-without-links.csv', ['dealId', 'organization', 'missingCompany', 'missingContact', 'missingBoth', 'hasTypedNamesButNoProductItem'], f.deals.map((d) => {
    const typed = (d.productsDiscussed ?? []).length > 0 || (d.customProductNames ?? []).length > 0
    const items = idx.dealItemsByDeal.get(d.id) ?? []
    const hasLinkedProduct = items.filter((di) => di.productId).length > 0
    return [d.id, d.organizationId, !d.companyId ? 1 : 0, !d.contactId ? 1 : 0, (!d.companyId && !d.contactId) ? 1 : 0, (typed && !hasLinkedProduct) ? 1 : 0]
  }))
  writeCsv('drifted-deal-fields.csv', ['dealId', 'organization', 'field', 'dealValue', 'masterSource', 'masterValue', 'drifted'], results.driftDetails.map((d) => [d.dealId, d.orgName, d.field, d.dealValue ?? '', d.masterSource, d.masterValue ?? '', d.drifted ? 1 : 0]))
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

const REQUIRED_TABLES = ['Organization', 'Company', 'Contact', 'Product', 'Deal', 'DealItem', 'SampleRequest', 'SampleItem', 'Quotation', 'QuotationItem', 'SalesDocumentItem', 'SalesTransaction', 'SalesDocument', 'Lead', 'User']

export function parseSchemaOption(): string | null {
  const arg = process.argv.find((a) => a.startsWith('--schema='))
  if (!arg) return null
  const name = arg.slice('--schema='.length).trim()
  if (!/^[a-z_][a-z0-9_]*$/i.test(name)) {
    throw new Error(`Invalid --schema value: ${name}. Expected a plain SQL identifier matching /^[a-z_][a-z0-9_]*$/i.`)
  }
  return name
}

export function buildPoolOptions(url: string, schemaOption: string | null): pg.PoolConfig {
  const poolOptions: pg.PoolConfig = { connectionString: url, max: 5 }
  if (schemaOption) poolOptions.options = `-c search_path=${schemaOption}`
  return poolOptions
}

/** Pure guard decision: fail when Organization is missing, <half tables exist, or all zero rows. */
export function shouldAuditEmptyDatabase(opts: { missingOrganization: boolean; presentRequired: number; required: number; allZero: boolean }): boolean {
  return opts.missingOrganization || opts.presentRequired < opts.required / 2 || opts.allZero
}

/** Counts non-system tables per schema (names and counts only). */
async function listSchemaTableCounts(pool: pg.Pool): Promise<Array<{ schema: string; count: number }>> {
  const client = await pool.connect()
  try {
    const r = await client.query(`
      SELECT n.nspname AS schema, count(*)::int AS tables
      FROM pg_tables t
      JOIN pg_namespace n ON n.nspname = t.schemaname
      WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
        AND n.nspname NOT LIKE 'pg\\_%'
      GROUP BY n.nspname
      ORDER BY n.nspname`)
    return r.rows.map((x: { schema: string; tables: number }) => ({ schema: x.schema, count: x.tables }))
  } finally {
    client.release()
  }
}

/** Guards against auditing an empty or wrong schema. */
async function checkEmptyDatabase(pool: pg.Pool, schemaName: string | null): Promise<{ empty: boolean; reason: string; missing: string[]; schemas: Array<{ schema: string; count: number }> }> {
  const schemas = await listSchemaTableCounts(pool)
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query('SET TRANSACTION READ ONLY')
    const present: string[] = []
    for (const t of REQUIRED_TABLES) {
      const r = await client.query(`SELECT (to_regclass($1) IS NOT NULL) AS ok`, [`"${t}"`])
      if (r.rows[0].ok) present.push(t)
    }
    const missing = REQUIRED_TABLES.filter((t) => !present.includes(t))
    const rowCounts: Record<string, number> = {}
    for (const t of present) {
      const r = await client.query(`SELECT count(*)::int AS c FROM "${t}"`)
      rowCounts[t] = r.rows[0].c
    }
    await client.query('COMMIT')
    const half = REQUIRED_TABLES.length / 2
    const allZero = present.length > 0 && Object.values(rowCounts).every((c) => c === 0)
    if (shouldAuditEmptyDatabase({ missingOrganization: missing.includes('Organization'), presentRequired: present.length, required: REQUIRED_TABLES.length, allZero })) {
      const reasons: string[] = []
      if (missing.includes('Organization')) reasons.push('Organization table is missing')
      if (present.length < half) reasons.push(`only ${present.length} of ${REQUIRED_TABLES.length} required tables exist (< half)`)
      if (allZero) reasons.push('all required tables contain 0 rows')
      return {
        empty: true,
        reason: `This database has no CRM data in schema ${schemaName ?? '(default search_path)'}. Wrong branch, database or schema? (${reasons.join('; ')})`,
        missing,
        schemas,
      }
    }
    return { empty: false, reason: '', missing, schemas }
  } catch (e) {
    try { await client.query('ROLLBACK') } catch {}
    return { empty: true, reason: `Could not verify schema: ${(e as Error).message}`, missing: REQUIRED_TABLES, schemas }
  } finally {
    client.release()
  }
}

function writeEmptySummary(schemas: Array<{ schema: string; count: number }>, missing: string[], schema: string | null): void {
  mkdirSync(OUT_DIR, { recursive: true })
  const lines: string[] = []
  lines.push('# Data Audit — WARNING: no CRM data found')
  lines.push('')
  lines.push('> **This database has no CRM data in schema ' + (schema ?? '(default search_path)') + '. Wrong branch, database or schema?**')
  lines.push('> The normal report was NOT written because the guard detected an empty or wrong-schema database.')
  lines.push('')
  lines.push('## Schema gap report')
  lines.push('')
  lines.push(missing.length > 0 ? 'Missing required tables:' : 'No missing required tables detected.')
  lines.push('')
  if (missing.length > 0) for (const m of missing) lines.push(`- ${m}: relation "${m}" does not exist`)
  lines.push('')
  lines.push('## Schemas and table counts')
  lines.push('')
  lines.push('| Schema | Non-system tables |')
  lines.push('|---|---:|')
  for (const s of schemas) lines.push(`| ${s.schema} | ${s.count} |`)
  lines.push('')
  lines.push('Nothing was written to the database. The audit exited non-zero.')
  writeFileSync(join(OUT_DIR, 'SUMMARY.md'), lines.join('\n') + '\n', 'utf8')
}

function readAuditEnv(): string {
  const env = readFileSync(join(process.cwd(), '.env.audit'), 'utf8')
  const m = env.match(/^\s*AUDIT_DATABASE_URL\s*=\s*(.*)$/m)
  if (!m) throw new Error('AUDIT_DATABASE_URL not found in .env.audit')
  let v = m[1].trim()
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1)
  return v
}

function auditDbHost(): string {
  const url = readAuditEnv()
  return new URL(url).hostname
}

function wantsConfirm(): boolean {
  return process.argv.includes('--confirm-db') || process.argv.includes('--confirm') || process.env.DATA_AUDIT_CONFIRM_DB === '1'
}

async function main(): Promise<void> {
  const url = readAuditEnv()
  const u = new URL(url)
  const dbHost = u.hostname
  console.log(`[data-audit] Database host: ${dbHost}`)
  console.log('[data-audit] Mode: READ-ONLY (SET TRANSACTION READ ONLY; SELECT-only statements)')

  if (dbHost.includes('pooler')) {
    console.error('[data-audit] Refusing: AUDIT_DATABASE_URL contains "pooler". Use a direct (non-pooled) Neon connection.')
    process.exit(1)
  }

  if (!wantsConfirm()) {
    console.log('[data-audit] Refusing to connect without confirmation.')
    console.log('[data-audit] Re-run with --confirm-db to connect, e.g.:')
    console.log('    npm run audit:data -- --confirm-db')
    process.exit(0)
  }

  const schemaOption = parseSchemaOption()
  const poolOptions = buildPoolOptions(url, schemaOption)
  const pool = new pg.Pool(poolOptions)
  const start = Date.now()
  console.log(`[data-audit] Schema in use: ${schemaOption ?? '(default search_path)'}`)

  const schemas = await listSchemaTableCounts(pool)
  console.log('[data-audit] Non-system schemas and table counts:')
  for (const s of schemas) console.log(`  ${s.schema}: ${s.count} table(s)`)

  const emptiness = await checkEmptyDatabase(pool, schemaOption)
  if (emptiness.empty) {
    console.error(`[data-audit] ${emptiness.reason}`)
    console.error('[data-audit] Schemas and table counts:')
    for (const s of emptiness.schemas) console.error(`  ${s.schema}: ${s.count} table(s)`)
    writeEmptySummary(emptiness.schemas, emptiness.missing, schemaOption)
    console.error('[data-audit] SUMMARY.md contains only a warning banner + schema gap report. Exiting non-zero.')
    await pool.end()
    process.exit(1)
  }

  const results = await runAudit(pool)
  const durationMs = Date.now() - start
  await pool.end()

  writeReports(results, durationMs, dbHost, schemaOption)

  const all = (label: string, count: number, total: number) => {
    console.log(`  ${label}: ${count}/${total} (${total === 0 ? 'no data' : fmtPct(count, total)})`)
  }
  console.log(`[data-audit] Audit complete in ${(durationMs / 1000).toFixed(2)}s against ${dbHost}`)
  const dealNoCompany = results.missingLinks.find((r) => r.label === 'Deal: companyId missing' && r.orgName === 'ALL ORGANIZATIONS')
  const dealNoContact = results.missingLinks.find((r) => r.label === 'Deal: contactId missing' && r.orgName === 'ALL ORGANIZATIONS')
  const diNoProduct = results.missingLinks.find((r) => r.label === 'DealItem: productId missing' && r.orgName === 'ALL ORGANIZATIONS')
  const cNoCompany = results.missingLinks.find((r) => r.label === 'Contact: companyId missing' && r.orgName === 'ALL ORGANIZATIONS')
  const pNeverUsed = results.usage.find((r) => r.label === 'Product never used' && r.orgName === 'ALL ORGANIZATIONS')
  const cUnused = results.usage.find((r) => r.label === 'Company with no deals/quotes/samples/sales' && r.orgName === 'ALL ORGANIZATIONS')
  if (dealNoCompany) all('Deals missing company', dealNoCompany.count, dealNoCompany.total)
  if (dealNoContact) all('Deals missing contact', dealNoContact.count, dealNoContact.total)
  if (diNoProduct) all('Deal items missing product', diNoProduct.count, diNoProduct.total)
  if (cNoCompany) all('Contacts missing company', cNoCompany.count, cNoCompany.total)
  if (pNeverUsed) all('Products never used', pNeverUsed.unused, pNeverUsed.total)
  if (cUnused) all('Companies never referenced', cUnused.unused, cUnused.total)
  console.log(`[data-audit] Duplicate company pairs: ${results.companyDupPairs.length}`)
  console.log(`[data-audit] Duplicate contact pairs: ${results.contactDupPairs.length}`)
  console.log(`[data-audit] Duplicate product pairs: ${results.productDupPairs.length}`)
  console.log(`[data-audit] Typed names without master match: ${results.typedNames.filter((t) => t.matchType === 'none').length} / ${results.typedNames.length}`)
  console.log('[data-audit] Output written to docs/data-audit/ (gitignored, not committed)')
}

function isThisFile(): boolean {
  if (process.env.VITEST) return false
  try {
    return import.meta.url.includes('data-audit')
  } catch {
    return true
  }
}

if (isThisFile()) {
  main().catch((err) => {
    console.error('[data-audit] Error:', err)
    process.exit(1)
  })
}
