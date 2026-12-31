'use server'

import { validateCsrf } from '@/lib/csrf'

import { z } from 'zod'
import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/db'
import { requireApiSession } from '@/lib/session'
import { PERMISSIONS } from '@/lib/permissions-data'
import { logAudit } from '@/lib/audit-log'
import { canManageAssignments } from '@/lib/record-scope'
import { findOrCreateCompanyByName } from '@/services/company.service'
import { buildContactIdentity, duplicateContactNameMessage } from '@/lib/customer-identity'
import { buildContactEmailKey, duplicateContactEmailMessage } from '@/lib/contact-dedupe'

const contactSchema = z.object({
  name: z.string().trim().min(2, 'Name is required'),
  company: z.string().trim().optional(),
  companyId: z.string().trim().optional(),
  designation: z.string().trim().optional(),
  email: z.string().trim().email('Enter a valid email').optional().or(z.literal('')),
  email2: z.string().trim().email('Enter a valid email').optional().or(z.literal('')),
  phone: z.string().trim().optional(),
  phone2: z.string().trim().optional(),
  mobile: z.string().trim().optional(),
  mobile2: z.string().trim().optional(),
  address: z.string().trim().optional(),
  segment: z.string().trim().optional(),
  isPrimary: z
    .union([z.boolean(), z.literal('on'), z.literal('true'), z.literal('false')])
    .optional()
    .transform((value) => (value === undefined ? undefined : value === true || value === 'on' || value === 'true')),
  ownerId: z.string().trim().optional(),
})

function isPrismaUniqueError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'P2002'
}

async function findDuplicateContact(
  organizationId: string,
  emailKey: string | null,
  excludeId?: string,
  extra?: { normalizedName?: string | null; companyId?: string | null },
): Promise<{ id: string; name: string; emailKey: string | null; companyName: string | null } | null> {
  const conditions: { emailKey?: string; companyId?: string; normalizedName?: string }[] = []
  if (emailKey) conditions.push({ emailKey })
  if (extra?.normalizedName && extra.companyId) conditions.push({ companyId: extra.companyId, normalizedName: extra.normalizedName })
  if (conditions.length === 0) return null

  const duplicate = await prisma.contact.findFirst({
    where: {
      organizationId,
      ...(excludeId ? { NOT: { id: excludeId } } : {}),
      OR: conditions,
    },
    select: { id: true, name: true, emailKey: true, company: { select: { name: true } } },
  })
  if (!duplicate) return null
  return {
    id: duplicate.id,
    name: duplicate.name,
    emailKey: duplicate.emailKey,
    companyName: duplicate.company?.name ?? null,
  }
}

async function resolveContactCompany(
  data: { company?: string; companyId?: string },
  organizationId: string,
  fallbackOwnerId: string,
  existingCompanyId?: string | null,
): Promise<string | null> {
  const rawCompanyId = data.companyId?.trim()
  if (rawCompanyId) {
    const company = await prisma.company.findFirst({
      where: { id: rawCompanyId, organizationId },
      select: { id: true },
    })
    return company?.id ?? null
  }

  const rawCompany = data.company?.trim()
  if (rawCompany) {
    const company = await findOrCreateCompanyByName({
      name: rawCompany,
      organizationId,
      ownerId: fallbackOwnerId,
    })
    return company?.id ?? null
  }

  return existingCompanyId ?? null
}

async function claimPrimaryContact(contactId: string, organizationId: string, companyId: string | null) {
  if (!companyId) return
  await prisma.$transaction(async (tx) => {
    await tx.contact.updateMany({
      where: { organizationId, companyId, id: { not: contactId }, isPrimary: true },
      data: { isPrimary: false },
    })
    await tx.contact.update({
      where: { id: contactId },
      data: { isPrimary: true },
    })
  })
}

async function releasePrimaryContact(contactId: string, organizationId: string, companyId: string | null) {
  if (!companyId) return
  await prisma.contact.updateMany({
    where: { id: contactId, organizationId, companyId, isPrimary: true },
    data: { isPrimary: false },
  })
}

