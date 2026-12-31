import { buildContactEmailKey } from '../lib/contact-dedupe'
import { logAudit } from '../lib/audit-log'
import {
  CustomerImportMatcher,
  type CustomerImportRow,
  type ExistingCompany,
  type ExistingContact,
} from '../lib/customer-import'
import { buildCompanyIdentity, getGstinState, isValidGstin, normalizeGstin, normalizeName, statesMatch } from '../lib/customer-identity'

type PrismaClientLike = import('../generated/prisma').PrismaClient

/** Re-derive identities and re-run row-local validation from the raw fields so
 *  the confirm path never trusts stale/precomputed values. */
function prepareRow(row: CustomerImportRow): CustomerImportRow {
  const identity = buildCompanyIdentity({ name: row.companyName, gstin: row.gstin })
  const next: CustomerImportRow = {
    ...row,
    companyNormalizedName: identity.normalizedName,
    gstinNormalized: identity.gstinNormalized,
    contactNormalizedName: row.contactPerson ? normalizeName(row.contactPerson) || null : null,
    emailKey: buildContactEmailKey(row.email),
  }
  if (!row.companyName) {
    next.status = 'invalid'
    next.reason = 'Company name is required'
  } else if (row.gstin && !isValidGstin(row.gstin)) {
    next.status = 'invalid'
    next.reason = `Invalid GST number "${row.gstin}"`
  } else if (row.gstin && row.state && !statesMatch(getGstinState(row.gstin), row.state)) {
    next.status = 'invalid'
    next.reason = `State "${row.state}" does not match GSTIN state "${getGstinState(row.gstin)}"`
  } else {
    next.status = 'new'
  }
  return next
}

export interface ImportResult {
  companiesCreated: number
  contactsCreated: number
  skipped: number
  errors: string[]
}

function isUniqueViolation(err: unknown): boolean {
  return (err as { code?: string } | null)?.code === 'P2002'
}

/**
 * Fetch the org's companies/contacts in the shape the matcher expects. Used by
 * both the dry preview and the confirm path so duplicate rules are identical.
 */
export async function fetchExistingForImport(
  prisma: PrismaClientLike,
  organizationId: string,
): Promise<{ companies: ExistingCompany[]; contacts: ExistingContact[] }> {
  const [companies, contacts] = await Promise.all([
    prisma.company.findMany({
      where: { organizationId },
      select: { id: true, normalizedName: true, gstinNormalized: true },
    }),
    prisma.contact.findMany({
      where: { organizationId },
      select: { id: true, companyId: true, normalizedName: true, emailKey: true, isPrimary: true },
    }),
  ])
  return {
    companies: companies.map((c) => ({ id: c.id, normalizedName: c.normalizedName, gstinNormalized: c.gstinNormalized })),
    contacts: contacts.map((c) => ({
      companyId: c.companyId ?? '',
      normalizedName: c.normalizedName,
      emailKey: c.emailKey,
      isPrimary: c.isPrimary,
    })),
  }
}

/**
 * Create-or-skip import. Never updates or deletes existing records. For each
 * row (in order): skip invalid/duplicate (re-checked against live data), create
 * the company when it is new, and create the contact person as the company's
 * primary contact when the company has no primary yet. Any unique violation
 * (race) is skipped. Returns counts and per-row errors.
 */
export async function importCustomersCore(
  prisma: PrismaClientLike,
  rows: CustomerImportRow[],
  ctx: { organizationId: string; ownerId: string; actorName?: string },
): Promise<ImportResult> {
  const { organizationId, ownerId } = ctx
  const { companies, contacts } = await fetchExistingForImport(prisma, organizationId)
  const matcher = new CustomerImportMatcher(companies, contacts)

  const result: ImportResult = { companiesCreated: 0, contactsCreated: 0, skipped: 0, errors: [] }

  for (const row of rows) {
    const prepared = prepareRow(row)
    const resolution = matcher.resolve(prepared)
    if (resolution.status === 'invalid') {
      result.skipped++
      result.errors.push(`Row ${row.row}: ${prepared.reason ?? resolution.reason ?? 'invalid row'}`)
      continue
    }
    if (resolution.status === 'duplicate') {
      result.skipped++
      result.errors.push(`Row ${row.row}: ${resolution.reason ?? 'duplicate'}`)
      continue
    }

    let createdCompanyId: string | null = null
    let createdContactId: string | null = null
    let contactIsPrimary = false
    let companyCreated = false
    let contactCreated = false

    try {
      await prisma.$transaction(async (tx) => {
        let companyId = resolution.company.id
        if (resolution.createCompany) {
          const identity = buildCompanyIdentity({ name: prepared.companyName, gstin: prepared.gstin })
          if (!identity.normalizedName) throw new Error('Company name is required')
          const created = await tx.company.create({
            data: {
              name: prepared.companyName,
              normalizedName: identity.normalizedName,
              gstin: prepared.gstin || null,
              gstinNormalized: identity.gstinNormalized,
              address: prepared.address || null,
              city: prepared.city || null,
              state: prepared.state || null,
              country: prepared.country || null,
              pinCode: prepared.pinCode || null,
              organizationId,
              ownerId,
            },
            select: { id: true },
          })
          companyId = created.id
          createdCompanyId = created.id
          companyCreated = true

          await tx.activity.create({
            data: {
              type: 'COMPANY_CREATED',
              description: `${ctx.actorName ?? 'Import'} added company "${prepared.companyName}"`,
              organizationId,
              actorId: ownerId,
              companyId: created.id,
            },
          })
          await logAudit(
            {
              organizationId,
              actorId: ownerId,
              action: 'CREATE',
              resource: 'Company',
              resourceId: created.id,
              metadata: { name: prepared.companyName, source: 'customer-import' },
            },
            tx,
          )
        }

        if (resolution.createContact && prepared.contactPerson) {
          const isPrimary = matcher.shouldBePrimary(resolution.company)
          const created = await tx.contact.create({
            data: {
              name: prepared.contactPerson,
              normalizedName: prepared.contactNormalizedName,
              email: prepared.email || null,
              emailKey: buildContactEmailKey(prepared.email),
              phone: prepared.phone || null,
              companyId,
              organizationId,
              ownerId,
              isPrimary,
              status: 'ACTIVE',
            },
            select: { id: true },
          })
          createdContactId = created.id
          contactIsPrimary = isPrimary
          contactCreated = true

          await tx.activity.create({
            data: {
              type: 'CONTACT_CREATED',
              description: `${ctx.actorName ?? 'Import'} added contact "${prepared.contactPerson}"`,
              organizationId,
              actorId: ownerId,
              contactId: created.id,
              companyId,
            },
          })
          await logAudit(
            {
              organizationId,
              actorId: ownerId,
              action: 'CREATE',
              resource: 'Contact',
              resourceId: created.id,
              metadata: { name: prepared.contactPerson, companyId, source: 'customer-import' },
            },
            tx,
          )
        }
      })

      // Apply matcher state only after a successful commit.
      if (companyCreated && createdCompanyId) {
        matcher.markCompanyCreated(resolution.company, createdCompanyId)
        result.companiesCreated++
      }
      if (contactCreated && createdContactId) {
        matcher.markContactCreated(resolution.company, prepared, contactIsPrimary)
        result.contactsCreated++
      }
    } catch (err) {
      if (isUniqueViolation(err)) {
        result.skipped++
        result.errors.push(`Row ${row.row}: duplicate (unique constraint)`)
      } else {
        result.skipped++
        result.errors.push(`Row ${row.row}: ${err instanceof Error ? err.message : 'Unknown error'}`)
      }
    }
  }

  return result
}