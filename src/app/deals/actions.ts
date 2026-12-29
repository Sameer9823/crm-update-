'use server'

import 'server-only'

import { z } from 'zod'
import { headers } from 'next/headers'
import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/db'
import type { Prisma } from '@/generated/prisma'
import { requireApiSession } from '@/lib/session'
import { PERMISSIONS } from '@/lib/permissions-data'
import { logAudit } from '@/lib/audit-log'
import { canManageAssignments } from '@/lib/record-scope'
import { findOrCreateCompanyByName } from '@/services/company.service'
import { getDealSubStatusHistory } from '@/services/deal.service'
import type { DealSubStatusHistoryEntry } from '@/lib/deal-sub-status'
import { findOrCreateContactByName } from '@/services/contact.service'
import { recomputeDealNextFollowUp } from '@/app/follow-ups/actions'
import { toMoney, computeLineTotal, sumMoney, toQuantity } from '@/lib/sales-money'
import { productOptionLabel } from '@/types/sales'
import {
  changeDealStage,
  validateInitialStage,
  type ChangeDealStageActor,
} from '@/services/deal-stage.service'
import { ownerScopeWhere } from '@/lib/record-scope-helpers'
import { DEAL_SUB_STATUSES, requiresRemark, type DealSubStatus } from '@/lib/deal-sub-status'
import {
  dealCaptureSchema,
  buildDealCaptureData,
  buildDealCaptureUpdateData,
  parseCaptureFormData,
} from '@/lib/deal-capture'
import {
  importLeadsFromFile,
  type LeadImportRow,
  type LeadImportRowError,
  type LeadImportWarning,
} from '@/lib/lead-import'
import { sendEmail } from '@/lib/email'
import {
  getStageProbability, getStageLabel,
} from '@/lib/deal-pipeline'

const STAGES = ['NEW', 'INTRODUCTION', 'PROJECT_OPPORTUNITY', 'REQUESTED', 'IN_PROCESS', 'APPROVED', 'WON', 'LOST', 'REJECTED'] as const

const lineItemSchema = z.object({
  productId: z.string().min(1, 'Product is required'),
  quantity: z.coerce.number().gt(0, 'Quantity must be greater than 0'),
  unitPrice: z.coerce.number().min(0, 'Unit price must be 0 or more'),
  unitCost: z.coerce.number().min(0, 'Unit cost must be 0 or more'),
})

type LineItem = z.infer<typeof lineItemSchema>

const lineItemsSchema = z.preprocess((val) => {
  if (val === undefined || val === null) return []
  if (typeof val === 'string') {
    const trimmed = val.trim()
    if (trimmed === '') return []
    try {
      return JSON.parse(trimmed)
    } catch {
      return undefined
    }
  }
  return val
}, z.array(lineItemSchema))

/**
 * A deal carries the whole enquiry — capture fields AND pipeline fields. The
 * capture half (everything the old lead form collected) comes from
 * `dealCaptureSchema` so the form, the update action and the sheet import all
 * validate identical input; the pipeline half is declared here.
 */
const dealSchema = dealCaptureSchema
  .safeExtend({
    contactName: z.string().trim().optional(),
    contactEmail: z.string().trim().email('Enter a valid email').optional().or(z.literal('')),
    contactEmail2: z.string().trim().email('Enter a valid email').optional().or(z.literal('')),
    contactMobile: z.string().trim().optional(),
    contactMobile2: z.string().trim().optional(),
    // Optional here because line items, when present, decide the value — the
    // old form made it required, which blocked creating a deal before pricing.
    value: z.coerce.number().min(0).optional(),
    probability: z.coerce.number().int().min(0).max(100).optional(),
    stage: z.enum(STAGES).optional(),
    expectedClose: z.string().trim().optional(),
    priority: z.enum(['LOW', 'MEDIUM', 'HIGH']).optional(),
    ownerId: z.string().trim().optional(),
    paymentStatus: z.enum(['PENDING', 'PARTIALLY_PAID', 'PAID']).optional(),
    lostReason: z.string().trim().optional(),
    lineItems: lineItemsSchema,
  })
  .refine(
    (data) => {
      const email = data.contactEmail || ''
      const mobile = data.contactMobile || ''
      if (!email.trim() && !mobile.trim()) return true
      return Boolean((data.contactName || '').trim())
    },
    { message: 'Contact name is required when contact email or mobile is provided', path: ['contactName'] }
  )

export interface DealFormState {
  error?: string
  fieldErrors?: Record<string, string>
  success?: boolean
  createdId?: string
}

export interface DealProductOption {
  id: string
  label: string
  unit: string
  defaultUnitPrice: number | null
  unitPrice: number | null
  unitCost: number | null
}

async function validateCsrf(): Promise<void> {
  const headersList = await headers()
  const origin = headersList.get('origin')
  const host = headersList.get('host')

  if (!origin) return

  if (process.env.NODE_ENV === 'development') {
    if (origin.includes('localhost') || origin.includes('127.0.0.1')) return
  }

  if (host) {
    try {
      const originHost = new URL(origin).host
      if (originHost === host) return
    } catch {
      // Invalid URL — fall through to throw
    }
  }

  throw new Error('CSRF validation failed: Invalid origin')
}

async function assertPermission(permission: string) {
  const session = await requireApiSession()
  if (!(session.user.permissions as string[]).includes(permission)) throw new Error('You do not have permission to do this.')
  return session
}

function computeDealValue(lineItems: LineItem[], fallback?: number): number {
  if (lineItems.length > 0) {
    return sumMoney(lineItems.map((li) => computeLineTotal(li.quantity, li.unitPrice))).toNumber()
  }
  return fallback ?? 0
}

async function createDealItems(dealId: string, organizationId: string, lineItems: LineItem[]): Promise<void> {
  if (lineItems.length === 0) return
  await prisma.dealItem.createMany({
    data: lineItems.map((li) => ({
      dealId,
      productId: li.productId,
      quantity: toQuantity(li.quantity),
      unitPrice: toMoney(li.unitPrice),
      unitCost: toMoney(li.unitCost),
      organizationId,
    })),
  })
}

