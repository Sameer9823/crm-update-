import 'server-only'
import { prisma } from '@/lib/db'
import { requireApiSession } from '@/lib/session'
import type { Deal, DealStage } from '@/types/crm'
import type { Session } from '@/lib/auth'
import type { Prisma } from '@/generated/prisma'
import { ownerScopeWhere } from '@/lib/record-scope-helpers'
import { productOptionLabel } from '@/types/sales'
import { toMoney } from '@/lib/sales-money'
import { toInitials } from '@/lib/utils'
import { type DealSubStatus, type DealSubStatusHistoryEntry } from '@/lib/deal-sub-status'
import { DEAL_PIPELINE_STAGES } from '@/lib/deal-pipeline'

/** See lib/record-scope.ts — the base "deals.view" permission only
 * gates page access, not which rows come back. This adds that filter. */
function scopeWhere(user: Session['user']): Prisma.DealWhereInput {
  return ownerScopeWhere<Prisma.DealWhereInput>(user)
}

function canViewAllQuotes(user: Session['user']): boolean {
  return ((user.permissions as string[] | null) ?? []).includes('quotes.view')
}

async function getDealDocumentCounts(dealIds: string[], organizationId: string): Promise<Map<string, { documents: number; specifications: number }>> {
  const results = await prisma.dealDocument.groupBy({
    by: ['dealId', 'kind'],
    where: {
      dealId: { in: dealIds },
      organizationId,
      deletedAt: null,
    },
    _count: { id: true },
  })

  const map = new Map<string, { documents: number; specifications: number }>()
  for (const dealId of dealIds) {
    map.set(dealId, { documents: 0, specifications: 0 })
  }

  for (const row of results) {
    const entry = map.get(row.dealId) ?? { documents: 0, specifications: 0 }
    if (row.kind === 'DOCUMENT') {
      entry.documents = row._count.id
    } else {
      entry.specifications = row._count.id
    }
    map.set(row.dealId, entry)
  }

  return map
}

async function getSalesOrderCounts(dealIds: string[], organizationId: string): Promise<Map<string, { salesOrders: number; proformaInvoices: number }>> {
  const results = await prisma.salesDocument.groupBy({
    by: ['dealId', 'type'],
    where: {
      dealId: { in: dealIds },
      organizationId,
      status: 'ISSUED',
    },
    _count: { id: true },
  })

  const map = new Map<string, { salesOrders: number; proformaInvoices: number }>()
  for (const dealId of dealIds) {
    map.set(dealId, { salesOrders: 0, proformaInvoices: 0 })
  }

  for (const row of results) {
    const entry = map.get(row.dealId) ?? { salesOrders: 0, proformaInvoices: 0 }
    if (row.type === 'SALES_ORDER') {
      entry.salesOrders = row._count.id
    } else {
      entry.proformaInvoices = row._count.id
    }
    map.set(row.dealId, entry)
  }

  return map
}

type DealRow = Awaited<ReturnType<typeof fetchDeals>>[number]

const DEALS_KANBAN_LIMIT = 500

function parseProjectIdSearch(search: string): number | undefined {
  const trimmed = search.trim()
  const match = /^PRJ-(\d+)$/i.exec(trimmed)
  const digits = match ? match[1] : /^\d+$/.test(trimmed) ? trimmed : null
  return digits ? Number(digits) : undefined
}

