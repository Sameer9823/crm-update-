'use server'

import 'server-only'

import { z } from 'zod'
import { revalidatePath } from 'next/cache'
import { requireApiSession } from '@/lib/session'
import { validateCsrf } from '@/lib/csrf'
import { PERMISSIONS } from '@/lib/permissions-data'
import { ownerScopeWhere } from '@/lib/record-scope-helpers'
import { prisma } from '@/lib/db'
import { getStateNameFromGstin } from '@/lib/gstin-state'
import {
  createQuotation,
  updateQuotation,
  approveQuotation,
  rejectQuotation,
  sendQuotationMail,
  getQuotationsPage,
  getQuotationStatusCounts,
  getQuotationsForDeal,
  getQuotationById,
  type CreateQuotationInput,
  type UpdateQuotationInput,
  type QuotationFilters,
  type QuotationStatusCounts,
} from '@/services/quote.service'

function toPlain(value: any): any {
  if (value instanceof Date) return value
  if (value && typeof value.toNumber === 'function') return value.toNumber()
  if (Array.isArray(value)) return value.map(toPlain)
  if (value && typeof value === 'object') {
    const out: any = {}
    for (const [k, v] of Object.entries(value)) out[k] = toPlain(v)
    return out
  }
  return value
}
import { advanceDealStage } from '@/services/deal-stage.service'

const itemSchema = z.object({
  id: z.string().optional(),
  productId: z.string().optional(),
  productName: z.string().min(1, 'Product name is required'),
  hsnCode: z.string().optional(),
  quantity: z.coerce.number().gt(0, 'Quantity must be greater than 0'),
  unit: z.string().min(1, 'UOM is required'),
  unitPrice: z.coerce.number().min(0, 'Unit price cannot be negative'),
  gstRate: z.coerce.number().min(0).max(28, 'GST rate must be between 0 and 28'),
})

const createQuotationSchema = z.object({
  dealId: z.string().min(1, 'Deal is required'),
  companyId: z.string().optional(),
  contactId: z.string().optional(),
  customerName: z.string().min(1, 'Customer name is required'),
  customerLocation: z.string().optional(),
  customerGstin: z.string().optional(),
  customerAddress: z.string().optional(),
  customerState: z.string().optional(),
  contactName: z.string().optional(),
  contactEmail: z.string().email('Invalid email').optional().or(z.literal('')),
  contactPhone: z.string().optional(),
  salespersonName: z.string().min(1, 'Salesperson name is required'),
  quotationDate: z.coerce.date(),
  validityDate: z.coerce.date(),
  deliveryDate: z.coerce.date().optional(),
  contractType: z.string().optional(),
  freightLabel: z.string().optional(),
  billingBranchId: z.string().optional(),
  termsTemplateId: z.string().optional(),
  items: z.array(itemSchema).min(1, 'At least one item is required'),
  termsSnapshot: z.string().optional(),
  // Delivery address choice
  deliveryAddressType: z.enum(['COMPANY', 'DIFFERENT']).optional(),
  deliveryAddress: z.string().optional().or(z.literal('')),
  deliveryCity: z.string().optional().or(z.literal('')),
  deliveryState: z.string().optional().or(z.literal('')),
  deliveryCountry: z.string().optional().or(z.literal('')),
  deliveryPinCode: z.string().optional().or(z.literal('')),
  deliveryRecipientName: z.string().optional().or(z.literal('')),
  deliveryRecipientPhone: z.string().optional().or(z.literal('')),
}).refine(
  (data) => data.validityDate >= data.quotationDate,
  { message: 'Validity date must not be before quotation date', path: ['validityDate'] }
).refine(
  (data) => {
    if (data.deliveryAddressType === 'DIFFERENT') {
      return Boolean(data.deliveryCountry?.trim()) && Boolean(data.deliveryAddress?.trim()) && Boolean(data.deliveryCity?.trim())
    }
    return true
  },
  { message: 'Country, address and city are required for a different delivery address', path: ['deliveryAddress'] }
)