async function replaceDealItems(dealId: string, organizationId: string, lineItems: LineItem[]): Promise<void> {
  await prisma.dealItem.deleteMany({ where: { dealId, organizationId } })
  await createDealItems(dealId, organizationId, lineItems)
}

export async function getCompanyForDealForm(companyId: string): Promise<{
  city: string
  address: string
  country: string
  state: string
  pinCode: string
  contacts: { id: string; name: string; email: string; phone: string; designation: string; department: string }[]
} | null> {
  try {
    const session = await requireApiSession()
    const company = await prisma.company.findFirst({
      where: { id: companyId, organizationId: session.user.organizationId },
      select: { id: true, city: true, address: true, country: true, state: true, pinCode: true },
    })
    if (!company) return null
    const contact = await prisma.contact.findFirst({
      where: { companyId, organizationId: session.user.organizationId },
      orderBy: { createdAt: 'asc' },
      select: { id: true, name: true, email: true, phone: true, designation: true, department: true },
    })
    return {
      city: company.city ?? '',
      address: company.address ?? '',
      country: company.country ?? '',
      state: company.state ?? '',
      pinCode: company.pinCode ?? '',
      contacts: contact ? [{
        id: contact.id,
        name: contact.name,
        email: contact.email ?? '',
        phone: contact.phone ?? '',
        designation: contact.designation ?? '',
        department: contact.department ?? '',
      }] : [],
    }
  } catch {
    return null
  }
}

export async function createDealAction(_prev: DealFormState, formData: FormData): Promise<DealFormState> {
  await validateCsrf()
  const session = await assertPermission(PERMISSIONS['deals.create'].name)
  
  // First, parse the form data to get the first core entry ID for error mapping
  const parsedFormData = parseCaptureFormData(formData)
  console.log('[createDealAction] parsedFormData:', JSON.stringify(parsedFormData, null, 2))
  const firstCoreEntryId = Object.keys(parsedFormData).find(key => key.startsWith('coreEntries.'))?.split('.')[1]
  console.log('[createDealAction] firstCoreEntryId:', firstCoreEntryId)
  
  const parsed = dealSchema.safeParse(parsedFormData)
  if (!parsed.success) {
    console.log('[createDealAction] validation errors:', parsed.error.issues)
    const fieldErrors: Record<string, string> = {}
    for (const issue of parsed.error.issues) {
      const flatPath = String(issue.path[0])
      // Map flat schema paths to form's nested paths
      let formPath = flatPath
      if (firstCoreEntryId && ['name', 'productsDiscussed', 'segment', 'qtyYr', 'uom', 'pricePerQty', 'projectType', 'application', 'comments', 'amount'].includes(flatPath)) {
        formPath = `coreEntries.${firstCoreEntryId}.${flatPath}`
      }
      fieldErrors[formPath] = issue.message
    }
    return { fieldErrors }
  }
  const data = parsed.data
  console.log('[createDealAction] parsed data:', JSON.stringify(data, null, 2))
  if (!canManageAssignments(session.user)) data.ownerId = session.user.id

  const company = data.company?.trim()
    ? await findOrCreateCompanyByName({
        name: data.company.trim(),
        organizationId: session.user.organizationId,
        ownerId: data.ownerId || session.user.id,
        address: data.address || null,
        city: data.city || null,
        state: data.state || null,
        country: data.country || null,
        pinCode: data.pinCode || null,
        canUpdateCompany: canManageAssignments(session.user),
      })
    : null
  const companyId = company?.id ?? null
   const contact = data.contactName?.trim()
     ? await findOrCreateContactByName({
         email: data.email || data.contactEmail || null,
         email2: data.email2 || null,
         mobile: data.contactMobile || null,
         mobile2: data.contactMobile2 || null,
         phone: data.phone || null,
         phone2: data.phone2 || null,
         address: null,
         name: data.contactName.trim(),
         organizationId: session.user.organizationId,
         ownerId: data.ownerId || session.user.id,
         companyId,
         designation: data.designation || null,
       })
     : null
   const contactId = contact?.id ?? null

    const lineItems: LineItem[] = data.lineItems ?? []
    const dealValue = computeDealValue(lineItems, data.value)
    const stage = data.stage ?? 'NEW'

    const actor: ChangeDealStageActor = {
      id: session.user.id,
      name: session.user.name,
      organizationId: session.user.organizationId,
      roles: session.user.roles ?? [],
    }
    const initialValidation = validateInitialStage(stage, actor.roles)
    if (!initialValidation.ok) return { error: initialValidation.error }

    const deal = await prisma.deal.create({
      data: {
        name: data.name,
        value: dealValue,
        probability: data.probability ?? getStageProbability(stage),
        stage,
        expectedClose: data.expectedClose ? new Date(data.expectedClose) : null,
        priority: data.priority ?? 'MEDIUM',
        segment: data.segment || null,
        companyId,
        contactId,
        organizationId: session.user.organizationId,
        ownerId: data.ownerId || session.user.id,
        paymentStatus: data.paymentStatus ?? 'PENDING',
        lostReason: stage === 'LOST' ? (data.lostReason || null) : null,
        rejectedReason: stage === 'REJECTED' ? (data.lostReason || null) : null,
        closedAt: (stage === 'LOST' || stage === 'WON' || stage === 'REJECTED') ? new Date() : null,
        lostAt: stage === 'LOST' ? new Date() : null,
        rejectedAt: stage === 'REJECTED' ? new Date() : null,
        lastActivityAt: new Date(),
        location: [data.city, data.country].filter(Boolean).join(', ') || null,
       // Capture half — same fields the lead form used to own.
       ...buildDealCaptureData(data),
       // The contact form fields double as the deal's own contact columns so
       // search and reports see them without joining through Contact.
       contactPerson: data.contactName || data.contactPerson || null,
       designation: data.designation ?? null,
       email: data.email || data.contactEmail || null,
       email2: data.email2 || null,
       phone: data.phone || data.contactMobile || null,
       phone2: data.phone2 || null,
      // nextFollowUp will be set via FollowUp table; keep column in sync
      nextFollowUp: data.nextFollowUp ? new Date(data.nextFollowUp) : null,
    },
  })

  // If nextFollowUp is provided, create a FollowUp row (single source of truth)
  if (data.nextFollowUp) {
    await prisma.followUp.create({
      data: {
        title: `Follow up on ${deal.name}`,
        description: '',
        dueDate: new Date(data.nextFollowUp),
        priority: data.priority ?? 'MEDIUM',
        status: 'PENDING',
        organizationId: session.user.organizationId,
        ownerId: data.ownerId || session.user.id,
        companyId,
        contactId,
        dealId: deal.id,
      },
    })
  }
  // Sync the Deal.nextFollowUp column from the FollowUp table
  await recomputeDealNextFollowUp(deal.id, session.user.organizationId)

  await createDealItems(deal.id, session.user.organizationId, lineItems)

  if (stage !== 'NEW') {
    await prisma.dealStageHistory.create({
      data: {
        dealId: deal.id,
        stage,
        previousStage: null,
        probability: data.probability ?? getStageProbability(stage),
        movedById: session.user.id,
        movedByName: session.user.name ?? 'Unknown',
        organizationId: session.user.organizationId,
      },
    })
  }

  await prisma.activity.create({
    data: {
      type: 'DEAL_CREATED',
      description: `${session.user.name} created deal "${deal.name}"`,
      organizationId: session.user.organizationId,
      actorId: session.user.id,
      dealId: deal.id,
      companyId,
    },
  })

  await logAudit({
    organizationId: session.user.organizationId,
    actorId: session.user.id,
    action: 'CREATE',
    resource: 'Deal',
    resourceId: deal.id,
    metadata: { name: deal.name, value: deal.value, stage: deal.stage, lineItems: lineItems.length },
  })

  revalidatePath('/deals')
  revalidatePath('/dashboard')
  return { success: true, createdId: deal.id }
}

