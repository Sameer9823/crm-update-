'use server'

import 'server-only'

import { z } from 'zod'
import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/db'
import { requireApiSession } from '@/lib/session'
import { validateCsrf } from '@/lib/csrf'
import { PERMISSIONS } from '@/lib/permissions-data'
import { ownerScopeWhere, contactOwnerScopeWhere } from '@/lib/record-scope-helpers'
import {
  createSampleRequest,
  updateSampleRequest,
  takeUpSampleAction as svcTakeUpSampleAction,
  changeSampleDispatchDateAction as svcChangeSampleDispatchDateAction,
  resendTakeUpMailAction as svcResendTakeUpMailAction,
  resendDispatchDateChangeMailAction as svcResendDispatchDateChangeMailAction,
  dispatchSampleAction as svcDispatchSampleAction,
  markSampleReachedAction as svcMarkSampleReachedAction,
  resendDispatchSampleMail as svcResendDispatchSampleMail,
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
import { sendForApproval } from '@/services/sample-approval.service'
import { advanceDealStage } from '@/services/deal-stage.service'
import { getSampleRequestDisplayId } from '@/lib/sample-request'
import {
  takeUpSampleRequestSchema,
  changeSampleDispatchDateSchema,
} from '@/lib/sample-request-dates'
import { formatProjectId } from '@/lib/utils'

const itemSchema = z.object({
  id: z.string().optional(),
    productId: z.string().optional(),
    productName: z.string().min(1, 'Product name is required'),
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
  deliveryAddressType: z.enum(['COMPANY', 'DIFFERENT']).optional(),
  deliveryRecipientName: z.string().optional(),
  deliveryRecipientPhone: z.string().optional(),
  deliveryCountry: z.string().optional(),
  deliveryState: z.string().optional(),
  deliveryCity: z.string().optional(),
  deliveryPinCode: z.string().optional(),
  selfDelivery: z.coerce.boolean().default(false),
  projectQuantity: z.coerce.number().min(0).optional(),
  projectPrice: z.coerce.number().min(0).optional(),
  items: z.array(itemSchema).min(1, 'At least one item is required'),
}).refine(
  (data) => data.validityDate >= data.requestedDate,
  { message: 'Validity date must not be before requested date', path: ['validityDate'] }
)

const updateSampleRequestSchema = z.object({
  companyId: z.string().min(1).nullable().optional(),
  contactId: z.string().min(1).nullable().optional(),
  customerName: z.string().min(1).optional(),
  customerLocation: z.string().optional(),
  contactName: z.string().optional(),
  requestedDate: z.coerce.date().optional(),
  validityDate: z.coerce.date().optional(),
  expectedDeliveryDate: z.coerce.date().optional(),
  instructions: z.string().optional(),
  deliveryAddress: z.string().optional(),
  deliveryAddressType: z.enum(['COMPANY', 'DIFFERENT']).optional(),
  deliveryRecipientName: z.string().optional(),
  deliveryRecipientPhone: z.string().optional(),
  deliveryCountry: z.string().optional(),
  deliveryState: z.string().optional(),
  deliveryCity: z.string().optional(),
  deliveryPinCode: z.string().optional(),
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
  to: z.string().email('A valid contact email is required').optional(),
  cc: z.string().optional().refine(
    (value) => (value ?? '').split(',').map((e) => e.trim()).filter(Boolean).every((e) => z.string().email().safeParse(e).success),
    'Invalid CC email'
  ),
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

export async function takeUpSampleAction(
  requestId: string,
  input: { estimatedDispatchDate: string; remark?: string }
): Promise<{ success: boolean; error?: string; warning?: string }> {
  try {
    await validateCsrf()
    await assertPermission(PERMISSIONS['samples.manage'].name)

    const actor = await getActor()
    const parsed = takeUpSampleRequestSchema.safeParse(input)
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid input' }
    }

    const result = await svcTakeUpSampleAction(requestId, parsed.data, actor)

    revalidatePath('/samples')
    return { success: true, warning: result.mailWarning }
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to take up sample request' }
  }
}

export async function changeSampleDispatchDateAction(
  requestId: string,
  input: { estimatedDispatchDate: string; remark: string }
): Promise<{ success: boolean; error?: string; warning?: string }> {
  try {
    await validateCsrf()
    await assertPermission(PERMISSIONS['samples.manage'].name)

    const actor = await getActor()
    const parsed = changeSampleDispatchDateSchema.safeParse(input)
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid input' }
    }

    const result = await svcChangeSampleDispatchDateAction(requestId, parsed.data, actor)

    revalidatePath('/samples')
    return { success: true, warning: result.mailWarning }
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to change estimated dispatch date' }
  }
}

export async function resendTakeUpMailAction(
  requestId: string
): Promise<{ success: boolean; error?: string; warning?: string }> {
  try {
    await validateCsrf()
    await assertPermission(PERMISSIONS['samples.manage'].name)
    const actor = await getActor()
    return await svcResendTakeUpMailAction(requestId, actor)
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to resend the sample request email' }
  }
}

export async function resendDispatchDateChangeMailAction(
  requestId: string
): Promise<{ success: boolean; error?: string; warning?: string }> {
  try {
    await validateCsrf()
    await assertPermission(PERMISSIONS['samples.manage'].name)
    const actor = await getActor()
    return await svcResendDispatchDateChangeMailAction(requestId, actor)
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to resend the dispatch date email' }
  }
}

export async function dispatchSampleAction(
  requestId: string,
  input: { docketNo: string; courierName: string; transportMode: string; dispatchedAt: Date; to?: string; cc?: string }
): Promise<{ success: boolean; error?: string; warning?: string }> {
  try {
    await validateCsrf()
    await assertPermission(PERMISSIONS['samples.manage'].name)

    const actor = await getActor()
    const parsed = dispatchSchema.safeParse(input)
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid input' }
    }

    const result = await svcDispatchSampleAction(requestId, parsed.data, actor)

    revalidatePath('/samples')
    return { success: true, warning: result.mailWarning }
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to dispatch sample request' }
  }
}

