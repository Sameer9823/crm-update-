'use server'

import { validateCsrf } from '@/lib/csrf'

import { z } from 'zod'
import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/db'
import { requireApiSession } from '@/lib/session'
import { PERMISSIONS } from '@/lib/permissions-data'
import { logAudit } from '@/lib/audit-log'
import { canManageAssignments } from '@/lib/record-scope'
import {
  buildCompanyIdentity,
  duplicateCompanyGstinMessage,
  duplicateCompanyNameMessage,
  getGstinState,
  isValidGstin,
  normalizeGstin,
} from '@/lib/customer-identity'

const companySchema = z.object({
  name: z.string().trim().min(2, 'Company name is required'),
  industry: z.string().trim().optional(),
  website: z.string().trim().optional(),
  phone: z.string().trim().optional(),
  phone2: z.string().trim().optional(),
  email: z.string().trim().email('Enter a valid email').optional().or(z.literal('')),
  email2: z.string().trim().email('Enter a valid email').optional().or(z.literal('')),
  gstin: z.string().trim().optional(),
  city: z.string().trim().min(1, 'City is required'),
  state: z.string().trim().optional(),
  country: z.string().trim().min(1, 'Country is required'),
  address: z.string().trim().min(1, 'Address is required'),
  pinCode: z.string().trim().optional(),
  employees: z.coerce.number().int().min(0).optional(),
  revenue: z.coerce.number().min(0).optional(),
  ownerId: z.string().trim().optional(),
})

export interface CompanyFormState {
  error?: string
  fieldErrors?: Record<string, string>
  success?: boolean
  createdId?: string
}

async function assertPermission(permission: string) {
  const session = await requireApiSession()
  if (!(session.user.permissions as string[]).includes(permission)) throw new Error('You do not have permission to do this.')
  return session
}

function isPrismaUniqueError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'P2002'
}

async function findDuplicateCompany(
  organizationId: string,
  identity: { normalizedName: string | null; gstinNormalized: string | null },
  excludeId?: string,
) {
  const conditions: { normalizedName?: string; gstinNormalized?: string }[] = []
  if (identity.normalizedName) conditions.push({ normalizedName: identity.normalizedName })
  if (identity.gstinNormalized) conditions.push({ gstinNormalized: identity.gstinNormalized })
  if (conditions.length === 0) return null

  return prisma.company.findFirst({
    where: {
      organizationId,
      ...(excludeId ? { NOT: { id: excludeId } } : {}),
      OR: conditions,
    },
    select: { id: true, name: true, gstin: true },
  })
}

async function validateCompanyIdentity(
  organizationId: string,
  data: { name: string; gstin?: string; state?: string },
  excludeId?: string,
): Promise<
  | { fieldErrors: Record<string, string> }
  | { duplicate: { id: string; name: string; gstin: string | null } | null; identity: ReturnType<typeof buildCompanyIdentity> }
> {
  const gstin = data.gstin?.trim() ? data.gstin.trim() : null
  if (gstin && !isValidGstin(gstin)) {
    return { fieldErrors: { gstin: 'Enter a valid 15-character GSTIN.' } }
  }
  // GSTIN state code (first 2 digits) must match the company's state.
  if (gstin && data.state?.trim()) {
    const gstinState = getGstinState(gstin)
    if (gstinState && gstinState.toLowerCase().trim() !== data.state.trim().toLowerCase()) {
      return {
        fieldErrors: {
          state: `State "${data.state.trim()}" does not match GSTIN state "${gstinState}".`,
        },
      }
    }
  }
  const identity = buildCompanyIdentity({ name: data.name, gstin })
  const duplicate = await findDuplicateCompany(organizationId, identity, excludeId)
  return { duplicate, identity }
}

