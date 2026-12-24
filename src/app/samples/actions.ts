'use server'

import 'server-only'

import { z } from 'zod'
import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/db'
import { requireApiSession } from '@/lib/session'
import { validateCsrf } from '@/lib/csrf'
import { PERMISSIONS } from '@/lib/permissions-data'
import { ownerScopeWhere } from '@/lib/record-scope-helpers'
import {
  createSampleRequest,
  updateSampleRequest,
  takeUpSampleAction as svcTakeUpSampleAction,
  dispatchSampleAction as svcDispatchSampleAction,
  markSampleReachedAction as svcMarkSampleReachedAction,
  rejectSampleAction as svcRejectSampleAction,
  cancelSampleAction as svcCancelSampleAction,
  getSampleRequestsPage,
  getSampleStatusCounts,
  getSampleRequestsForDeal,
  type CreateSampleRequestInput,
  type UpdateSampleRequestInput,
  type SampleRequestFilters,
  type SampleStatusCounts,
} from '@/services/sample-request.service'
import { advanceDealStage } from '@/services/deal-stage.service'

const itemSchema = z.object({
  id: z.string().optional(),
  productId: z.string().optional(),
  productName: z.string().min(1, 'Product name is required'),
  supplierGroup: z.string().optional(),
  quantity: z.coerce.number().gt(0, 'Quantity must be greater than 0'),
  uom: z.string().min(1, 'UOM is required'),
  batchCount: z.coerce.number().int().min(1).default(1),
  price: z.coerce.number().min(0).optional(),
})

const createSampleRequestSchema = z.object({
  dealId: z.string().min(1, 'Deal is required'),
  companyId: z.string().optional(),
  contactId: z.string().optional(),
  customerName: z.string().min(1, 'Customer name is required'),
  customerLocation: z.string().optional(),
  contactName: z.string().optional(),
  requestedDate: z.coerce.date(),
  validityDate: z.coerce.date(),
  expectedDeliveryDate: z.coerce.date().optional(),
  instructions: z.string().optional(),
  deliveryAddress: z.string().optional(),
  selfDelivery: z.coerce.boolean().default(false),
  projectQuantity: z.coerce.number().min(0).optional(),
  projectPrice: z.coerce.number().min(0).optional(),
  items: z.array(itemSchema).min(1, 'At least one item is required'),
}).refine(
  (data) => data.validityDate >= data.requestedDate,
  { message: 'Validity date must not be before requested date', path: ['validityDate'] }
)

const updateSampleRequestSchema = z.object({
  customerName: z.string().min(1).optional(),
  customerLocation: z.string().optional(),
  contactName: z.string().optional(),
  requestedDate: z.coerce.date().optional(),
  validityDate: z.coerce.date().optional(),
  expectedDeliveryDate: z.coerce.date().optional(),
  instructions: z.string().optional(),
  deliveryAddress: z.string().optional(),
  selfDelivery: z.coerce.boolean().optional(),
  projectQuantity: z.coerce.number().min(0).optional(),
  projectPrice: z.coerce.number().min(0).optional(),
  items: z.array(itemSchema).optional(),
}).refine(
  (data) => {
    if (data.requestedDate && data.validityDate) {
      return data.validityDate >= data.requestedDate
    }
    return true
  },
  { message: 'Validity date must not be before requested date', path: ['validityDate'] }
)

const dispatchSchema = z.object({
  docketNo: z.string().min(1, 'Docket number is required'),
  courierName: z.string().min(1, 'Courier name is required'),
  transportMode: z.string().min(1, 'Transport mode is required'),
  dispatchedAt: z.coerce.date(),
})

const reasonSchema = z.object({
  reason: z.string().min(1, 'Reason is required'),
})

async function getActor() {
  const session = await requireApiSession()
  return {
    id: session.user.id,
    name: session.user.name,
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

export async function createSampleRequestAction(
  input: CreateSampleRequestInput
): Promise<{ success: boolean; error?: string; requestId?: string }> {
  try {
    await validateCsrf()
    await assertPermission(PERMISSIONS['samples.create'].name)

    const actor = await getActor()
    const parsed = createSampleRequestSchema.safeParse(input)
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid input' }
    }

    const request = await createSampleRequest(parsed.data, actor)

    revalidatePath('/samples')
    revalidatePath(`/deals/${input.dealId}`)
    return { success: true, requestId: request.id }
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to create sample request' }
  }
}

export async function updateSampleRequestAction(
  requestId: string,
  input: UpdateSampleRequestInput
): Promise<{ success: boolean; error?: string }> {
  try {
    await validateCsrf()
    await assertPermission(PERMISSIONS['samples.update'].name)

    const actor = await getActor()
    const parsed = updateSampleRequestSchema.safeParse(input)
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid input' }
    }

    await updateSampleRequest(requestId, parsed.data, actor)

    revalidatePath('/samples')
    return { success: true }
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to update sample request' }
  }
}