export async function updateDealAction(id: string, _prev: DealFormState, formData: FormData): Promise<DealFormState> {
  await validateCsrf()
  const session = await assertPermission(PERMISSIONS['deals.update'].name)
  
  // Parse form data first to get first core entry ID for error mapping
  const parsedFormData = parseCaptureFormData(formData)
  const firstCoreEntryId = Object.keys(parsedFormData).find(key => key.startsWith('coreEntries.'))?.split('.')[1]
  
  const parsed = dealSchema.safeParse(parsedFormData)
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {}
    for (const issue of parsed.error.issues) {
      const flatPath = String(issue.path[0])
      let formPath = flatPath
      if (firstCoreEntryId && ['name', 'productsDiscussed', 'segment', 'qtyYr', 'uom', 'pricePerQty', 'projectType', 'application', 'comments', 'amount'].includes(flatPath)) {
        formPath = `coreEntries.${firstCoreEntryId}.${flatPath}`
      }
      fieldErrors[formPath] = issue.message
    }
    return { fieldErrors }
  }
  const data = parsed.data
  if (!canManageAssignments(session.user)) data.ownerId = session.user.id

  const existing = await prisma.deal.findFirst({
    where: {
      id,
      organizationId: session.user.organizationId,
      ...ownerScopeWhere<{ ownerId: string }>(session.user),
    },
  })
  if (!existing) return { error: 'Deal not found.' }

  const company = data.company?.trim()
    ? await findOrCreateCompanyByName({
        name: data.company.trim(),
        organizationId: session.user.organizationId,
        ownerId: data.ownerId || existing.ownerId,
        address: data.address || null,
        city: data.city || null,
        state: data.state || null,
        country: data.country || null,
        pinCode: data.pinCode || null,
        canUpdateCompany: canManageAssignments(session.user),
      })
    : null
  const rawCompany = formData.get('company')
  const companyId = rawCompany !== null ? (company?.id ?? null) : existing.companyId
   const contact = data.contactName?.trim()
     ? await findOrCreateContactByName({
         email: data.email || data.contactEmail || null,
         email2: data.email2 || null,
         mobile: data.contactMobile || null,
         mobile2: data.contactMobile2 || null,
         phone: data.phone || null,
         phone2: data.phone2 || null,
         address: null,
         name: data.contactName.trim(),
         organizationId: session.user.organizationId,
         ownerId: data.ownerId || existing.ownerId,
         companyId,
         designation: data.designation || null,
       })
     : null
  const rawContact = formData.get('contactName')
  const contactId = rawContact !== null ? (contact?.id ?? null) : existing.contactId
  const notes = formData.get('notes')

  const lineItems: LineItem[] = data.lineItems ?? []
  const dealValue = computeDealValue(lineItems, data.value)

  if (formData.get('lineItems') !== null) {
    await replaceDealItems(id, session.user.organizationId, lineItems)
  }

  // nextFollowUp column is derived from the FollowUp table; the explicit
  // value from buildDealCaptureUpdateData is overridden here and re-synced
  // via recomputeDealNextFollowUp after the FollowUp rows are adjusted.
  await prisma.deal.update({
    where: { id },
    data: {
      name: data.name,
      value: dealValue,
      expectedClose: data.expectedClose ? new Date(data.expectedClose) : null,
      priority: data.priority ?? existing.priority,
      segment: data.segment || null,
      companyId,
      contactId,
      ownerId: data.ownerId || existing.ownerId,
      notes: typeof notes === 'string' && notes.trim() ? notes.trim() : existing.notes,
      lastActivityAt: new Date(),
       // Capture half — same fields the lead form used to own.
       ...buildDealCaptureUpdateData(data),
       contactPerson: data.contactName || data.contactPerson || null,
       designation: data.designation ?? null,
       email: data.email || data.contactEmail || null,
       email2: data.email2 || null,
       phone: data.phone || data.contactMobile || null,
       phone2: data.phone2 || null,
      // Let recomputeDealNextFollowUp derive this from the FollowUp table
      nextFollowUp: null,
    },
  })

  // Route stage changes through the pipeline engine (validation, history,
  // activity, audit log). The engine also handles probability, closedAt,
  // lostAt/rejectedAt, lostReason/rejectedReason and inProcessSubStatus.
  if (data.stage && data.stage !== existing.stage) {
    const actor: ChangeDealStageActor = {
      id: session.user.id,
      name: session.user.name,
      organizationId: session.user.organizationId,
      roles: session.user.roles ?? [],
    }
    const reason = data.stage === 'LOST' ? data.lostReason : data.stage === 'REJECTED' ? data.lostReason : null
    await changeDealStage({
      dealId: id,
      toStage: data.stage as import('@/types/crm').DealStage,
      reason,
      actor,
    })
  }

  // Handle nextFollowUp: create, update or cancel FollowUp rows (single source of truth)
  if (data.nextFollowUp) {
    const existingFollowUp = await prisma.followUp.findFirst({
      where: { dealId: id, organizationId: session.user.organizationId, status: 'PENDING' },
      orderBy: { dueDate: 'asc' },
    })
    if (existingFollowUp) {
      await prisma.followUp.update({
        where: { id: existingFollowUp.id },
        data: {
          dueDate: new Date(data.nextFollowUp),
          priority: data.priority ?? existingFollowUp.priority,
          title: `Follow up on ${data.name}`,
        },
      })
    } else {
      await prisma.followUp.create({
        data: {
          title: `Follow up on ${data.name}`,
          description: '',
          dueDate: new Date(data.nextFollowUp),
          priority: data.priority ?? 'MEDIUM',
          status: 'PENDING',
          organizationId: session.user.organizationId,
          ownerId: data.ownerId || existing.ownerId,
          companyId,
          contactId,
          dealId: id,
        },
      })
    }
  } else {
    // Field cleared: cancel any pending follow-ups for this deal
    await prisma.followUp.updateMany({
      where: { dealId: id, organizationId: session.user.organizationId, status: 'PENDING' },
      data: { status: 'CANCELLED' },
    })
  }

  // Sync the Deal.nextFollowUp column from the (now updated) FollowUp table
  await recomputeDealNextFollowUp(id, session.user.organizationId)

  await logAudit({
    organizationId: session.user.organizationId,
    actorId: session.user.id,
    action: 'UPDATE',
    resource: 'Deal',
    resourceId: id,
    metadata: { name: data.name, changes: Object.keys(data), lineItems: lineItems.length },
  })

  revalidatePath('/deals')
  revalidatePath(`/deals/${id}`)
  revalidatePath('/dashboard')
  return { success: true }
}