const updateQuotationSchema = z.object({
  companyId: z.string().min(1).nullable().optional(),
  contactId: z.string().min(1).nullable().optional(),
  customerName: z.string().min(1).optional(),
  customerLocation: z.string().optional(),
  customerGstin: z.string().optional(),
  customerAddress: z.string().optional(),
  customerState: z.string().optional(),
  contactName: z.string().optional(),
  contactEmail: z.string().email('Invalid email').optional().or(z.literal('')),
  contactPhone: z.string().optional(),
  salespersonName: z.string().min(1).optional(),
  quotationDate: z.coerce.date().optional(),
  validityDate: z.coerce.date().optional(),
  deliveryDate: z.coerce.date().optional(),
  contractType: z.string().optional(),
  freightLabel: z.string().optional(),
  billingBranchId: z.string().optional(),
  termsTemplateId: z.string().optional(),
  items: z.array(itemSchema).optional(),
  termsSnapshot: z.string().optional(),
  // Delivery address choice
  deliveryAddressType: z.enum(['COMPANY', 'DIFFERENT']).optional(),
  deliveryAddress: z.string().optional().or(z.literal('')),
  deliveryCity: z.string().optional().or(z.literal('')),
  deliveryState: z.string().optional().or(z.literal('')),
  deliveryCountry: z.string().optional().or(z.literal('')),
  deliveryPinCode: z.string().optional().or(z.literal('')),
  deliveryRecipientName: z.string().optional().or(z.literal('')),
  deliveryRecipientPhone: z.string().optional().or(z.literal('')),
}).refine(
  (data) => {
    if (data.quotationDate && data.validityDate) {
      return data.validityDate >= data.quotationDate
    }
    return true
  },
  { message: 'Validity date must not be before quotation date', path: ['validityDate'] }
)

const reasonSchema = z.object({
  reason: z.string().min(1, 'Reason is required'),
})

const sendMailSchema = z.object({
  cc: z.array(z.string().email('Invalid email')).max(5, 'Maximum 5 CC recipients').optional(),
})

async function getActor() {
  const session = await requireApiSession()
  return {
    id: session.user.id,
    name: session.user.name,
    email: session.user.email,
    organizationId: session.user.organizationId,
    roles: (session.user.roles as string[]) ?? [],
  }
}

async function assertPermission(permission: string) {
  const session = await requireApiSession()
  if (!(session.user.permissions as string[]).includes(permission)) {
    throw new Error('You do not have permission to do this.')
  }
  return session
}

export async function getSellerStateAction(): Promise<string | null> {
  const session = await requireApiSession()
  const org = await prisma.organization.findUnique({
    where: { id: session.user.organizationId },
    select: { gstin: true },
  })
  const gstin = org?.gstin?.replace(/\s/g, '').trim() ?? null
  const state = getStateNameFromGstin(gstin)
  if (!state) {
    console.log('[getSellerStateAction] org has gstin:', !!org?.gstin, 'produced state:', state, 'gstin:', gstin)
  }
  return state
}

export async function createQuotationAction(
  input: CreateQuotationInput
): Promise<{ success: boolean; error?: string; quotationId?: string }> {
  try {
    await validateCsrf()
    await assertPermission(PERMISSIONS['quotes.create'].name)

    const actor = await getActor()
    const parsed = createQuotationSchema.safeParse(input)
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid input' }
    }

    const quotation = await createQuotation(parsed.data, actor)

    revalidatePath('/quotes')
    revalidatePath('/quotes/approvals')
    revalidatePath(`/deals/${input.dealId}`)
    return { success: true, quotationId: quotation.id }
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to create quotation' }
  }
}

export async function updateQuotationAction(
  quotationId: string,
  input: UpdateQuotationInput
): Promise<{ success: boolean; error?: string }> {
  try {
    await validateCsrf()
    await assertPermission(PERMISSIONS['quotes.update'].name)

    const actor = await getActor()
    const parsed = updateQuotationSchema.safeParse(input)
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid input' }
    }

    await updateQuotation(quotationId, parsed.data, actor)

    revalidatePath('/quotes')
    revalidatePath('/quotes/approvals')
    return { success: true }
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to update quotation' }
  }
}