async function fetchDeals(organizationId: string, scopeFilter: Prisma.DealWhereInput, search?: string, limit = DEALS_KANBAN_LIMIT) {
  const projectIdSearch = search ? parseProjectIdSearch(search) : undefined
  return prisma.deal.findMany({
    where: {
      organizationId,
      ...scopeFilter,
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' as const } },
              { company: { name: { contains: search, mode: 'insensitive' as const } } },
              { contact: { name: { contains: search, mode: 'insensitive' as const } } },
              { contactPerson: { contains: search, mode: 'insensitive' as const } },
              { email: { contains: search, mode: 'insensitive' as const } },
              { email2: { contains: search, mode: 'insensitive' as const } },
              { phone: { contains: search, mode: 'insensitive' as const } },
              { phone2: { contains: search, mode: 'insensitive' as const } },
              { productsDiscussed: { has: search } },
              { city: { contains: search, mode: 'insensitive' as const } },
              { country: { contains: search, mode: 'insensitive' as const } },
              { pinCode: { contains: search, mode: 'insensitive' as const } },
              ...(projectIdSearch !== undefined ? [{ projectId: { equals: projectIdSearch } }] : []),
            ],
          }
        : {}),
    },
    select: {
      id: true,
      projectId: true,
      name: true,
      company: { select: { name: true, address: true, city: true, state: true, country: true, pinCode: true } },
      owner: { select: { name: true } },
      contact: { select: { name: true } },
      value: true,
      probability: true,
      stage: true,
      expectedClose: true,
      priority: true,
      paymentStatus: true,
      email: true,
      email2: true,
      phone: true,
      phone2: true,
      source: true,
      contactPerson: true,
      designation: true,
      department: true,
      city: true,
      country: true,
      pinCode: true,
      cdaStatus: true,
      samplingStatus: true,
      grade: true,
      application: true,
      applicationOther: true,
      loaStatus: true,
      nextFollowUp: true,
      purposeOfVisit: true,
      keyDiscussionPoints: true,
      customerRequirement: true,
      meetingAt: true,
      meetingDate: true,
      meetingMode: true,
      rndFeedback: true,
      remark: true,
      productsDiscussed: true,
      customProductNames: true,
      createdAt: true,
      lastActivityAt: true,
      segment: true,
      location: true,
      competitorDetails: true,
      specsUrl: true,
      branch: true,
      inProcessSubStatus: true,
      subStatus: true,
      score: true,
      notes: true,
      qtyYr: true,
      uom: true,
      pricePerQty: true,
      projectType: true,
      customProjectType: true,
      purposeOfProject: true,
      customPurpose: true,
      customApplication: true,
      competitorName: true,
      competitorProduct: true,
      competitorNotes: true,
      competitorFiles: true,
      genericName: true,
    },
    orderBy: { createdAt: 'desc' },
    take: limit,
  })
}

function mapDeal(row: DealRow, docCounts?: Map<string, { documents: number; specifications: number }>, soCounts?: Map<string, { salesOrders: number; proformaInvoices: number }>, quotationId?: string | null): Deal {
  const counts = docCounts?.get(row.id) ?? { documents: 0, specifications: 0 }
  const so = soCounts?.get(row.id) ?? { salesOrders: 0, proformaInvoices: 0 }
  return {
    id: row.id,
    projectId: row.projectId,
    quotationId: quotationId ?? undefined,
    name: row.name,
    company: row.company?.name ?? '—',
    contact: row.contact?.name ?? row.contactPerson ?? '—',
    value: Number(row.value),
    probability: row.probability,
    stage: row.stage as DealStage,
    owner: row.owner.name ?? 'Unassigned',
    ownerInitials: toInitials(row.owner.name ?? 'U'),
    expectedClose: row.expectedClose ? row.expectedClose.toISOString().slice(0, 10) : '',
    priority: (row.priority as Deal['priority']) ?? 'MEDIUM',
    paymentStatus: row.paymentStatus ?? null,
     // Capture fields — a deal is the lead, so the board card can show the
     // enquiry detail without a second lookup.
     email: row.email ?? '',
     email2: row.email2 ?? '',
     phone: row.phone ?? '',
     phone2: row.phone2 ?? '',
    source: row.source ?? '—',
    contactPerson: row.contactPerson ?? null,
    designation: row.designation ?? null,
    department: row.department ?? null,
    city: row.city ?? null,
    country: row.country ?? null,
    pinCode: row.pinCode ?? null,
    cdaStatus: row.cdaStatus ?? null,
    samplingStatus: row.samplingStatus ?? null,
    grade: row.grade ?? null,
    application: row.application ?? null,
    applicationOther: row.applicationOther ?? null,
    loaStatus: row.loaStatus ?? null,
    nextFollowUp: row.nextFollowUp ? row.nextFollowUp.toISOString().slice(0, 10) : null,
    purposeOfVisit: row.purposeOfVisit ?? null,
    keyDiscussion: row.keyDiscussionPoints ?? null,
    requirement: row.customerRequirement ?? null,
    meetingAt: row.meetingAt ?? null,
    meetingDate: row.meetingDate ? row.meetingDate.toISOString().slice(0, 10) : null,
    meetingMode: row.meetingMode ?? null,
    rdFeedback: row.rndFeedback ?? null,
    remark: row.remark ?? null,
    productsDiscussed: row.productsDiscussed ?? [],
    customProductNames: row.customProductNames ?? [],
    createdAt: row.createdAt.toISOString(),
    lastActivityAt: row.lastActivityAt ? row.lastActivityAt.toISOString().slice(0, 10) : '',
    segment: row.segment ?? null,
    location: row.location ?? null,
    competitorDetails: row.competitorDetails ?? null,
    specsUrl: row.specsUrl ?? null,
    branch: row.branch ?? null,
    inProcessSubStatus: row.inProcessSubStatus ?? null,
    subStatus: row.subStatus ?? null,
    score: row.score ?? 0,
    notes: row.notes ?? null,
    documentCount: counts.documents,
    specificationCount: counts.specifications,
    salesOrderCount: so.salesOrders,
    proformaInvoiceCount: so.proformaInvoices,
    // Core form fields
    qtyYr: row.qtyYr ? Number(row.qtyYr) : null,
    uom: row.uom ?? null,
    pricePerQty: row.pricePerQty ? Number(row.pricePerQty) : null,
    projectType: row.projectType ?? null,
    customProjectType: row.customProjectType ?? null,
    purposeOfProject: row.purposeOfProject ?? null,
    customPurpose: row.customPurpose ?? null,
    customApplication: row.customApplication ?? null,
  // Competitor fields
  competitorName: row.competitorName ?? null,
  competitorProduct: row.competitorProduct ?? null,
  competitorNotes: row.competitorNotes ?? null,
  competitorFiles: (row.competitorFiles as unknown as string[]) ?? null,
  genericName: row.genericName ?? null,
}
}