export interface UpdateDealStageResult {
  success: boolean
  error?: string
  suggestIntroMail?: boolean
}

export async function updateDealStageAction(dealId: string, stage: (typeof STAGES)[number], lostReason?: string, rejectedReason?: string): Promise<UpdateDealStageResult> {
  await validateCsrf()
  const session = await assertPermission(PERMISSIONS['deals.update'].name)

  const actor: ChangeDealStageActor = {
    id: session.user.id,
    name: session.user.name,
    organizationId: session.user.organizationId,
    roles: session.user.roles ?? [],
  }

  const deal = await prisma.deal.findFirst({
    where: {
      id: dealId,
      organizationId: session.user.organizationId,
      ...ownerScopeWhere<Prisma.DealWhereInput>(session.user),
    },
  })

  if (!deal || deal.stage === stage) return { success: true }

  const reason = stage === 'LOST' ? lostReason : stage === 'REJECTED' ? rejectedReason : null

  const result = await changeDealStage({
    dealId,
    toStage: stage,
    reason,
    actor,
  })

  if (!result.success) {
    return { success: false, error: result.error ?? 'Could not change stage.' }
  }

  let suggestIntroMail = false
  if (stage === 'INTRODUCTION') {
    const existingIntroEmail = await prisma.dealEmail.findFirst({
      where: { dealId, type: 'INTRODUCTION', Deal: { organizationId: session.user.organizationId } },
      select: { id: true },
    })
    if (!existingIntroEmail) {
      suggestIntroMail = true
    }
  }

  revalidatePath('/deals')
  revalidatePath(`/deals/${dealId}`)
  revalidatePath('/dashboard')
  return { success: true, suggestIntroMail }
}

const changeDealStageSchema = z.object({
  dealId: z.string().min(1, 'Deal is required'),
  stage: z.enum(STAGES),
  subStatus: z.string().trim().optional(),
  reason: z.string().trim().optional(),
})

export async function changeDealStageAction(
  input: { dealId: string; stage: (typeof STAGES)[number]; subStatus?: string; reason?: string },
): Promise<UpdateDealStageResult> {
  try {
    await validateCsrf()
    const session = await requireApiSession()
    if (!(session.user.permissions as string[]).includes(PERMISSIONS['deals.update'].name)) {
      return { success: false, error: 'You do not have permission to do this.' }
    }

    const parsed = changeDealStageSchema.safeParse(input)
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid input.' }
    }
    const { dealId, stage, subStatus, reason } = parsed.data

    const actor: ChangeDealStageActor = {
      id: session.user.id,
      name: session.user.name,
      organizationId: session.user.organizationId,
      roles: session.user.roles ?? [],
    }

    const deal = await prisma.deal.findFirst({
      where: {
        id: dealId,
        organizationId: session.user.organizationId,
        ...ownerScopeWhere<Prisma.DealWhereInput>(session.user),
      },
      select: { id: true, stage: true },
    })

    if (!deal) return { success: false, error: 'Deal not found.' }

    if (stage === 'PROJECT_OPPORTUNITY' && (deal.stage === 'WON' || deal.stage === 'LOST' || deal.stage === 'REJECTED')) {
      const isAdmin = (session.user.roles as string[]).some((r) => r === 'ADMIN' || r === 'SUPER_ADMIN')
      if (!isAdmin) return { success: false, error: 'Only ADMIN/SUPER_ADMIN can reopen a closed deal.' }
    }

    const result = await changeDealStage({
      dealId,
      toStage: stage,
      subStatus,
      reason: stage === 'LOST' || stage === 'REJECTED' ? reason : null,
      actor,
    })

    if (!result.success) {
      return { success: false, error: result.error ?? 'Could not change stage.' }
    }

    let suggestIntroMail = false
    if (stage === 'INTRODUCTION') {
      const existingIntroEmail = await prisma.dealEmail.findFirst({
        where: { dealId, type: 'INTRODUCTION', Deal: { organizationId: session.user.organizationId } },
        select: { id: true },
      })
      if (!existingIntroEmail) {
        suggestIntroMail = true
      }
    }

    revalidatePath('/deals')
    revalidatePath(`/deals/${dealId}`)
    revalidatePath('/dashboard')
    return { success: true, suggestIntroMail }
   } catch (error) {
     if (error instanceof Error && (error.message.includes('Not authenticated') || error.message.includes('session') || error.message.includes('No session'))) {
       return { success: false, error: 'No active session.' }
     }
     return { success: false, error: 'Something went wrong. Please try again.' }
   }
}

