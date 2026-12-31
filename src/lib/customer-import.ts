import { Readable } from 'stream'
import ExcelJS from 'exceljs'
import { buildContactEmailKey } from './contact-dedupe'
import { buildCompanyIdentity, getGstinState, isValidGstin, normalizeGstin, normalizeName, statesMatch } from './customer-identity'

export type CustomerImportRowStatus = 'new' | 'duplicate' | 'invalid'

/**
 * One parsed data row from a customer import file.
 *
 * Text is kept exactly as typed (no number coercion) for GST no., phone,
 * pin code and every other text field, so leading zeros survive. The derived
 * `*Normalized` / `emailKey` values are what duplicate checks use.
 */
export interface CustomerImportRow {
  /** 1-based spreadsheet row number (header = row 1). */
  row: number
  companyName: string
  contactPerson: string
  address: string
  city: string
  state: string
  country: string
  gstin: string
  phone: string
  email: string
  pinCode: string
  companyNormalizedName: string | null
  gstinNormalized: string | null
  contactNormalizedName: string | null
  emailKey: string | null
  status: CustomerImportRowStatus
  reason?: string
}

type CanonicalField =
  | 'companyName'
  | 'contactPerson'
  | 'address'
  | 'city'
  | 'state'
  | 'country'
  | 'gstin'
  | 'phone'
  | 'email'
  | 'pinCode'

// Header aliases are matched on a normalized key (trim + lowercase). This lets
// "GST No", "gstno" and "GST Number" all resolve to the same column.
const HEADER_ALIASES: Record<string, CanonicalField> = {
  companyname: 'companyName',
  company: 'companyName',
  name: 'companyName',
  contactperson: 'contactPerson',
  contact: 'contactPerson',
  contactname: 'contactPerson',
  address: 'address',
  city: 'city',
  state: 'state',
  country: 'country',
  gstno: 'gstin',
  gstin: 'gstin',
  gst: 'gstin',
  gstnumber: 'gstin',
  phone: 'phone',
  phonenumber: 'phone',
  telephone: 'phone',
  email: 'email',
  emailaddress: 'email',
  pincode: 'pinCode',
  postalcode: 'pinCode',
  pin: 'pinCode',
}

const FIELD_ORDER: CanonicalField[] = [
  'companyName',
  'contactPerson',
  'address',
  'city',
  'state',
  'country',
  'gstin',
  'phone',
  'email',
  'pinCode',
]

function normalizeKey(value: unknown): string {
  return String(value ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, '')
}

type XlsxLoadBuffer = Parameters<ExcelJS.Workbook['xlsx']['load']>[0]

/** Read a worksheet into a string[][], preserving text (no numeric coercion). */
async function readTable(file: { name: string; arrayBuffer(): Promise<ArrayBuffer> }): Promise<string[][]> {
  const buffer = Buffer.from(await file.arrayBuffer()) as Buffer
  const workbook = new ExcelJS.Workbook()
  const isCsv = file.name.toLowerCase().endsWith('.csv')

  let worksheet: ExcelJS.Worksheet
  if (isCsv) {
    // `map: datum => datum` keeps CSV fields as raw strings so leading zeros
    // (e.g. phone "0123456789", pin "00123") are preserved.
    worksheet = await workbook.csv.read(Readable.from(buffer), { map: (datum) => datum })
  } else {
    await workbook.xlsx.load(buffer as unknown as XlsxLoadBuffer)
    worksheet = workbook.worksheets[0]
    if (!worksheet) return []
  }

  const rows: string[][] = []
  worksheet.eachRow({ includeEmpty: false }, (row) => {
    const cells: string[] = []
    row.eachCell({ includeEmpty: true }, (cell) => {
      // Use the displayed text so cell formatting is respected; for CSV the
      // mapped value is already the raw string. No numeric coercion anywhere,
      // so leading zeros in phone / pin code / GST survive.
      const value = cell.text !== undefined && cell.text !== '' ? cell.text : String(cell.value ?? '')
      cells.push(value)
    })
    rows.push(cells)
  })
  return rows
}

function emptyRow(rowNumber: number): CustomerImportRow {
  return {
    row: rowNumber,
    companyName: '',
    contactPerson: '',
    address: '',
    city: '',
    state: '',
    country: '',
    gstin: '',
    phone: '',
    email: '',
    pinCode: '',
    companyNormalizedName: null,
    gstinNormalized: null,
    contactNormalizedName: null,
    emailKey: null,
    status: 'new',
  }
}

/**
 * Parse a CSV/XLSX customer file. Applies row-local validation (missing name,
 * invalid GSTIN format, GSTIN/state mismatch) but NOT duplicate checks — those
 * need the existing companies/contacts and are applied in `buildPreview`.
 */