export async function approveQuotationAction(quotationId: string): Promise<{ success: boolean; error?: string }> {
  try {
    await validateCsrf()
    await assertPermission(PERMISSIONS['quotes.approve'].name)

    const actor = await getActor()
    await approveQuotation(quotationId, actor)

    revalidatePath('/quotes')
    revalidatePath('/quotes/approvals')
    return { success: true }
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to approve quotation' }
  }
}

export async function rejectQuotationAction(quotationId: string, reason: string): Promise<{ success: boolean; error?: string }> {
  try {
    await validateCsrf()
    await assertPermission(PERMISSIONS['quotes.approve'].name)

    const actor = await getActor()
    const parsed = reasonSchema.safeParse({ reason })
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid input' }
    }

    await rejectQuotation(quotationId, parsed.data.reason, actor)

    revalidatePath('/quotes')
    revalidatePath('/quotes/approvals')
    return { success: true }
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to reject quotation' }
  }
}

export async function sendQuotationMailAction(
  quotationId: string,
  toEmail?: string,
  cc?: string[],
  subject?: string,
  message?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    await validateCsrf()
    await assertPermission(PERMISSIONS['quotes.create'].name)

    const actor = await getActor()
    await sendQuotationMail(quotationId, actor, toEmail, cc, subject, message)

    revalidatePath('/quotes')
    return { success: true }
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to send quotation mail' }
  }
}

export async function sendForApprovalAction(
  quotationId: string,
  managerEmail: string,
  cc?: string,
  note?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    await validateCsrf()
    await assertPermission(PERMISSIONS['quotes.create'].name)

    const actor = await getActor()
    const { sendForApproval } = await import('@/services/quote-approval.service')
    const res = await sendForApproval(quotationId, { managerEmail, cc, note }, actor)
    if (!res.success) return { success: false, error: res.error }

    revalidatePath('/quotes')
    revalidatePath('/quotes/approvals')
    revalidatePath(`/deals/${quotationId}`)
    return { success: true }
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to send for approval' }
  }
}

export interface QuotationsPageParams {
  status?: string
  owner?: string
  period?: 'all' | 'monthly' | 'yearly'
  year?: number
  month?: number
  search?: string
  page?: number
  pageSize?: number
}

export async function getQuotationsPageAction(
  params: QuotationsPageParams = {}
): Promise<{ quotations: any[]; total: number; page: number; pageSize: number; pageCount: number }> {
  try {
    const actor = await getActor()
    const filters: QuotationFilters = {
      status: params.status as any,
      createdById: params.owner,
      period: params.period,
      year: params.year,
      month: params.month,
      search: params.search,
    }
    const result = await getQuotationsPage(filters, params.page ?? 1, params.pageSize ?? 25, actor)
    return toPlain(result)
  } catch (err) {
    throw new Error(err instanceof Error ? err.message : 'Failed to fetch quotations')
  }
}

export async function getQuotationStatusCountsAction(
  params: QuotationsPageParams = {}
): Promise<QuotationStatusCounts> {
  try {
    const actor = await getActor()
    const filters: QuotationFilters = {
      status: params.status as any,
      createdById: params.owner,
      period: params.period,
      year: params.year,
      month: params.month,
      search: params.search,
    }
    const counts = await getQuotationStatusCounts(filters, actor)
    return toPlain(counts)
  } catch (err) {
    throw new Error(err instanceof Error ? err.message : 'Failed to fetch status counts')
  }
}

export async function getQuotationsForDealAction(dealId: string): Promise<any[]> {
  try {
    const actor = await getActor()
    const quotations = await getQuotationsForDeal(dealId, actor)
    return toPlain(quotations)
  } catch (err) {
    throw new Error(err instanceof Error ? err.message : 'Failed to fetch quotations for deal')
  }
}

export async function getQuotationByIdAction(id: string): Promise<any | null> {
  try {
    const actor = await getActor()
    const quotation = await getQuotationById(id)
    if (!quotation || quotation.organizationId !== actor.organizationId) return null
    return toPlain(quotation)
  } catch (err) {
    throw new Error(err instanceof Error ? err.message : 'Failed to fetch quotation')
  }
}