export async function resendDispatchMailAction(requestId: string): Promise<{ success: boolean; error?: string; warning?: string }> {
  try {
    await validateCsrf()
    await assertPermission(PERMISSIONS['samples.manage'].name)
    const actor = await getActor()
    const res = await svcResendDispatchSampleMail(requestId, actor)
    if (!res.success) {
      return { success: false, error: res.error, warning: res.warning }
    }
    revalidatePath('/samples')
    return { success: true }
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to resend dispatch mail' }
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

const sendApprovalSchema = z.object({
  managerEmail: z.string().trim().min(1, 'Manager email is required').refine(
    (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value),
    'Enter a valid manager email'
  ),
  teamEmails: z.string().min(1, 'Team emails are required'),
  note: z.string().optional(),
})

export async function sendForApprovalAction(
  requestId: string,
  input: { managerEmail: string; teamEmails: string; note?: string }
): Promise<{ success: boolean; error?: string; warning?: string }> {
  try {
    await validateCsrf()
    const session = await requireApiSession()
    const permissions = session.user.permissions as string[]
    if (!permissions.includes('samples.manage') && !permissions.includes('samples.update') && !permissions.includes('samples.create')) {
      return { success: false, error: 'You do not have permission to send approval emails.' }
    }

    const parsed = sendApprovalSchema.safeParse(input)
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid input' }
    }

    const actor = {
      id: session.user.id,
      name: session.user.name,
      organizationId: session.user.organizationId,
      roles: (session.user.roles as string[]) ?? [],
      permissions,
      department: (session.user as any).department,
    }
    const result = await sendForApproval(requestId, {
      managerEmail: parsed.data.managerEmail,
      teamEmails: parsed.data.teamEmails.split(','),
      note: parsed.data.note,
    }, actor)

    if (result.success) revalidatePath('/samples')
    return result
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to send the approval email' }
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
  groupName?: string
  page?: number
  pageSize?: number
}

function isPrismaDecimal(value: any): boolean {
  return value != null
    && typeof value === 'object'
    && typeof value.toNumber === 'function'
    && typeof value.toFixed === 'function'
    && !(value instanceof Date)
    && !(value instanceof Map)
    && !(value instanceof Set)
}

function serializePlain(value: any): any {
  if (value === null || value === undefined) return value
  if (value instanceof Date) return value
  if (Array.isArray(value)) return value.map(serializePlain)
  if (isPrismaDecimal(value)) return value.toNumber()
  if (typeof value === 'object') {
    const result: Record<string, any> = {}
    for (const [key, child] of Object.entries(value)) result[key] = serializePlain(child)
    return result
  }
  return value
}

function serializeSampleRequestForClient<T extends Record<string, any>>(request: T): T {
  return serializePlain(request) as T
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
      groupName: params.groupName,
      search: params.search,
    }
    const data = await getSampleRequestsPage(filters, params.page ?? 1, params.pageSize ?? 25, actor)
    return { ...data, requests: data.requests.map(serializeSampleRequestForClient) }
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
      groupName: params.groupName,
      search: params.search,
    }
    return getSampleStatusCounts(filters, actor)
  } catch (err) {
    throw new Error(err instanceof Error ? err.message : 'Failed to fetch status counts')
  }
}