export interface ContactFormState {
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

export async function createContactAction(_prev: ContactFormState, formData: FormData): Promise<ContactFormState> {
  await validateCsrf()
  const session = await assertPermission(PERMISSIONS['contacts.create'].name)
  const parsed = contactSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {}
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] = issue.message
    return { fieldErrors }
  }
  const data = parsed.data
  if (!canManageAssignments(session.user)) data.ownerId = session.user.id

  const ownerId = data.ownerId || session.user.id
  const companyId = await resolveContactCompany(data, session.user.organizationId, ownerId, null)
  if (data.isPrimary && !companyId) {
    return { fieldErrors: { company: 'Select a company to make this contact primary.' } }
  }

  const email = data.email || null
  const email2 = data.email2 || null
  const phone = data.phone || null
  const phone2 = data.phone2 || null
  const mobile = data.mobile || null
  const mobile2 = data.mobile2 || null
  const address = data.address || null

  const emailKey = buildContactEmailKey(email)
  const identity = buildContactIdentity({ name: data.name })
  const existing = await findDuplicateContact(session.user.organizationId, emailKey, undefined, {
    normalizedName: identity.normalizedName,
    companyId,
  })
  if (existing) {
    return {
      error: existing.emailKey === emailKey
        ? duplicateContactEmailMessage(existing.name)
        : duplicateContactNameMessage(existing.name, existing.companyName ?? 'this company'),
    }
  }

  try {
    const contact = await prisma.$transaction(async (tx) => {
      const created = await tx.contact.create({
        data: {
          name: data.name,
          designation: data.designation || null,
          email,
          email2,
          phone,
          phone2,
          mobile,
          mobile2,
          address,
          segment: data.segment || null,
          companyId,
          organizationId: session.user.organizationId,
          ownerId,
          lastActivityAt: new Date(),
          emailKey,
          normalizedName: identity.normalizedName,
          isPrimary: false,
        },
      })
      if (data.isPrimary || (companyId && !(await tx.contact.findFirst({
        where: { organizationId: session.user.organizationId, companyId, isPrimary: true },
        select: { id: true },
      })))) {
        await tx.contact.updateMany({
          where: { organizationId: session.user.organizationId, companyId, id: { not: created.id }, isPrimary: true },
          data: { isPrimary: false },
        })
        await tx.contact.update({
          where: { id: created.id },
          data: { isPrimary: true },
        })
      }
      return created
    })

    await prisma.activity.create({
      data: {
        type: 'CONTACT_CREATED',
        description: `${session.user.name} added contact "${contact.name}"`,
        organizationId: session.user.organizationId,
        actorId: session.user.id,
        contactId: contact.id,
        companyId,
      },
    })

    await logAudit({
      organizationId: session.user.organizationId,
      actorId: session.user.id,
      action: 'CREATE',
      resource: 'Contact',
      resourceId: contact.id,
      metadata: { name: contact.name, companyId },
    })

    revalidatePath('/contacts')
    return { success: true, createdId: contact.id }
  } catch (error) {
    if (isPrismaUniqueError(error)) {
      const duplicate = await findDuplicateContact(session.user.organizationId, emailKey, undefined, {
        normalizedName: identity.normalizedName,
        companyId,
      })
      return {
        error: duplicate
          ? (duplicate.emailKey === emailKey
              ? duplicateContactEmailMessage(duplicate.name)
              : duplicateContactNameMessage(duplicate.name, duplicate.companyName ?? 'this company'))
          : duplicateContactEmailMessage('Unknown'),
      }
    }
    throw error
  }
}

