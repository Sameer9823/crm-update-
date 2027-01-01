import 'server-only'
import { prisma } from '@/lib/db'
import { requireApiSession } from '@/lib/session'
import type { Company } from '@/types/crm'
import type { Session } from '@/lib/auth'
import type { Prisma } from '@/generated/prisma'
import { ownerScopeWhere } from '@/lib/record-scope-helpers'
import { toInitials } from '@/lib/utils'
import { buildCompanyIdentity } from '@/lib/customer-identity'
import { isUniqueConstraintError } from '@/lib/db-errors'

/** See lib/record-scope.ts — the base "companies.view" permission only
 * gates page access, not which rows come back. This adds that filter. */
function scopeWhere(user: Session['user']): Prisma.CompanyWhereInput {
  return ownerScopeWhere<Prisma.CompanyWhereInput>(user)
}

type CompanyRow = Awaited<ReturnType<typeof fetchCompanies>>[number]

async function fetchCompanies(organizationId: string, scopeFilter: Prisma.CompanyWhereInput) {
  return prisma.company.findMany({
    where: { organizationId, ...scopeFilter },
    include: { owner: { select: { name: true } } },
    orderBy: { createdAt: 'desc' },
  })
}

function mapCompany(row: CompanyRow): Company {
  return {
    id: row.id,
    name: row.name,
    industry: row.industry ?? '—',
    website: row.website ?? '',
    phone: row.phone ?? '',
    phone2: row.phone2 ?? '',
    email: row.email ?? '',
    email2: row.email2 ?? '',
    city: row.city ?? '',
    state: row.state ?? '',
    country: row.country ?? 'India',
    address: row.address ?? '',
    pinCode: row.pinCode ?? '',
    employees: row.employees ?? 0,
    revenue: row.revenue ? Number(row.revenue) : 0,
    gstin: row.gstin ?? '',
    owner: row.owner.name ?? 'Unassigned',
    ownerInitials: toInitials(row.owner.name ?? 'U'),
    status: row.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
    createdAt: row.createdAt.toISOString(),
  }
}

export async function getCompanies(): Promise<Company[]> {
  const session = await requireApiSession()
  const rows = await fetchCompanies(session.user.organizationId, scopeWhere(session.user))
  return rows.map(mapCompany)
}

export type CompanySortKey = 'name' | 'employees' | 'revenue' | 'createdAt'

export interface CompanyQuery {
  search?: string
  status?: 'ACTIVE' | 'INACTIVE'
  sortKey?: CompanySortKey
  sortDir?: 'asc' | 'desc'
  page?: number
  pageSize?: number
}

export interface CompanyPage {
  companies: Company[]
  total: number
  page: number
  pageSize: number
  pageCount: number
}

const COMPANY_SORT_FIELD: Record<CompanySortKey, string> = {
  name: 'name',
  employees: 'employees',
  revenue: 'revenue',
  createdAt: 'createdAt',
}

/**
 * Server-side paginated + searched + sorted company listing — replaces
 * the fetch-everything-then-filter-in-the-browser pattern in
 * companies-table.tsx, which doesn't scale past a few hundred rows.
 * Mirrors the server-paginated list shape exactly.
 */