const dealSubStatusSchema = z.object({
  dealId: z.string().min(1, 'Deal is required'),
  subStatus: z.enum(DEAL_SUB_STATUSES),
  remark: z.string().trim().optional(),
})

export interface ChangeDealSubStatusResult {
  success: boolean
  error?: string
  history?: { id: string; subStatus: string; remark: string | null; createdAt: string }
}

type DealSubStatusTransactionResult =
  | { ok: true; history: { id: string; subStatus: string; remark: string | null; createdAt: Date } }
  | { ok: false }

export async function changeDealSubStatusAction(input: {
  dealId: string
  subStatus: DealSubStatus
  remark?: string
}): Promise<ChangeDealSubStatusResult> {
  try {
    await validateCsrf()
    const session = await requireApiSession()
    if (!(session.user.permissions as string[]).includes(PERMISSIONS['deals.update'].name)) {
      return { success: false, error: 'You do not have permission to do this.' }
    }

    const parsed = dealSubStatusSchema.safeParse(input)
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid input.' }
    }
    const { dealId, subStatus, remark } = parsed.data

    if (requiresRemark(subStatus) && !remark?.trim()) {
      return { success: false, error: 'A remark is required for this sub-status.' }
    }

    const deal = await prisma.deal.findFirst({
      where: {
        id: dealId,
        organizationId: session.user.organizationId,
        ...ownerScopeWhere<Prisma.DealWhereInput>(session.user),
      },
      select: { id: true, stage: true, organizationId: true },
    })

    if (!deal) return { success: false, error: 'Deal not found.' }
    if (deal.stage !== 'IN_PROCESS') {
      return { success: false, error: 'Sub-status can only be changed while the deal is In Process.' }
    }

    const result = await prisma.$transaction(async (tx): Promise<DealSubStatusTransactionResult> => {
      const updated = await tx.deal.updateMany({
        where: {
          id: dealId,
          organizationId: deal.organizationId,
          stage: 'IN_PROCESS',
        },
        data: { inProcessSubStatus: subStatus },
      })

      if (updated.count !== 1) return { ok: false }

      const history = await tx.dealSubStatusHistory.create({
        data: {
          dealId,
          organizationId: deal.organizationId,
          subStatus,
          remark: remark?.trim() || null,
          userId: session.user.id,
          userName: session.user.name ?? 'Unknown',
        },
        select: { id: true, subStatus: true, remark: true, createdAt: true },
      })

      return { ok: true, history }
    })

    if (!result.ok) {
      return { success: false, error: 'Deal is not In Process or no longer available.' }
    }

    revalidatePath('/deals')
    revalidatePath(`/deals/${dealId}`)
    revalidatePath('/dashboard')
    return {
      success: true,
      history: {
        id: result.history.id,
        subStatus: result.history.subStatus,
        remark: result.history.remark,
        createdAt: result.history.createdAt.toISOString(),
      },
    }
  } catch (error) {
    if (error instanceof Error && (error.message.includes('Not authenticated') || error.message.includes('session') || error.message.includes('No session'))) {
      return { success: false, error: 'No active session.' }
    }
    return { success: false, error: 'Something went wrong. Please try again.' }
  }
}

export async function getDealSubStatusHistoryAction(dealId: string): Promise<{ success: boolean; history?: DealSubStatusHistoryEntry[]; error?: string }> {
  try {
    await validateCsrf()
    const session = await requireApiSession()
    if (!(session.user.permissions as string[]).includes(PERMISSIONS['deals.view'].name)) {
      return { success: false, error: 'You do not have permission to do this.' }
    }
    const history = await getDealSubStatusHistory(dealId)
    return { success: true, history }
  } catch (error) {
    if (error instanceof Error && (error.message.includes('Not authenticated') || error.message.includes('session') || error.message.includes('No session'))) {
      return { success: false, error: 'No active session.' }
    }
    return { success: false, error: 'Something went wrong. Please try again.' }
  }
}

export async function getLatestDealSubStatusRemarkAction(dealId: string): Promise<{ success: boolean; remark?: string | null; error?: string }> {
  try {
    await validateCsrf()
    const session = await requireApiSession()
    if (!(session.user.permissions as string[]).includes(PERMISSIONS['deals.view'].name)) {
      return { success: false, error: 'You do not have permission to do this.' }
    }
    const history = await getDealSubStatusHistory(dealId)
    return { success: true, remark: history[0]?.remark ?? null }
  } catch (error) {
    if (error instanceof Error && (error.message.includes('Not authenticated') || error.message.includes('session') || error.message.includes('No session'))) {
      return { success: false, error: 'No active session.' }
    }
    return { success: false, error: 'Something went wrong. Please try again.' }
  }
}

export async function deleteDealAction(id: string): Promise<{ success?: boolean; error?: string }> {
  await validateCsrf()
  const session = await assertPermission(PERMISSIONS['deals.delete'].name)
  const existing = await prisma.deal.findFirst({ where: { id, organizationId: session.user.organizationId } })
  if (!existing) return { error: 'Deal not found.' }
  await prisma.deal.delete({ where: { id } })

  await logAudit({
    organizationId: session.user.organizationId,
    actorId: session.user.id,
    action: 'DELETE',
    resource: 'Deal',
    resourceId: id,
    metadata: { name: existing.name },
  })

  revalidatePath('/deals')
  revalidatePath('/dashboard')
  return { success: true }
}

export interface DealImportResult {
  error?: string
  created: number
  skipped: number
  rowErrors: LeadImportRowError[]
  warnings: LeadImportWarning[]
  notes: string[]
  rows: LeadImportRow[]
  /** 'xlsx' | 'csv' — reported back so the user knows what was actually read. */
  format?: string
  sheetName?: string
}