export async function updateContactAction(
  id: string,
  _prev: ContactFormState,
  formData: FormData
): Promise<ContactFormState> {
  await validateCsrf()
  const session = await assertPermission(PERMISSIONS['contacts.update'].name)
  const parsed = contactSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {}
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] = issue.message
    return { fieldErrors }
  }
  const data = parsed.data
  if (!canManageAssignments(session.user)) data.ownerId = session.user.id

  const existing = await prisma.contact.findFirst({ where: { id, organizationId: session.user.organizationId } })
  if (!existing) return { error: 'Contact not found.' }

  const ownerId = data.ownerId || existing.ownerId
  const rawCompany = formData.get('company')
  const rawCompanyId = formData.get('companyId')
  let companyId = existing.companyId
  if (rawCompanyId !== null) {
    companyId = rawCompanyId
      ? await resolveContactCompany({ companyId: String(rawCompanyId) }, session.user.organizationId, ownerId, null)
      : null
  } else if (rawCompany !== null) {
    companyId = await resolveContactCompany(
      { company: rawCompany ? String(rawCompany) : undefined },
      session.user.organizationId,
      ownerId,
      rawCompany === '' ? null : existing.companyId,
    )
  }

  if (data.isPrimary && !companyId) {
    return { fieldErrors: { company: 'Select a company to make this contact primary.' } }
  }

  const email = data.email || null
  const email2 = data.email2 || null
  const phone = data.phone || null
  const phone2 = data.phone2 || null
  const mobile = data.mobile || null
  const mobile2 = data.mobile2 || null
  const address = data.address || null

  const emailKey = buildContactEmailKey(email)
  const identity = buildContactIdentity({ name: data.name })
  const duplicate = await findDuplicateContact(session.user.organizationId, emailKey, id, {
    normalizedName: identity.normalizedName,
    companyId,
  })
  if (duplicate) {
    return {
      error: duplicate.emailKey === emailKey
        ? duplicateContactEmailMessage(duplicate.name)
        : duplicateContactNameMessage(duplicate.name, duplicate.companyName ?? 'this company'),
    }
  }

  const shouldClaimPrimary = data.isPrimary === true
  const shouldReleasePrimary = data.isPrimary === false || (companyId !== existing.companyId && existing.isPrimary)
  const primaryValue = shouldClaimPrimary ? true : shouldReleasePrimary ? false : existing.isPrimary

  try {
    await prisma.$transaction(async (tx) => {
      if (shouldClaimPrimary && companyId) {
        await tx.contact.updateMany({
          where: { organizationId: session.user.organizationId, companyId, id: { not: id }, isPrimary: true },
          data: { isPrimary: false },
        })
      }
      await tx.contact.update({
        where: { id },
        data: {
          name: data.name,
          designation: data.designation || null,
          email,
          email2,
          phone,
          phone2,
          mobile,
          mobile2,
          address,
          segment: data.segment || null,
          companyId,
          ownerId,
          lastActivityAt: new Date(),
          emailKey,
          normalizedName: identity.normalizedName,
          isPrimary: primaryValue,
        },
      })
    })

    await logAudit({
      organizationId: session.user.organizationId,
      actorId: session.user.id,
      action: 'UPDATE',
      resource: 'Contact',
      resourceId: id,
      metadata: { name: data.name, changes: Object.keys(data) },
    })

    revalidatePath('/contacts')
    revalidatePath(`/contacts/${id}`)
    return { success: true }
  } catch (error) {
    if (isPrismaUniqueError(error)) {
      const duplicate = await findDuplicateContact(session.user.organizationId, emailKey, id, {
        normalizedName: identity.normalizedName,
        companyId,
      })
      return {
        error: duplicate
          ? (duplicate.emailKey === emailKey
              ? duplicateContactEmailMessage(duplicate.name)
              : duplicateContactNameMessage(duplicate.name, duplicate.companyName ?? 'this company'))
          : duplicateContactEmailMessage('Unknown'),
      }
    }
    throw error
  }
}

export async function deleteContactAction(id: string): Promise<{ success?: boolean; error?: string }> {
  await validateCsrf()
  const session = await assertPermission(PERMISSIONS['contacts.delete'].name)
  const existing = await prisma.contact.findFirst({ where: { id, organizationId: session.user.organizationId } })
  if (!existing) return { error: 'Contact not found.' }
  await prisma.contact.delete({ where: { id } })

  await logAudit({
    organizationId: session.user.organizationId,
    actorId: session.user.id,
    action: 'DELETE',
    resource: 'Contact',
    resourceId: id,
    metadata: { name: existing.name },
  })

  revalidatePath('/contacts')
  return { success: true }
}

interface ScannedContactData {
  name: string
  company: string
  designation: string
  phone: string
  phone2: string
  mobile: string
  mobile2: string
  email: string
  email2: string
  website: string
  address: string
}