export async function takeUpSampleAction(requestId: string): Promise<{ success: boolean; error?: string }> {
  try {
    await validateCsrf()
    await assertPermission(PERMISSIONS['samples.manage'].name)

    const actor = await getActor()
    await svcTakeUpSampleAction(requestId, actor)

    revalidatePath('/samples')
    return { success: true }
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to take up sample request' }
  }
}

export async function dispatchSampleAction(
  requestId: string,
  input: { docketNo: string; courierName: string; transportMode: string; dispatchedAt: Date }
): Promise<{ success: boolean; error?: string }> {
  try {
    await validateCsrf()
    await assertPermission(PERMISSIONS['samples.manage'].name)

    const actor = await getActor()
    const parsed = dispatchSchema.safeParse(input)
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid input' }
    }

    await svcDispatchSampleAction(requestId, parsed.data, actor)

    revalidatePath('/samples')
    return { success: true }
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to dispatch sample request' }
  }
}

export async function markSampleReachedAction(requestId: string): Promise<{ success: boolean; error?: string }> {
  try {
    await validateCsrf()
    await assertPermission(PERMISSIONS['samples.manage'].name)

    const actor = await getActor()
    await svcMarkSampleReachedAction(requestId, actor)

    revalidatePath('/samples')
    return { success: true }
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to mark sample reached' }
  }
}

export async function rejectSampleAction(requestId: string, reason: string): Promise<{ success: boolean; error?: string }> {
  try {
    await validateCsrf()
    await assertPermission(PERMISSIONS['samples.manage'].name)

    const actor = await getActor()
    const parsed = reasonSchema.safeParse({ reason })
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid input' }
    }

    await svcRejectSampleAction(requestId, parsed.data.reason, actor)

    revalidatePath('/samples')
    return { success: true }
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to reject sample request' }
  }
}

export async function cancelSampleAction(requestId: string, reason: string): Promise<{ success: boolean; error?: string }> {
  try {
    await validateCsrf()
    // samples.cancel for own, samples.manage for team/admin
    const session = await requireApiSession()
    const hasManage = (session.user.permissions as string[]).includes(PERMISSIONS['samples.manage'].name)
    const hasCancel = (session.user.permissions as string[]).includes(PERMISSIONS['samples.cancel'].name)
    if (!hasManage && !hasCancel) {
      throw new Error('You do not have permission to cancel sample requests.')
    }

    const actor = await getActor()
    const parsed = reasonSchema.safeParse({ reason })
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid input' }
    }

    await svcCancelSampleAction(requestId, parsed.data.reason, actor)

    revalidatePath('/samples')
    return { success: true }
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to cancel sample request' }
  }
}

export interface SampleRequestsPageParams {
  status?: string
  owner?: string
  period?: 'all' | 'monthly' | 'yearly'
  year?: number
  month?: number
  product?: string
  search?: string
  page?: number
  pageSize?: number
}

export async function getSampleRequestsPageAction(
  params: SampleRequestsPageParams = {}
): Promise<{ requests: any[]; total: number; page: number; pageSize: number; pageCount: number }> {
  try {
    const actor = await getActor()
    const filters: SampleRequestFilters = {
      status: params.status as any,
      requestedById: params.owner,
      period: params.period,
      year: params.year,
      month: params.month,
      product: params.product,
      search: params.search,
    }
    return getSampleRequestsPage(filters, params.page ?? 1, params.pageSize ?? 25, actor)
  } catch (err) {
    throw new Error(err instanceof Error ? err.message : 'Failed to fetch sample requests')
  }
}

export async function getSampleStatusCountsAction(
  params: SampleRequestsPageParams = {}
): Promise<SampleStatusCounts> {
  try {
    const actor = await getActor()
    const filters: SampleRequestFilters = {
      status: params.status as any,
      requestedById: params.owner,
      period: params.period,
      year: params.year,
      month: params.month,
      product: params.product,
      search: params.search,
    }
    return getSampleStatusCounts(filters, actor)
  } catch (err) {
    throw new Error(err instanceof Error ? err.message : 'Failed to fetch status counts')
  }
}

export async function getSampleRequestsForDealAction(dealId: string): Promise<any[]> {
  try {
    const actor = await getActor()
    return getSampleRequestsForDeal(dealId, actor)
  } catch (err) {
    throw new Error(err instanceof Error ? err.message : 'Failed to fetch sample requests for deal')
  }
}