/**
 * Sheet import. Deals and leads are the same record now, so an uploaded
 * spreadsheet creates DEALS — each row entering the funnel at the stage its
 * Status column maps to, and at NEW when the column is blank or
 * unrecognised. Validation, alias matching, dedupe and phone extraction stay
 * in the shared lib/lead-import.ts engine so they remain unit-tested.
 */
export async function importDealsAction(formData: FormData): Promise<DealImportResult> {
  await validateCsrf()
  let session
  try {
    session = await assertPermission(PERMISSIONS['deals.create'].name)
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Not authorized'
    return { error: message, created: 0, skipped: 0, rowErrors: [], warnings: [], notes: [], rows: [] }
  }

  const file = formData.get('file')
  if (!file || !(file instanceof File)) {
    return { error: 'No file provided', created: 0, skipped: 0, rowErrors: [], warnings: [], notes: [], rows: [] }
  }

  // Pre-fetch existing deals for dedupe
  const existingDeals = await prisma.deal.findMany({
    where: { organizationId: session.user.organizationId },
    select: { email: true, name: true, company: { select: { name: true } } },
  })
  const existingEmails = new Set(
    existingDeals.map((d) => d.email?.toLowerCase()).filter((v): v is string => Boolean(v))
  )
  const existingNameCompanyKeys = new Set(
    existingDeals.map((d) => `${d.name.toLowerCase()}|${(d.company?.name ?? '').toLowerCase()}`)
  )

  let parsed: Awaited<ReturnType<typeof importLeadsFromFile>>
  try {
    parsed = await importLeadsFromFile(file, { existingEmails, existingNameCompanyKeys })
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : 'Could not read that file.',
      created: 0,
      skipped: 0,
      rowErrors: [],
      warnings: [],
      notes: [],
      rows: [],
    }
  }

  const notes = [...parsed.notes]

  if (parsed.created === 0 && parsed.rowErrors.length === 0) {
    return {
      ...parsed,
      error: notes.join(' ') || 'No valid rows to import.',
    }
  }

  // Resolve companies once up front
  const companyNames = [
    ...new Set(parsed.rows.map((r) => r.company).filter((name): name is string => Boolean(name))),
  ]
  const companyIdByName = new Map<string, string>()
  for (const name of companyNames) {
    const resolved = await findOrCreateCompanyByName({
      name,
      organizationId: session.user.organizationId,
      ownerId: session.user.id,
    })
    if (resolved) {
      companyIdByName.set(name, resolved.id)
      companyIdByName.set(name.toLowerCase(), resolved.id)
    }
  }

  // Resolve contacts once up front (by name + company)
  const contactKeys = [
    ...new Set(
      parsed.rows
        .filter((r): r is typeof r & { contactPerson: string; company: string } => Boolean(r.contactPerson && r.company))
        .map((r) => `${r.contactPerson.trim()}|${r.company.trim()}`),
    ),
  ]
  // Gather the first non-empty email/phone for each contact key so the
  // Contact row carries the details (not just the Deal row).
  const contactDetailsByKey = new Map<string, { email: string | null; phone: string | null; designation: string | null }>()
  for (const row of parsed.rows) {
    if (!row.contactPerson || !row.company) continue
    const key = `${row.contactPerson.trim()}|${row.company.trim()}`
    if (!contactDetailsByKey.has(key)) {
      contactDetailsByKey.set(key, {
        email: row.email?.trim() || null,
        phone: row.phone?.trim() || null,
        designation: row.designation?.trim() || null,
      })
    }
  }
  const contactIdByKey = new Map<string, string>()
  for (const key of contactKeys) {
    const [contactName, companyName] = key.split('|')
    const companyId = companyIdByName.get(companyName) ?? companyIdByName.get(companyName.toLowerCase())
    const details = contactDetailsByKey.get(key)
    const resolved = await findOrCreateContactByName({
      name: contactName,
      organizationId: session.user.organizationId,
      ownerId: session.user.id,
      companyId: companyId ?? null,
      email: details?.email || null,
      phone: details?.phone || null,
      designation: details?.designation || null,
    })
    if (resolved) {
      contactIdByKey.set(key, resolved.id)
      contactIdByKey.set(key.toLowerCase(), resolved.id)
    }
  }

  // Owner assignment by email
  const ownerEmails = [
    ...new Set(
      parsed.rows
        .map((r) => r.email)
        .filter((email): email is string => Boolean(email))
    ),
  ]
  const ownerIdByEmail = new Map<string, string>()
  if (ownerEmails.length > 0) {
    const users = await prisma.user.findMany({
      where: { organizationId: session.user.organizationId, email: { in: ownerEmails } },
      select: { id: true, email: true, status: true },
    })
    for (const user of users) {
      if (user.status !== 'ACTIVE') {
        notes.push(`Ignored "${user.email}" as owner: the account is not active.`)
        continue
      }
      ownerIdByEmail.set(user.email.toLowerCase(), user.id)
    }
    const unresolved = ownerEmails.filter((email) => !ownerIdByEmail.has(email.toLowerCase()))
    if (unresolved.length > 0) {
      notes.push(
        `No active user matched these owner emails, so those deals were assigned to you: ${unresolved.slice(0, 5).join(', ')}.`
      )
    }
  }

  // One transaction over the whole sheet can outlive Prisma's 5s
  // default timeout: every row is its own round-trip, so a few
  // hundred rows push the interactive transaction past 5000ms and
  // the database expires it (the rollback itself then fails, which
  // is the "rollback cannot be executed on an expired transaction"
  // error). Create in chunks so each transaction stays short.
  // Chunks commit independently, and the dedupe sets above are
  // re-queried on every request, so a retried import skips rows
  // that already landed instead of creating duplicates.
  const IMPORT_CHUNK_SIZE = 100
  let created = 0
  for (let start = 0; start < parsed.rows.length; start += IMPORT_CHUNK_SIZE) {
    const chunk = parsed.rows.slice(start, start + IMPORT_CHUNK_SIZE)

    // Pre-compute derived IDs per row so they can be reused for FollowUp creation
    const actor: ChangeDealStageActor = {
      id: session.user.id,
      name: session.user.name,
      organizationId: session.user.organizationId,
      roles: session.user.roles ?? [],
    }
    const rowsWithDealInfo = chunk.map((data) => {
      const ownerId = data.email
        ? (ownerIdByEmail.get(data.email.toLowerCase()) ?? session.user.id)
        : session.user.id
      const stage = data.stage ?? 'NEW'
      const initialValidation = validateInitialStage(stage, actor.roles)
      const companyId = data.company
        ? (companyIdByName.get(data.company) ?? companyIdByName.get(data.company.toLowerCase()) ?? null)
        : null
      const contactKey = data.contactPerson && data.company
        ? `${data.contactPerson.trim()}|${data.company.trim()}`
        : null
      const contactId = contactKey
        ? (contactIdByKey.get(contactKey) ?? contactIdByKey.get(contactKey.toLowerCase()) ?? null)
        : null
      return { data, ownerId, stage, companyId, contactId, initialValidation }
    })

    const validRows = rowsWithDealInfo.filter((r) => r.initialValidation.ok)
    const invalidRows = rowsWithDealInfo.filter((r) => !r.initialValidation.ok)
    for (const r of invalidRows) {
      const err = r.initialValidation as { ok: false; error: string }
      parsed.rowErrors.push({
        row: parsed.rows.indexOf(r.data) + 1,
        message: err.error ?? `Invalid initial stage: ${r.stage}`,
      })
    }

    if (validRows.length === 0) continue

    const chunkCreated = await prisma.$transaction(
      validRows.map(({ data, ownerId, stage, companyId, contactId }) =>
        prisma.deal.create({
          data: {
            name: data.name,
            // A sheet that carries no figure must not invent one — it would
            // inflate pipeline value in every report.
            value: toMoney(data.value ?? 0),
            stage,
            probability: getStageProbability(stage),
            organizationId: session.user.organizationId,
            ownerId,
            segment: data.segment || null,
            source: data.source || 'Import',
            score: data.score ?? 0,
            notes: data.notes || null,
            lastActivityAt: new Date(),
            companyId,
            contactId,
            contactPerson: data.contactPerson || null,
            designation: data.designation || null,
            email: data.email || null,
            phone: data.phone || null,
            meetingDate: data.meetingDate ?? null,
            meetingAt: data.meetingAt ?? null,
            productsDiscussed: data.productsDiscussed ?? [],
            customProductNames: data.customProductNames ?? [],
            keyDiscussionPoints: data.keyDiscussion || null,
            customerRequirement: data.requirement || null,
            grade: data.grade || null,
            cdaStatus: data.cdaStatus || null,
            samplingStatus: data.samplingStatus || null,
            rndFeedback: data.rdFeedback || null,
            remark: data.remark || null,
            nextFollowUp: data.nextFollowUp ?? null,
            loaStatus: data.loaStatus || null,
            city: data.city || null,
            country: data.country || null,
            pinCode: data.pinCode || null,
            purposeOfVisit: data.purposeOfVisit || null,
            application: data.application || null,
            applicationOther: data.applicationOther || null,
            closedAt: stage === 'LOST' || stage === 'WON' ? new Date() : null,
            lostAt: stage === 'LOST' ? new Date() : null,
          },
        })
      )
    )
    created += chunkCreated.length

    // Create FollowUp rows for deals with nextFollowUp, using the IDs
    // returned from the transaction instead of a separate findFirst query.
    for (let i = 0; i < validRows.length; i++) {
      const { data, ownerId, companyId, contactId } = validRows[i]
      const dealRecord = chunkCreated[i] as { id: string } | null | undefined
      if (data.nextFollowUp && dealRecord?.id) {
        await prisma.followUp.create({
          data: {
            title: `Follow up on ${data.name}`,
            description: '',
            dueDate: new Date(data.nextFollowUp),
            priority: 'MEDIUM',
            status: 'PENDING',
            organizationId: session.user.organizationId,
            ownerId,
            companyId,
            contactId,
            dealId: dealRecord.id,
          },
        })
      }
    }
  }

  await prisma.activity.create({
    data: {
      type: 'DEAL_CREATED',
      description: `${session.user.name} imported ${created} deal(s)`,
      organizationId: session.user.organizationId,
      actorId: session.user.id,
    },
  })

  await logAudit({
    organizationId: session.user.organizationId,
    actorId: session.user.id,
    action: 'CREATE',
    resource: 'Deal',
    metadata: { count: created, source: 'sheet-import' },
  })

  revalidatePath('/deals')
  revalidatePath('/dashboard')

  return {
    created,
    skipped: parsed.skipped,
    rowErrors: parsed.rowErrors,
    warnings: parsed.warnings,
    notes,
    rows: parsed.rows,
  }
}