/**
 * `search` is optional and defaults to no filter — the export route
 * calls this with zero args and keeps exporting the full set, matching
 * how every other entity's export route behaves (exports the complete
 * dataset, not just what's currently filtered on screen).
 *
 * No pagination here, unlike getDealsPage/getCompaniesPage/etc: this
 * backs the Kanban board, where the whole point is seeing the full
 * pipeline grouped by stage at a glance — paging through the board
 * would break that. Search still moves to the DB query rather than
 * filtering client-side, so a search narrows what's fetched at all.
 */
export async function getDeals(search?: string): Promise<Deal[]> {
  const session = await requireApiSession()
  const rows = await fetchDeals(session.user.organizationId, scopeWhere(session.user), search)
  const dealIds = rows.map((r) => r.id)
  const [docCounts, soCounts] = await Promise.all([
    getDealDocumentCounts(dealIds, session.user.organizationId),
    getSalesOrderCounts(dealIds, session.user.organizationId),
  ])
  return rows.map((row) => mapDeal(row, docCounts, soCounts))
}

export type DealSortKey = 'name' | 'value' | 'lastActivityAt' | 'createdAt' | 'projectId'

export interface DealQuery {
  search?: string
  stage?: string
  sortKey?: DealSortKey
  sortDir?: 'asc' | 'desc'
  /** 1-indexed page number. */
  page?: number
  pageSize?: number
}

export interface DealPage {
  deals: Deal[]
  total: number
  page: number
  pageSize: number
  pageCount: number
}

const SORT_FIELD: Record<DealSortKey, string> = {
  name: 'name',
  value: 'value',
  lastActivityAt: 'lastActivityAt',
  createdAt: 'createdAt',
  projectId: 'projectId',
}

/**
 * Server-side paginated / searched / sorted listing, mirroring
 * getDealsPage — filtering happens in the query rather than in the browser so
 * the list stays usable past a few hundred deals.
 */