export async function getCompaniesPage(query: CompanyQuery = {}): Promise<CompanyPage> {
  const session = await requireApiSession()
  const page = Math.max(1, query.page ?? 1)
  const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25))
  const sortKey = query.sortKey ?? 'createdAt'
  const sortDir = query.sortDir ?? 'desc'
  const search = query.search?.trim()

  const where: Prisma.CompanyWhereInput = {
    organizationId: session.user.organizationId,
    ...scopeWhere(session.user),
    ...(query.status ? { status: query.status } : {}),
    ...(search
      ? {
          OR: [
            { name: { contains: search, mode: 'insensitive' as const } },
            { city: { contains: search, mode: 'insensitive' as const } },
            { industry: { contains: search, mode: 'insensitive' as const } },
          ],
        }
      : {}),
  }

  const [total, rows] = await Promise.all([
    prisma.company.count({ where }),
    prisma.company.findMany({
      where,
      include: { owner: { select: { name: true } } },
      orderBy: { [COMPANY_SORT_FIELD[sortKey]]: sortDir },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ])

  return {
    companies: rows.map(mapCompany),
    total,
    page,
    pageSize,
    pageCount: Math.max(1, Math.ceil(total / pageSize)),
  }
}

/** Lightweight list for form <select> pickers (create lead/contact/deal). Scoped to caller's visibility. */
export async function getCompanyOptions(): Promise<{ id: string; name: string; city: string | null; address: string | null; state: string | null; country: string | null; pinCode: string | null; gstin: string | null }[]> {
  const session = await requireApiSession()
  return prisma.company.findMany({
    where: { organizationId: session.user.organizationId, ...scopeWhere(session.user) },
    select: { id: true, name: true, city: true, address: true, state: true, country: true, pinCode: true, gstin: true },
    orderBy: { name: 'asc' },
  })
}

export interface CompanyDetail extends Company {
  ownerId: string
}

/** Full record for the company detail page, org- and scope-restricted. Returns null if not found, not in this org, or outside the caller's visibility scope. */
export async function getCompanyById(id: string): Promise<CompanyDetail | null> {
  const session = await requireApiSession()
  const row = await prisma.company.findFirst({
    where: { id, organizationId: session.user.organizationId, ...scopeWhere(session.user) },
    include: { owner: { select: { name: true } } },
  })
  if (!row) return null
  return { ...mapCompany(row), ownerId: row.ownerId }
}

/**
 * Find an existing Company by normalized name (case/space/alias-insensitive)
 * scoped to organizationId, or create it. Extracted from the inline logic in
 * leads/actions.ts (convertLeadToDeal + CSV import) so contacts/deals can
 * share the same path.
 *
 * Matching:
 *   1. by `normalizedName` (the canonical dedupe key built by buildCompanyIdentity)
 *   2. fall back to case-insensitive `name` for legacy rows that pre-date
 *      normalizedName backfill
 * Returns null when name is empty/whitespace. Requires ownerId for creation
 * because Company.ownerId is NOT NULL — callers pass session.user.id or the
 * record's ownerId.
 *
 * On a unique-constraint race during create (concurrent request created the
 * same company first), returns the existing company instead of throwing,
 * using isUniqueConstraintError to detect the P2002.
 */
export async function findOrCreateCompanyByName(input: {
  name: string
  organizationId: string
  ownerId: string
  website?: string | null
  address?: string | null
  city?: string | null
  state?: string | null
  country?: string | null
  pinCode?: string | null
  phone?: string | null
  phone2?: string | null
  email?: string | null
  email2?: string | null
  /** When true, blank address fields on an existing company may be filled in.
   *  A newly created company always stores the provided address fields. */
  canUpdateCompany?: boolean
}): Promise<{ id: string; name: string } | null> {
  const trimmed = input.name?.trim()
  if (!trimmed) return null
  const identity = buildCompanyIdentity({ name: trimmed })

  const selectFields = {
    id: true,
    name: true,
    website: true,
    address: true,
    city: true,
    state: true,
    country: true,
    pinCode: true,
    phone: true,
    phone2: true,
    email: true,
    email2: true,
    normalizedName: true,
    gstinNormalized: true,
  } as const

  // 1. Canonical match by normalizedName.
  let existing = await prisma.company.findFirst({
    where: { organizationId: input.organizationId, normalizedName: identity.normalizedName },
    select: selectFields,
  })
  // 2. Legacy fallback: case-insensitive name for rows without normalizedName.
  if (!existing) {
    existing = await prisma.company.findFirst({
      where: { organizationId: input.organizationId, name: { equals: trimmed, mode: 'insensitive' as const } },
      select: selectFields,
    })
  }

  if (existing) {
    const updates: {
      website?: string | null
      address?: string | null
      city?: string | null
      state?: string | null
      country?: string | null
      pinCode?: string | null
      phone?: string | null
      phone2?: string | null
      email?: string | null
      email2?: string | null
      normalizedName?: string | null
      gstinNormalized?: string | null
    } = {}
    if (input.website && !existing.website) updates.website = input.website
    // Only fill in blank address fields, and only when the user may update
    // companies. Never overwrite a saved value with an empty one.
    if (input.canUpdateCompany) {
      if (input.address && !existing.address) updates.address = input.address
      if (input.city && !existing.city) updates.city = input.city
      if (input.state && !existing.state) updates.state = input.state
      if (input.country && !existing.country) updates.country = input.country
      if (input.pinCode && !existing.pinCode) updates.pinCode = input.pinCode
    }
    if (input.phone && !existing.phone) updates.phone = input.phone
    if (input.phone2 && !existing.phone2) updates.phone2 = input.phone2
    if (input.email && !existing.email) updates.email = input.email
    if (input.email2 && !existing.email2) updates.email2 = input.email2
    // Backfill normalization fields on legacy rows.
    if (!existing.normalizedName) updates.normalizedName = identity.normalizedName
    if (Object.keys(updates).length > 0) {
      await prisma.company.update({ where: { id: existing.id }, data: updates })
    }
    return { id: existing.id, name: existing.name }
  }

  const created = await prisma.company
    .create({
      data: {
        name: trimmed,
        normalizedName: identity.normalizedName,
        organizationId: input.organizationId,
        ownerId: input.ownerId,
        website: input.website || undefined,
        address: input.address || undefined,
        city: input.city || undefined,
        state: input.state || undefined,
        country: input.country || undefined,
        pinCode: input.pinCode || undefined,
        phone: input.phone || undefined,
        phone2: input.phone2 || undefined,
        email: input.email || undefined,
        email2: input.email2 || undefined,
      },
      select: { id: true, name: true },
    })
    .catch(async (error) => {
      if ((error as { code?: string })?.code === 'P2002' || isUniqueConstraintError(error, 'Company')) {
        // Unique-constraint race: another request created the same company
        // first. Return it instead of failing.
        const existing = await prisma.company.findFirst({
          where: { organizationId: input.organizationId, normalizedName: identity.normalizedName },
          select: { id: true, name: true },
        })
        if (existing) return existing as { id: string; name: string }
      }
      throw error
    })
  return created
}

// Alias matching the spec's suggested name — both are exported.
export const findOrCreateCompany = findOrCreateCompanyByName