export async function createCompanyAction(_prev: CompanyFormState, formData: FormData): Promise<CompanyFormState> {
  await validateCsrf()
  const session = await assertPermission(PERMISSIONS['companies.create'].name)
  const parsed = companySchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {}
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] = issue.message
    return { fieldErrors }
  }
  const data = parsed.data
  if (!canManageAssignments(session.user)) data.ownerId = session.user.id

  const validation = await validateCompanyIdentity(session.user.organizationId, data)
  if ('fieldErrors' in validation) return validation
  const { duplicate, identity } = validation
  const gstin = data.gstin?.trim() ? data.gstin.trim() : null
  if (duplicate) {
    return {
      error: data.gstin && duplicate.gstin && normalizeGstin(duplicate.gstin) === identity.gstinNormalized
        ? duplicateCompanyGstinMessage(duplicate.gstin)
        : duplicateCompanyNameMessage(duplicate.name),
    }
  }

  let company: Awaited<ReturnType<typeof prisma.company.create>>
  try {
    company = await prisma.company.create({
      data: {
        name: data.name,
        industry: data.industry || null,
        website: data.website || null,
        phone: data.phone || null,
        phone2: data.phone2 || null,
        email: data.email || null,
        email2: data.email2 || null,
        gstin,
        normalizedName: identity.normalizedName,
        gstinNormalized: identity.gstinNormalized,
        city: data.city || null,
        state: data.state || null,
        country: data.country || null,
        address: data.address || null,
        pinCode: data.pinCode || null,
        employees: data.employees ?? null,
        revenue: data.revenue ?? null,
        organizationId: session.user.organizationId,
        ownerId: data.ownerId || session.user.id,
      },
    })
  } catch (error) {
    if (isPrismaUniqueError(error)) {
      const duplicate = await findDuplicateCompany(session.user.organizationId, identity)
      return {
        error: duplicate
          ? (gstin && duplicate.gstin && normalizeGstin(duplicate.gstin) === identity.gstinNormalized
              ? duplicateCompanyGstinMessage(duplicate.gstin)
              : duplicateCompanyNameMessage(duplicate.name))
          : 'Company already exists.',
      }
    }
    throw error
  }
  await prisma.activity.create({
    data: {
      type: 'COMPANY_CREATED',
      description: `${session.user.name} added company "${company.name}"`,
      organizationId: session.user.organizationId,
      actorId: session.user.id,
      companyId: company.id,
    },
  })

  await logAudit({
    organizationId: session.user.organizationId,
    actorId: session.user.id,
    action: 'CREATE',
    resource: 'Company',
    resourceId: company.id,
    metadata: { name: company.name, industry: company.industry },
  })

  revalidatePath('/companies')
  return { success: true, createdId: company.id }
}

export async function updateCompanyAction(
  id: string,
  _prev: CompanyFormState,
  formData: FormData
): Promise<CompanyFormState> {
  await validateCsrf()
  const session = await assertPermission(PERMISSIONS['companies.update'].name)
  const parsed = companySchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {}
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] = issue.message
    return { fieldErrors }
  }

  const existing = await prisma.company.findFirst({ where: { id, organizationId: session.user.organizationId } })
  if (!existing) return { error: 'Company not found.' }

  const data = parsed.data
  if (!canManageAssignments(session.user)) data.ownerId = session.user.id

  const validation = await validateCompanyIdentity(session.user.organizationId, data, id)
  if ('fieldErrors' in validation) return validation
  const { duplicate, identity } = validation
  const gstin = data.gstin?.trim() ? data.gstin.trim() : null
  if (duplicate) {
    return {
      error: gstin && duplicate.gstin && normalizeGstin(duplicate.gstin) === identity.gstinNormalized
        ? duplicateCompanyGstinMessage(duplicate.gstin)
        : duplicateCompanyNameMessage(duplicate.name),
    }
  }

  try {
    await prisma.company.update({
      where: { id },
      data: {
        name: data.name,
        industry: data.industry || null,
        website: data.website || null,
        phone: data.phone || null,
        phone2: data.phone2 || null,
        email: data.email || null,
        email2: data.email2 || null,
        gstin,
        normalizedName: identity.normalizedName,
        gstinNormalized: identity.gstinNormalized,
        city: data.city || null,
        state: data.state || null,
        country: data.country || null,
        address: data.address || null,
        pinCode: data.pinCode || null,
        employees: data.employees ?? null,
        revenue: data.revenue ?? null,
        ownerId: data.ownerId || existing.ownerId,
      },
    })
  } catch (error) {
    if (isPrismaUniqueError(error)) {
      const duplicate = await findDuplicateCompany(session.user.organizationId, identity, id)
      return {
        error: duplicate
          ? (gstin && duplicate.gstin && normalizeGstin(duplicate.gstin) === identity.gstinNormalized
              ? duplicateCompanyGstinMessage(duplicate.gstin)
              : duplicateCompanyNameMessage(duplicate.name))
          : 'Company already exists.',
      }
    }
    throw error
  }

  await logAudit({
    organizationId: session.user.organizationId,
    actorId: session.user.id,
    action: 'UPDATE',
    resource: 'Company',
    resourceId: id,
    metadata: { name: data.name, changes: Object.keys(data) },
  })

  revalidatePath('/companies')
  revalidatePath(`/companies/${id}`)
  return { success: true }
}

export async function deleteCompanyAction(id: string): Promise<{ success?: boolean; error?: string }> {
  await validateCsrf()
  const session = await assertPermission(PERMISSIONS['companies.delete'].name)
  const existing = await prisma.company.findFirst({ where: { id, organizationId: session.user.organizationId } })
  if (!existing) return { error: 'Company not found.' }
  await prisma.company.delete({ where: { id } })

  await logAudit({
    organizationId: session.user.organizationId,
    actorId: session.user.id,
    action: 'DELETE',
    resource: 'Company',
    resourceId: id,
    metadata: { name: existing.name },
  })

  revalidatePath('/companies')
  return { success: true }
}