export async function getDealsPage(query: DealQuery = {}): Promise<DealPage> {
  const session = await requireApiSession()
  const page = Math.max(1, query.page ?? 1)
  const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25))
  const sortKey = query.sortKey ?? 'lastActivityAt'
  const sortDir = query.sortDir ?? 'desc'
  const search = query.search?.trim()
  const projectIdSearch = search ? parseProjectIdSearch(search) : undefined

  const where: Prisma.DealWhereInput = {
    organizationId: session.user.organizationId,
    ...scopeWhere(session.user),
    ...(query.stage ? { stage: query.stage as DealStage } : {}),
    ...(search
      ? {
          OR: [
            { name: { contains: search, mode: 'insensitive' as const } },
            { email: { contains: search, mode: 'insensitive' as const } },
            { email2: { contains: search, mode: 'insensitive' as const } },
            { phone: { contains: search, mode: 'insensitive' as const } },
            { phone2: { contains: search, mode: 'insensitive' as const } },
            { contactPerson: { contains: search, mode: 'insensitive' as const } },
            { company: { name: { contains: search, mode: 'insensitive' as const } } },
            { productsDiscussed: { has: search } },
            { city: { contains: search, mode: 'insensitive' as const } },
            { country: { contains: search, mode: 'insensitive' as const } },
            { pinCode: { contains: search, mode: 'insensitive' as const } },
            ...(projectIdSearch !== undefined ? [{ projectId: { equals: projectIdSearch } }] : []),
          ],
        }
      : {}),
  }

  const [total, rows] = await Promise.all([
    prisma.deal.count({ where }),
    prisma.deal.findMany({
      where,
      select: {
        id: true,
        projectId: true,
        name: true,
        company: { select: { name: true, address: true, city: true, state: true, country: true, pinCode: true } },
        owner: { select: { name: true } },
        contact: { select: { name: true } },
        value: true,
        probability: true,
        stage: true,
        expectedClose: true,
        priority: true,
        paymentStatus: true,
        email: true,
        email2: true,
        phone: true,
        phone2: true,
        source: true,
        contactPerson: true,
        designation: true,
        department: true,
        city: true,
        country: true,
        pinCode: true,
        cdaStatus: true,
        samplingStatus: true,
        grade: true,
        application: true,
        applicationOther: true,
        loaStatus: true,
        nextFollowUp: true,
        purposeOfVisit: true,
        keyDiscussionPoints: true,
        customerRequirement: true,
        meetingAt: true,
        meetingDate: true,
        meetingMode: true,
        rndFeedback: true,
        remark: true,
        productsDiscussed: true,
        customProductNames: true,
        createdAt: true,
        lastActivityAt: true,
        segment: true,
        location: true,
        competitorDetails: true,
        specsUrl: true,
        branch: true,
        inProcessSubStatus: true,
        subStatus: true,
        score: true,
        notes: true,
        qtyYr: true,
        uom: true,
        pricePerQty: true,
        projectType: true,
        customProjectType: true,
        purposeOfProject: true,
        customPurpose: true,
        customApplication: true,
        competitorName: true,
        competitorProduct: true,
        competitorNotes: true,
        competitorFiles: true,
        genericName: true,
      },
      orderBy: [{ [SORT_FIELD[sortKey]]: sortDir }, { createdAt: 'desc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ])

  const dealIds = rows.map((r) => r.id)
  const [docCounts, soCounts, latestQuotes] = await Promise.all([
    getDealDocumentCounts(dealIds, session.user.organizationId),
    getSalesOrderCounts(dealIds, session.user.organizationId),
    prisma.quotation.findMany({
      where: {
        dealId: { in: dealIds },
        ...(canViewAllQuotes(session.user)
          ? {}
          : { createdById: session.user.id }),
      },
      orderBy: { createdAt: 'desc' },
      select: { dealId: true, id: true, createdAt: true },
    }),
  ])

  const quotationByDeal = new Map<string, string>()
  for (const q of latestQuotes) {
    if (!quotationByDeal.has(q.dealId)) {
      quotationByDeal.set(q.dealId, q.id)
    }
  }

  return {
    deals: rows.map((row) => mapDeal(row, docCounts, soCounts, quotationByDeal.get(row.id))),
    total,
    page,
    pageSize,
    pageCount: Math.max(1, Math.ceil(total / pageSize)),
  }
}

export async function getDealsForExport(filters: { stage?: string; search?: string } = {}): Promise<Prisma.DealGetPayload<{ include: { owner: { select: { name: true } }; company: { select: { name: true } }; contact: { select: { name: true; phone: true; email: true; mobile: true; phone2: true; email2: true } } } }>[]> {
  const session = await requireApiSession()
  const where: Prisma.DealWhereInput = {
    organizationId: session.user.organizationId,
    ...scopeWhere(session.user),
    ...(filters.stage ? { stage: filters.stage as any } : {}),
    ...(filters.search
      ? {
          OR: [
            { name: { contains: filters.search, mode: 'insensitive' as const } },
            { company: { name: { contains: filters.search, mode: 'insensitive' as const } } },
            { contact: { name: { contains: filters.search, mode: 'insensitive' as const } } },
            { contactPerson: { contains: filters.search, mode: 'insensitive' as const } },
            { email: { contains: filters.search, mode: 'insensitive' as const } },
            { email2: { contains: filters.search, mode: 'insensitive' as const } },
            { phone: { contains: filters.search, mode: 'insensitive' as const } },
            { phone2: { contains: filters.search, mode: 'insensitive' as const } },
            { productsDiscussed: { has: filters.search } },
            { city: { contains: filters.search, mode: 'insensitive' as const } },
            { country: { contains: filters.search, mode: 'insensitive' as const } },
            { pinCode: { contains: filters.search, mode: 'insensitive' as const } },
          ],
        }
      : {}),
  }

  const rows = await prisma.deal.findMany({
    where,
    include: {
      owner: { select: { name: true } },
      company: { select: { name: true, address: true, city: true, state: true, country: true, pinCode: true } },
      contact: { select: { name: true, phone: true, email: true, mobile: true, phone2: true, email2: true } },
    },
    orderBy: { createdAt: 'desc' },
  })

  return rows
}

export interface DealItemDetail {
  id: string
  productId: string | null
  productName: string | null
  quantity: number
  unitPrice: number
  unitCost: number
  unit: string | null
  defaultUnitPrice: number | null
}

export interface DealDetail extends Deal {
  organizationId: string
  ownerId: string
  companyId: string | null
  companyName: string | null
  companyAddress: string | null
  companyCity: string | null
  companyState: string | null
  companyCountry: string | null
  companyPin: string | null
  contactId: string
  notes: string
  contactEmail: string | null
  contactMobile: string | null
  items: DealItemDetail[]
  lostReason: string | null
  meetingDate: string | null
  meetingAt: string | null
  meetingMode: string | null
  purposeOfVisit: string | null
  keyDiscussion: string | null
  requirement: string | null
  grade: string | null
  application: string | null
  applicationOther: string | null
  rdFeedback: string | null
  remark: string | null
  loaStatus: string | null
  score: number
  segment: string | null
  location: string | null
  competitorDetails: string | null
  specsUrl: string | null
  branch: string | null
  inProcessSubStatus: string | null
  subStatus: string | null
  // Core form fields
  qtyYr: number | null
  uom: string | null
  pricePerQty: number | null
  projectType: string | null
  customProjectType: string | null
  purposeOfProject: string | null
  customPurpose: string | null
  customApplication: string | null
}

/** Full record for the deal detail page, org- and scope-restricted. Returns null if not found, not in this org, or outside the caller's visibility scope. */
export async function getDealById(id: string): Promise<DealDetail | null> {
  const session = await requireApiSession()
  const row = await prisma.deal.findFirst({
    where: { id, organizationId: session.user.organizationId, ...scopeWhere(session.user) },
    include: {
      owner: { select: { name: true } },
      company: { select: { name: true, address: true, city: true, state: true, country: true, pinCode: true } },
      contact: { select: { name: true, email: true, mobile: true } },
      items: {
        orderBy: { createdAt: 'asc' },
        include: {
          product: {
            select: {
              id: true,
              name: true,
              variant: true,
              unit: true,
              defaultUnitPrice: true,
              unitPrice: true,
              unitCost: true,
              isActive: true,
            },
          },
        },
      },
    },
  })
  if (!row) return null
  return {
    ...mapDeal(row as any),
    organizationId: row.organizationId,
    ownerId: row.ownerId,
    companyId: row.companyId,
    companyName: (row as any).company?.name ?? null,
    companyAddress: (row as any).company?.address ?? null,
    companyCity: (row as any).company?.city ?? null,
    companyState: (row as any).company?.state ?? null,
    companyCountry: (row as any).company?.country ?? null,
    companyPin: (row as any).company?.pinCode ?? null,
    contactId: row.contactId ?? '',
    notes: row.notes ?? '',
    contactEmail: (row as any).contact?.email ?? row.email ?? null,
    contactMobile: (row as any).contact?.mobile ?? row.phone ?? null,
    items: (row as any).items?.map((it: any) => ({
        id: it.id,
        productId: it.productId,
        productName: it.product ? productOptionLabel({ name: it.product.name, variant: it.product.variant }) : null,
        quantity: Number(it.quantity),
        unitPrice: toMoney(it.unitPrice).toNumber(),
        unitCost: it.unitCost !== null && it.unitCost !== undefined ? toMoney(it.unitCost).toNumber() : 0,
        unit: it.product?.unit ?? null,
        defaultUnitPrice: it.product?.defaultUnitPrice
          ? toMoney(it.product.defaultUnitPrice).toNumber()
          : it.product?.unitPrice
            ? toMoney(it.product.unitPrice).toNumber()
            : null,
      })) ?? [],
    lostReason: row.lostReason ?? null,
    meetingDate: row.meetingDate ? row.meetingDate.toISOString().slice(0, 10) : null,
    meetingAt: row.meetingAt ?? null,
    meetingMode: row.meetingMode ?? null,
    purposeOfVisit: row.purposeOfVisit ?? null,
    keyDiscussion: row.keyDiscussionPoints ?? null,
    requirement: row.customerRequirement ?? null,
    grade: row.grade ?? null,
    rdFeedback: row.rndFeedback ?? null,
    remark: row.remark ?? null,
    nextFollowUp: row.nextFollowUp ? row.nextFollowUp.toISOString().slice(0, 10) : null,
    loaStatus: row.loaStatus ?? null,
    score: row.score ?? 0,
    segment: row.segment ?? null,
    location: row.location ?? null,
    competitorDetails: row.competitorDetails ?? null,
    specsUrl: row.specsUrl ?? null,
    branch: row.branch ?? null,
    inProcessSubStatus: row.inProcessSubStatus ?? null,
    subStatus: row.subStatus ?? null,
    // Core form fields
    qtyYr: row.qtyYr ? Number(row.qtyYr) : null,
    uom: row.uom ?? null,
    pricePerQty: row.pricePerQty ? Number(row.pricePerQty) : null,
    projectType: row.projectType ?? null,
    customProjectType: row.customProjectType ?? null,
    purposeOfProject: row.purposeOfProject ?? null,
    customPurpose: row.customPurpose ?? null,
    customApplication: row.customApplication ?? null,
  }
}

export async function getDealSubStatusHistory(dealId: string): Promise<DealSubStatusHistoryEntry[]> {
  const session = await requireApiSession()
  const rows = await prisma.dealSubStatusHistory.findMany({
    where: { dealId, organizationId: session.user.organizationId },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      subStatus: true,
      remark: true,
      userName: true,
      createdAt: true,
      mailSentAt: true,
      mailTo: true,
      mailCc: true,
    },
  })
  return rows.map((r) => ({
    id: r.id,
    subStatus: r.subStatus as DealSubStatus,
    remark: r.remark ?? null,
    userName: r.userName ?? null,
    createdAt: r.createdAt.toISOString(),
    mailSentAt: r.mailSentAt ? r.mailSentAt.toISOString() : null,
    mailTo: r.mailTo ?? null,
    mailCc: r.mailCc ?? null,
  }))
}

export interface PipelineStageSummary {
  stage: DealStage
  label: string
  color: string
  probability: number
  isFunnel: boolean
  count: number
  value: number
}

/**
 * Returns pipeline summary with deal counts and total value per stage,
 * scoped to the current user's organization and permissions.
 */
export async function getPipelineSummary(): Promise<PipelineStageSummary[]> {
  const session = await requireApiSession()
  const where: Prisma.DealWhereInput = {
    organizationId: session.user.organizationId,
    ...scopeWhere(session.user),
  }

  const grouped = await prisma.deal.groupBy({
    by: ['stage'],
    where,
    _count: { _all: true },
    _sum: { value: true },
  })

  const countsByStage = new Map(
    grouped.map((g) => [g.stage, { count: g._count._all, value: Number(g._sum.value ?? 0) }]),
  )

  return DEAL_PIPELINE_STAGES.map((s) => {
    const { count = 0, value = 0 } = countsByStage.get(s.id) ?? {}
    return {
      stage: s.id,
      label: s.label,
      color: s.color,
      probability: s.probability,
      isFunnel: s.isFunnel,
      count,
      value,
    }
  })
}