// ============================================================
// Bulk actions. Every mutation is scoped to the caller's organization
// by a WHERE clause — an id from another org that was somehow forged
// into the request simply matches no row and is never touched.
// ============================================================

export interface BulkActionState {
  error?: string
  updated?: number
  results?: Array<{ dealId: string; success: boolean; error?: string }>
}

export async function bulkDeleteDealsAction(ids: string[]): Promise<BulkActionState> {
  await validateCsrf()
  if (ids.length === 0) return { updated: 0 }
  try {
    const session = await assertPermission(PERMISSIONS['deals.delete'].name)
    const result = await prisma.deal.deleteMany({
      where: { id: { in: ids }, organizationId: session.user.organizationId },
    })

    await logAudit({
      organizationId: session.user.organizationId,
      actorId: session.user.id,
      action: 'DELETE',
      resource: 'Deal',
      metadata: { count: result.count, ids },
    })

    revalidatePath('/deals')
    revalidatePath('/dashboard')
    return { updated: result.count }
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Failed to delete deals' }
  }
}

/**
 * Move several deals to one stage. Each move is recorded in DealStageHistory
 * and synced to the deal's probability, so bulk-moving doesn't quietly break
 * the win-rate and forecast numbers that stage transitions feed.
 */
export async function bulkUpdateDealStageAction(ids: string[], stage: string): Promise<BulkActionState> {
  await validateCsrf()
  if (ids.length === 0) return { updated: 0 }
  if (!STAGES.includes(stage as (typeof STAGES)[number])) return { error: 'Invalid stage' }

  try {
    const session = await assertPermission(PERMISSIONS['deals.update'].name)
    const actor: ChangeDealStageActor = {
      id: session.user.id,
      name: session.user.name,
      organizationId: session.user.organizationId,
      roles: session.user.roles ?? [],
    }

    // Fetch deals with record scope
    const deals = await prisma.deal.findMany({
      where: {
        id: { in: ids },
        organizationId: session.user.organizationId,
        ...ownerScopeWhere<Prisma.DealWhereInput>(session.user),
      },
      select: { id: true, name: true, stage: true },
    })

    const results: Array<{ dealId: string; success: boolean; error?: string }> = []
    let updated = 0

    for (const deal of deals) {
      if (deal.stage === stage) {
        results.push({ dealId: deal.id, success: true })
        continue
      }

      const result = await changeDealStage({
        dealId: deal.id,
        toStage: stage as import('@/types/crm').DealStage,
        actor,
      })

      if (result.success) {
        updated++
        results.push({ dealId: deal.id, success: true })
      } else {
        results.push({ dealId: deal.id, success: false, error: result.error })
      }
    }

    if (updated > 0) {
      await logAudit({
        organizationId: session.user.organizationId,
        actorId: session.user.id,
        action: 'UPDATE',
        resource: 'Deal',
        metadata: { count: updated, stage, ids },
      })
    }

    revalidatePath('/deals')
    revalidatePath('/dashboard')
    return { updated, results }
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Failed to update deals' }
  }
}