export async function parseCustomerFile(file: { name: string; arrayBuffer(): Promise<ArrayBuffer> }): Promise<CustomerImportRow[]> {
  const rows = await readTable(file)
  if (rows.length === 0) return []

  // Map headers to canonical fields (first match wins for duplicates).
  const headerIndexes = new Map<CanonicalField, number>()
  rows[0].forEach((header, index) => {
    const field = HEADER_ALIASES[normalizeKey(header)]
    if (field && !headerIndexes.has(field)) headerIndexes.set(field, index)
  })

  const result: CustomerImportRow[] = []
  for (let r = 1; r < rows.length; r++) {
    const cells = rows[r]
    // Skip fully empty rows.
    if (cells.every((c) => String(c ?? '').trim() === '')) continue

    const get = (field: CanonicalField): string => {
      const index = headerIndexes.get(field)
      if (index === undefined) return ''
      return String(cells[index] ?? '')
    }

    const rowNumber = r + 1 // header is row 1
    const base = emptyRow(rowNumber)
    base.companyName = get('companyName').trim()
    base.contactPerson = get('contactPerson').trim()
    base.address = get('address').trim()
    base.city = get('city').trim()
    base.state = get('state').trim()
    base.country = get('country').trim()
    base.gstin = get('gstin').trim()
    base.phone = get('phone').trim()
    base.email = get('email').trim()
    base.pinCode = get('pinCode').trim()

    const identity = buildCompanyIdentity({ name: base.companyName, gstin: base.gstin })
    base.companyNormalizedName = identity.normalizedName
    base.gstinNormalized = identity.gstinNormalized
    base.contactNormalizedName = base.contactPerson ? normalizeName(base.contactPerson) || null : null
    base.emailKey = buildContactEmailKey(base.email)

    // Row-local validation (mirrors the company form's GSTIN checks).
    if (!base.companyName) {
      base.status = 'invalid'
      base.reason = 'Company name is required'
    } else if (base.gstin && !isValidGstin(base.gstin)) {
      base.status = 'invalid'
      base.reason = `Invalid GST number "${base.gstin}"`
    } else if (base.gstin && base.state && !statesMatch(getGstinState(base.gstin), base.state)) {
      base.status = 'invalid'
      base.reason = `State "${base.state}" does not match GSTIN state "${getGstinState(base.gstin)}"`
    } else {
      base.status = 'new'
    }

    result.push(base)
  }
  return result
}

export interface ExistingCompany {
  id: string
  normalizedName: string | null
  gstinNormalized: string | null
}

export interface ExistingContact {
  companyId: string
  normalizedName: string | null
  emailKey: string | null
  isPrimary: boolean
}

interface CompanyRef {
  /** Stable key (DB id for existing, synthetic for in-file new). */
  key: string
  /** Real DB id once created, otherwise null. */
  id: string | null
  normalizedName: string | null
  gstinNormalized: string | null
  isExisting: boolean
}

interface ContactBucket {
  names: Set<string>
  emails: Set<string>
}

/**
 * Stateful matcher that resolves each row against existing companies/contacts
 * and against rows handled earlier in the same file. Shared by the dry preview
 * and the confirm/create path so both agree on what is new vs duplicate.
 *
 * A row is:
 *   - invalid        : already flagged during parsing (row-local)
 *   - duplicate      : the company is already accounted for AND the contact
 *                      already exists for it (nothing new would be created),
 *                      or the company exists and no contact was given
 *   - new            : the company will be created, or the contact is new for
 *                      the company (creates company and/or contact)
 */
export class CustomerImportMatcher {
  private companiesByGstin = new Map<string, CompanyRef>()
  private companiesByName = new Map<string, CompanyRef>()
  private contactsByCompany = new Map<string, ContactBucket>()
  private orgEmails = new Set<string>()
  private primaryCompanyKeys = new Set<string>()
  private companyIdByRefKey = new Map<string, CompanyRef>()
  private seq = 0

  constructor(existingCompanies: ExistingCompany[], existingContacts: ExistingContact[]) {
    for (const c of existingCompanies) {
      const ref: CompanyRef = {
        key: c.id,
        id: c.id,
        normalizedName: c.normalizedName,
        gstinNormalized: c.gstinNormalized,
        isExisting: true,
      }
      this.companyIdByRefKey.set(c.id, ref)
      if (c.gstinNormalized) this.companiesByGstin.set(c.gstinNormalized, ref)
      if (c.normalizedName) this.companiesByName.set(c.normalizedName, ref)
    }
    for (const c of existingContacts) {
      const ref = this.companyIdByRefKey.get(c.companyId)
      const key = ref ? ref.key : c.companyId
      let bucket = this.contactsByCompany.get(key)
      if (!bucket) {
        bucket = { names: new Set(), emails: new Set() }
        this.contactsByCompany.set(key, bucket)
      }
      if (c.normalizedName) bucket.names.add(c.normalizedName)
      if (c.emailKey) {
        bucket.emails.add(c.emailKey)
        this.orgEmails.add(c.emailKey)
      }
      if (c.isPrimary && ref) this.primaryCompanyKeys.add(ref.key)
    }
  }