export async function exportSampleRequestsAction(
  params: SampleRequestsPageParams = {}
): Promise<{ success: boolean; csv?: string; error?: string }> {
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
      groupName: params.groupName,
    }
    const data = await getSampleRequestsPage(filters, 1, 10000, actor)
    const header = ['ID', 'Project ID', 'Requested date', 'Est. dispatch', 'Customer', 'Item', 'Status', 'Quantity', 'Contact person', 'Sales person', 'Location']
    const esc = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`
    const rows = data.requests.map((r: any) => [
      getSampleRequestDisplayId(r.number),
      r.deal ? formatProjectId(r.deal.projectId) : '',
      new Date(r.requestedDate).toISOString().slice(0, 10),
      r.estimatedDispatchDate ? new Date(r.estimatedDispatchDate).toISOString().slice(0, 10) : '',
      r.customerName,
      r.items?.map((i: any) => i.productName).join('; '),
      r.status,
      r.items?.reduce((s: number, i: any) => s + Number(i.quantity), 0),
      r.contactName,
      r.requestedBy?.name,
      r.customerLocation,
    ])
    return { success: true, csv: [header, ...rows].map((row) => row.map(esc).join(',')).join('\n') }
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Export failed' }
  }
}

export async function getSampleRequestsForDealAction(dealId: string): Promise<any[]> {
  try {
    const actor = await getActor()
    return (await getSampleRequestsForDeal(dealId, actor)).map(serializeSampleRequestForClient)
  } catch (err) {
    throw new Error(err instanceof Error ? err.message : 'Failed to fetch sample requests for deal')
  }
}

export async function getSampleRequestAction(
  requestId: string
): Promise<{ success: boolean; data?: any; error?: string }> {
  try {
    const actor = await getActor()
    const request = await prisma.sampleRequest.findFirst({
      where: { id: requestId, organizationId: actor.organizationId, ...ownerScopeWhere<any>(actor as any) },
      include: {
        items: { orderBy: { createdAt: 'asc' } },
        deal: { include: { company: true, contact: true, owner: true } },
        company: true,
        contact: true,
        requestedBy: { select: { id: true, name: true, email: true } },
        dispatchedBy: { select: { id: true, name: true, email: true } },
        events: { orderBy: { createdAt: 'asc' } },
      },
    })
    if (!request) return { success: false, error: 'Sample request not found.' }
    return { success: true, data: serializeSampleRequestForClient(request) }
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to load sample request' }
  }
}

export async function getSampleRequestPrefillAction(
  dealId: string
): Promise<{ success: boolean; data?: any; error?: string }> {
  try {
    await validateCsrf()
    const session = await requireApiSession()
    if (!(session.user.permissions as string[]).includes(PERMISSIONS['samples.create'].name)) {
      return { success: false, error: 'You do not have permission to create sample requests.' }
    }
    const organizationId = session.user.organizationId
    const deal = (await prisma.deal.findFirst({
      where: { id: dealId, organizationId },
      select: {
        id: true, projectId: true, name: true, stage: true, companyId: true, contactId: true, ownerId: true,
        city: true, productsDiscussed: true, customProductNames: true, qtyYr: true, uom: true, pricePerQty: true,
        company: { select: { id: true, name: true, country: true, address: true, city: true, state: true, pinCode: true } },
        contact: { select: { id: true, name: true, email: true, companyId: true, isPrimary: true } },
        owner: { select: { id: true, name: true, email: true } },
      },
    })) as any

    const dealItems = await prisma.dealItem.findMany({
      where: { dealId, organizationId },
      include: { product: { select: { id: true, name: true, variant: true, unit: true, defaultUnitPrice: true } } },
      orderBy: { createdAt: 'asc' },
    })
    if (!deal) return { success: false, error: 'Deal not found.' }

    const contacts = await prisma.contact.findMany({
      where: { organizationId, ...contactOwnerScopeWhere<Record<string, unknown>>(session.user) },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, email: true, companyId: true, isPrimary: true },
    })
    const mergedContacts = deal.contact && !contacts.some((c) => c.id === deal.contact.id)
      ? [...contacts, deal.contact]
      : contacts
    const companies = await prisma.company.findMany({
      where: { organizationId, ...ownerScopeWhere<Record<string, unknown>>(session.user) },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, city: true, state: true },
    })
    const mergedCompanies = deal.company && !companies.some((c) => c.id === deal.company.id)
      ? [...companies, deal.company]
      : companies
    const users = await prisma.user.findMany({
      where: { organizationId, status: 'ACTIVE' },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, email: true },
    })
    const mergedUsers = deal.owner && !users.some((u) => u.id === deal.owner.id)
      ? [...users, { id: deal.owner.id, name: deal.owner.name, email: deal.owner.email }]
      : users
    const products = await prisma.product.findMany({
      where: { organizationId, isActive: true },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, variant: true, unit: true, defaultUnitPrice: true },
    })
    const existing = await prisma.sampleRequest.findFirst({
      where: { dealId, organizationId },
      orderBy: { createdAt: 'desc' },
      select: { id: true },
    })
    const projectQtyYr = deal.qtyYr != null ? Number(deal.qtyYr) : 0
    const projectPrice = deal.pricePerQty != null ? Number(deal.pricePerQty) : 0
    const projectUom = (deal.uom ?? '').trim() || ''
    const items = dealItems && dealItems.length > 0
      ? (dealItems as any[]).map((it) => ({
          productId: it.productId ?? undefined,
          productName: it.product?.name ?? 'Product',
          quantity: Number(it.quantity ?? 1),
          uom: it.uom ?? it.product?.unit ?? 'kg',
          batchCount: Number((it as any).batchCount ?? 1),
          price: projectPrice > 0
            ? projectPrice
            : (it.unitPrice != null ? Number(it.unitPrice) : (it.product?.defaultUnitPrice != null ? Number(it.product.defaultUnitPrice) : undefined)),
        }))
      : (() => {
          const norm = (s: string) => s.replace(/[™®]/g, '').trim().toLowerCase()
          const names = [...(deal.productsDiscussed ?? []), ...(deal.customProductNames ?? [])]
            .map((n: string) => n?.trim())
            .filter((n: string) => n && n.toLowerCase() !== 'other')
          return names.map((name) => {
            const match = products.find((p) => norm(p.name) === norm(name))
            const qty = projectQtyYr > 0 ? projectQtyYr : 1
            const uom = projectUom || match?.unit || 'kg'
            const price = projectPrice > 0 ? projectPrice : (match?.defaultUnitPrice != null ? Number(match.defaultUnitPrice) : undefined)
            return match
              ? {
                  productId: match.id,
                  productName: match.name,
                  quantity: qty,
                  uom,
                  batchCount: 1,
                  price,
                }
              : {
                  productName: name,
                  quantity: qty,
                  uom,
                  batchCount: 1,
                  price,
                }
          })
        })()
    return {
      success: true,
      data: {
        dealId: deal.id,
        dealName: deal.name,
        dealStage: deal.stage,
        dealProjectId: deal.projectId,
        companyId: deal.companyId ?? undefined,
        contactId: deal.contactId ?? undefined,
        customerName: deal.company?.name ?? '',
        customerLocation: deal.city ?? undefined,
        contactName: deal.contact?.name ?? undefined,
        salesPersonId: deal.ownerId ?? undefined,
        salesPersonName: deal.owner?.name ?? undefined,
        requestedDate: new Date().toISOString(),
        validityDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
        expectedDeliveryDate: undefined,
        projectUom: projectUom || undefined,
        items,
        contacts: mergedContacts,
        companies: mergedCompanies,
        users: mergedUsers,
        products: serializePlain(products),
        existingRequestId: existing?.id,
      },
    }
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to load sample request form' }
  }
}