export async function scanAndCreateContactAction(scanned: ScannedContactData): Promise<{ success?: boolean; error?: string; createdId?: string }> {
  const session = await requireApiSession()
  if (!(session.user.permissions as string[]).includes(PERMISSIONS['contacts.create'].name)) {
    throw new Error('You do not have permission to do this.')
  }

  const name = scanned.name !== '-' ? scanned.name : ''
  if (name.length < 2) {
    return { error: 'Unable to detect a valid name from the business card.' }
  }

  const companyName = scanned.company !== '-' ? scanned.company : undefined
  const company = companyName
    ? await findOrCreateCompanyByName({
        name: companyName,
        organizationId: session.user.organizationId,
        ownerId: session.user.id,
      })
    : null
  const companyId = company?.id ?? null

  const email = scanned.email !== '-' ? scanned.email : null
  const email2 = scanned.email2 !== '-' ? scanned.email2 : null
  const phone = scanned.phone !== '-' ? scanned.phone : null
  const phone2 = scanned.phone2 !== '-' ? scanned.phone2 : null
  const mobile = scanned.mobile !== '-' ? scanned.mobile : null
  const mobile2 = scanned.mobile2 !== '-' ? scanned.mobile2 : null
  const address = scanned.address !== '-' ? scanned.address : null

  const emailKey = buildContactEmailKey(email)
  const identity = buildContactIdentity({ name })
  const existing = await findDuplicateContact(session.user.organizationId, emailKey, undefined, {
    normalizedName: identity.normalizedName,
    companyId,
  })
  if (existing) {
    return {
      error: existing.emailKey === emailKey
        ? duplicateContactEmailMessage(existing.name)
        : duplicateContactNameMessage(existing.name, existing.companyName ?? 'this company'),
    }
  }

  try {
    const contact = await prisma.$transaction(async (tx) => {
      const created = await tx.contact.create({
        data: {
          name,
          designation: scanned.designation !== '-' ? scanned.designation : null,
          email,
          email2,
          phone,
          phone2,
          mobile,
          mobile2,
          address,
          companyId,
          organizationId: session.user.organizationId,
          ownerId: session.user.id,
          lastActivityAt: new Date(),
          emailKey,
          normalizedName: identity.normalizedName,
          isPrimary: false,
        },
      })
      if (companyId && !(await tx.contact.findFirst({
        where: { organizationId: session.user.organizationId, companyId, isPrimary: true },
        select: { id: true },
      }))) {
        await tx.contact.update({
          where: { id: created.id },
          data: { isPrimary: true },
        })
      }
      return created
    })

    await prisma.activity.create({
      data: {
        type: 'CONTACT_CREATED',
        description: `${session.user.name} added contact "${contact.name}" via business card scan`,
        organizationId: session.user.organizationId,
        actorId: session.user.id,
        contactId: contact.id,
        companyId,
      },
    })

    await logAudit({
      organizationId: session.user.organizationId,
      actorId: session.user.id,
      action: 'CREATE',
      resource: 'Contact',
      resourceId: contact.id,
      metadata: { name: contact.name, companyId, source: 'business_card_scan' },
    })

    revalidatePath('/contacts')
    return { success: true, createdId: contact.id }
  } catch (error) {
    if (isPrismaUniqueError(error)) {
      const duplicate = await findDuplicateContact(session.user.organizationId, emailKey, undefined, {
        normalizedName: identity.normalizedName,
        companyId,
      })
      return {
        error: duplicate
          ? (duplicate.emailKey === emailKey
              ? duplicateContactEmailMessage(duplicate.name)
              : duplicateContactNameMessage(duplicate.name, duplicate.companyName ?? 'this company'))
          : duplicateContactEmailMessage('Unknown'),
      }
    }
    throw error
  }
}

export async function bulkDeleteContactsAction(ids: string[]): Promise<{ success?: boolean; error?: string; deleted?: number }> {
  const session = await requireApiSession()
  if (!(session.user.permissions as string[]).includes(PERMISSIONS['contacts.delete'].name)) {
    throw new Error('You do not have permission to do this.')
  }

  if (!ids || ids.length === 0) {
    return { error: 'No contacts selected.' }
  }

  const result = await prisma.contact.deleteMany({
    where: {
      id: { in: ids },
      organizationId: session.user.organizationId,
    },
  })

  await logAudit({
    organizationId: session.user.organizationId,
    actorId: session.user.id,
    action: 'DELETE',
    resource: 'Contact',
    metadata: { count: result.count, ids },
  })

  revalidatePath('/contacts')
  return { success: true, deleted: result.count }
}