  resolve(row: CustomerImportRow): {
    status: CustomerImportRowStatus
    reason?: string
    company: CompanyRef
    createCompany: boolean
    createContact: boolean
  } {
    if (row.status === 'invalid') {
      return { status: 'invalid', reason: row.reason, company: null as unknown as CompanyRef, createCompany: false, createContact: false }
    }

    // Resolve the company: GSTIN first, then normalized name (mirrors the form).
    let company = (row.gstinNormalized && this.companiesByGstin.get(row.gstinNormalized))
      ?? (row.companyNormalizedName && this.companiesByName.get(row.companyNormalizedName))
      ?? null
    let createCompany = false
    if (!company) {
      company = {
        key: `new:${this.seq++}`,
        id: null,
        normalizedName: row.companyNormalizedName,
        gstinNormalized: row.gstinNormalized,
        isExisting: false,
      }
      if (row.gstinNormalized) this.companiesByGstin.set(row.gstinNormalized, company)
      if (row.companyNormalizedName) this.companiesByName.set(row.companyNormalizedName, company)
      this.companyIdByRefKey.set(company.key, company)
      createCompany = true
    }

    const contactGiven = !!row.contactPerson
    if (!contactGiven) {
      // Without a contact the only new thing could be the company itself.
      return {
        status: createCompany ? 'new' : 'duplicate',
        reason: createCompany ? undefined : 'Company already exists',
        company,
        createCompany,
        createContact: false,
      }
    }

    // Contact duplicate check within the company, plus the org-wide email key
    // (the Contact unique index is [organizationId, emailKey]).
    let bucket = this.contactsByCompany.get(company.key)
    if (!bucket) {
      bucket = { names: new Set(), emails: new Set() }
      this.contactsByCompany.set(company.key, bucket)
    }
    const nameDup = !!row.contactNormalizedName && bucket.names.has(row.contactNormalizedName)
    const emailDup = !!row.emailKey && (bucket.emails.has(row.emailKey) || this.orgEmails.has(row.emailKey))
    if (nameDup || emailDup) {
      return {
        status: 'duplicate',
        reason: nameDup
          ? `Contact "${row.contactPerson}" already exists at ${row.companyName}`
          : `A contact with email "${row.email}" already exists`,
        company,
        createCompany: false,
        createContact: false,
      }
    }

    // New contact (and possibly a new company).
    return { status: 'new', company, createCompany, createContact: true }
  }

  /** Record that a contact was created for a company (used by the create path). */
  markContactCreated(company: CompanyRef, row: CustomerImportRow, isPrimary: boolean): void {
    let bucket = this.contactsByCompany.get(company.key)
    if (!bucket) {
      bucket = { names: new Set(), emails: new Set() }
      this.contactsByCompany.set(company.key, bucket)
    }
    if (row.contactNormalizedName) bucket.names.add(row.contactNormalizedName)
    if (row.emailKey) {
      bucket.emails.add(row.emailKey)
      this.orgEmails.add(row.emailKey)
    }
    if (isPrimary) this.primaryCompanyKeys.add(company.key)
  }

  /** Mark a company as created (real id assigned) by the create path. */
  markCompanyCreated(company: CompanyRef, id: string): void {
    company.id = id
    company.isExisting = true
  }

  shouldBePrimary(company: CompanyRef): boolean {
    return !this.primaryCompanyKeys.has(company.key)
  }
}

export function buildPreview(
  rows: CustomerImportRow[],
  existingCompanies: ExistingCompany[],
  existingContacts: ExistingContact[],
): CustomerImportRow[] {
  const matcher = new CustomerImportMatcher(existingCompanies, existingContacts)
  return rows.map((row) => {
    const resolution = matcher.resolve(row)
    if (resolution.status === 'invalid') return row
    if (resolution.status === 'duplicate') {
      return { ...row, status: 'duplicate' as const, reason: resolution.reason }
    }
    // new: ensure in-file contacts are tracked so later rows see them
    if (resolution.createContact) {
      matcher.markContactCreated(resolution.company, row, matcher.shouldBePrimary(resolution.company))
    }
    return { ...row, status: 'new' as const }
  })
}

export function buildTemplateCsv(): string {
  const headers = ['Company Name', 'Contact Person', 'Address', 'City', 'State', 'Country', 'GST No', 'Phone', 'Email', 'Pin Code']
  // Blank template: header row only (no data rows). Pin Code is included so the
  // import can preserve it as text when supplied; omit the column to skip it.
  return headers.join(',') + '\n'
}