export async function bulkReassignDealsAction(ids: string[], ownerId: string): Promise<BulkActionState> {
  await validateCsrf()
  if (ids.length === 0) return { updated: 0 }
  if (!ownerId) return { error: 'Select a person to reassign to' }

  try {
    const session = await assertPermission(PERMISSIONS['deals.update'].name)
    if (!canManageAssignments(session.user)) return { error: 'Only admins can reassign deals to other users' }
    const owner = await prisma.user.findFirst({
      where: { id: ownerId, organizationId: session.user.organizationId },
    })
    if (!owner) return { error: 'Selected owner not found' }

    const result = await prisma.deal.updateMany({
      where: { id: { in: ids }, organizationId: session.user.organizationId },
      data: { ownerId },
    })

    await logAudit({
      organizationId: session.user.organizationId,
      actorId: session.user.id,
      action: 'UPDATE',
      resource: 'Deal',
      metadata: { count: result.count, ownerId, ids },
    })

    revalidatePath('/deals')
    revalidatePath('/dashboard')
    return { updated: result.count }
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Failed to reassign deals' }
  }
}

export async function backfillDealFollowUpsAction(): Promise<{ created: number; error?: string }> {
  await validateCsrf()
  const session = await assertPermission(PERMISSIONS['deals.update'].name)

  try {
    // Find deals with nextFollowUp set but no PENDING follow-up
    const deals = await prisma.deal.findMany({
      where: {
        organizationId: session.user.organizationId,
        nextFollowUp: { not: null },
        followUps: { none: { status: 'PENDING' } },
      },
      select: {
        id: true,
        name: true,
        nextFollowUp: true,
        companyId: true,
        contactId: true,
        ownerId: true,
        priority: true,
      },
    })

    let created = 0
    for (const deal of deals) {
      if (!deal.nextFollowUp) continue
      await prisma.followUp.create({
        data: {
          title: `Follow up on ${deal.name}`,
          description: '',
          dueDate: deal.nextFollowUp,
          priority: deal.priority ?? 'MEDIUM',
          status: 'PENDING',
          organizationId: session.user.organizationId,
          ownerId: deal.ownerId,
          companyId: deal.companyId,
          contactId: deal.contactId,
          dealId: deal.id,
        },
      })
      created++
    }

    revalidatePath('/deals')
    revalidatePath('/dashboard')
    revalidatePath('/follow-ups')
    return { created }
  } catch (err) {
    return { created: 0, error: err instanceof Error ? err.message : 'Failed to backfill follow-ups' }
  }
}

export async function getDealLineItemOptions(): Promise<DealProductOption[]> {
  const session = await requireApiSession()
  const orgId = session.user.organizationId

  // TEMPORARY diagnostics: remove once the dropdown works.
  // Read the output in the SERVER terminal, not the browser console.
  const [total, inOrg, inOrgActive] = await Promise.all([
    prisma.product.count(),
    prisma.product.count({ where: { organizationId: orgId } }),
    prisma.product.count({ where: { organizationId: orgId, isActive: true } }),
  ])
  console.log('[getDealLineItemOptions]', { orgId, total, inOrg, inOrgActive })

  const rows = await prisma.product.findMany({
    where: { organizationId: orgId, isActive: true },
    select: {
      id: true,
      name: true,
      variant: true,
      unit: true,
      defaultUnitPrice: true,
      unitPrice: true,
      unitCost: true,
    },
    orderBy: [{ name: 'asc' }, { variant: 'asc' }],
  })

  return rows.map((r) => ({
    id: r.id,
    label: productOptionLabel({ name: r.name, variant: r.variant }),
    unit: r.unit ?? 'kg',
    defaultUnitPrice: r.defaultUnitPrice != null ? toMoney(r.defaultUnitPrice).toNumber() : null,
    unitPrice: r.unitPrice != null ? toMoney(r.unitPrice).toNumber() : null,
    unitCost: r.unitCost != null ? toMoney(r.unitCost).toNumber() : null,
  }))
}

export async function updateIntroductionEmailContent(dealId: string, content: string) {
  const session = await requireApiSession()
  const deal = await prisma.deal.findFirst({
    where: { id: dealId, organizationId: session.user.organizationId },
    select: { id: true, ownerId: true, stage: true },
  })
  if (!deal) {
    return { error: 'Deal not found' }
  }
  if (deal.ownerId !== session.user.id) {
    return { error: 'Only the deal owner can update introduction email content' }
  }
  if (deal.stage !== 'INTRODUCTION') {
    return { error: 'Introduction email content can only be updated in INTRODUCTION stage' }
  }
  await prisma.deal.update({
    where: { id: dealId },
    data: { introductionEmailContent: content },
  })
  revalidatePath(`/deals/${dealId}`)
  return { success: true }
}

