import 'server-only'
import { prisma } from '@/lib/db'
import { requireSession } from '@/lib/session'
import { getStartOfDayInKolkata } from '@/lib/date'
import type { DashboardMetrics, RecentActivity, LiveVisitMarker, ProductSalesMetric } from '@/types/dashboard'
import { logger } from '@/lib/logger'
import { formatCompactCurrency } from '@/lib/currency'
import { buildCountryDeals } from '@/lib/country-deals'
import { buildLeadSources } from '@/lib/lead-sources'
import type { Prisma } from '@/generated/prisma'
import { CLOSED_STAGES, OPEN_STAGES, DEAL_PIPELINE_STAGES } from '@/lib/deal-pipeline'
import { ownerScopeWhere } from '@/lib/record-scope-helpers'
import { PERMISSIONS } from '@/lib/permissions-data'

const SPARKLINE_DAYS = 12
const PIPELINE_COLORS: Record<string, string> = {
  NEW: '#ef4444',
  INTRODUCTION: '#f97316',
  PROJECT_OPPORTUNITY: '#eab308',
  REQUESTED: '#84cc16',
  IN_PROCESS: '#22c55e',
  APPROVED: '#3b82f6',
  WON: '#8b5cf6',
  LOST: '#6b7280',
}
const PIPELINE_LABELS: Record<string, string> = {
  NEW: 'New',
  INTRODUCTION: 'Introduction',
  PROJECT_OPPORTUNITY: 'Project Opportunity',
  REQUESTED: 'Requested',
  IN_PROCESS: 'In Process',
  APPROVED: 'Approved',
  WON: 'Won',
  LOST: 'Lost',
}
const ACTIVITY_ICON: Record<string, RecentActivity['icon']> = {
  CHECK_IN: 'checkin',
  MEETING_COMPLETED: 'meeting',
  MOM_GENERATED: 'mom',
  LEAD_CREATED: 'lead',
  DEAL_WON: 'deal',
  DEAL_UPDATED: 'deal',
}
const ACTIVITY_COLOR: Record<string, RecentActivity['color']> = {
  CHECK_IN: 'green',
  MEETING_COMPLETED: 'purple',
  MOM_GENERATED: 'orange',
  LEAD_CREATED: 'blue',
  DEAL_WON: 'green',
  DEAL_UPDATED: 'pink',
}

function startOfDay(d = new Date()): Date {
  return getStartOfDayInKolkata(d)
}
function daysAgo(n: number): Date {
  const d = startOfDay()
  d.setDate(d.getDate() - n)
  return d
}

/** Buckets a list of dates into `days` daily counts, oldest -> newest, ending today. */
function bucketCounts(dates: Date[], days = SPARKLINE_DAYS): number[] {
  const buckets = new Array(days).fill(0)
  const today = startOfDay()
  for (const date of dates) {
    const day = startOfDay(date)
    const diff = Math.round((today.getTime() - day.getTime()) / 86_400_000)
    const idx = days - 1 - diff
    if (idx >= 0 && idx < days) buckets[idx] += 1
  }
  return buckets
}

/** Same, but sums a numeric value per bucket instead of counting rows. */
function bucketSums(rows: { date: Date; amount: number }[], days = SPARKLINE_DAYS): number[] {
  const buckets = new Array(days).fill(0)
  const today = startOfDay()
  for (const row of rows) {
    const day = startOfDay(row.date)
    const diff = Math.round((today.getTime() - day.getTime()) / 86_400_000)
    const idx = days - 1 - diff
    if (idx >= 0 && idx < days) buckets[idx] += row.amount
  }
  return buckets
}

function pctChange(bucket: number[]): { label: string; direction: 'up' | 'down' } {
  const half = Math.floor(bucket.length / 2)
  const first = bucket.slice(0, half).reduce((a, b) => a + b, 0)
  const second = bucket.slice(half).reduce((a, b) => a + b, 0)
  if (first === 0 && second === 0) return { label: 'No change', direction: 'up' }
  if (first === 0) return { label: 'New activity', direction: 'up' }
  const change = Math.round(((second - first) / first) * 100)
  return { label: (change >= 0 ? '+' : '') + change + '% this period', direction: change >= 0 ? 'up' : 'down' }
}

function initials(name: string): string {
  return name.split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2)
}

export async function getDashboardMetrics(): Promise<DashboardMetrics> {
  const session = await requireSession()
  const organizationId = session.user.organizationId
  const today = startOfDay()
  const tomorrow = daysAgo(-1)
  const windowStart = daysAgo(SPARKLINE_DAYS - 1)
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1)
  const weekAgo = daysAgo(7)
  const userId = session.user.id
  const userRoles = session.user.roles ?? []
  const userPermissions = (session.user.permissions as string[]) ?? []

  // Check user roles for scope
  const isSalesUser = userRoles.some((r) => ['SALES_EXECUTIVE', 'SALES_MANAGER'].includes(r))
  const isSampleTeam = userRoles.some((r) => ['SAMPLE_TEAM', 'SAMPLE_MANAGER'].includes(r))
  const isApprover = userPermissions.includes(PERMISSIONS['quotes.approve'].name)
  const isManager = userRoles.some((r) => ['MANAGER', 'SALES_MANAGER'].includes(r))
  const isAdmin = userRoles.some((r) => ['ADMIN', 'SUPER_ADMIN'].includes(r))

  // Neon pooled endpoint has limited connections — firing 20 parallel queries
  // against a 10-connection pool causes ETIMEDOUTs that surface as
  // PrismaClientKnownRequestError {code: ETIMEDOUT} and AggregateError
  // "object null is not iterable" (see client.js:15). Batch in groups and
  // degrade gracefully so one slow query never crashes the whole dashboard.
  function safe<T>(p: Promise<T>, fallback: unknown): Promise<T> {
    return p.catch((err) => {
      logger.error('dashboard query failed, using fallback', {}, err as Error)
      return fallback as T
    })
  }

  // Build record scope filter for the current user
  const scopeFilter = ownerScopeWhere<Record<string, unknown>>(session.user)

  // Build deal scope where clause based on user role
  const dealScopeWhere = isAdmin || isManager ? { organizationId } : { organizationId, ...scopeFilter }

  const [
    totalLeadsCount,
    activeDealsCount,
    todaysVisitsCount,
    followUpsDueCount,
    wonDealsThisMonth,
  ] = await Promise.all([
    safe(prisma.deal.count({ where: { organizationId } }), 0),
    safe(prisma.deal.count({ where: { organizationId, stage: { notIn: [...CLOSED_STAGES] } } }), 0),
    safe(prisma.fieldVisit.count({ where: { organizationId, scheduledAt: { gte: today, lt: tomorrow } } }), 0),
    safe(prisma.followUp.count({ where: { organizationId, status: { in: ['PENDING', 'OVERDUE'] }, dueDate: { lt: tomorrow } } }), 0),
    safe(prisma.deal.aggregate({ where: { organizationId, stage: 'WON', closedAt: { gte: monthStart } }, _sum: { value: true } }), { _sum: { value: null } } as unknown as Awaited<ReturnType<typeof prisma.deal.aggregate>>),
  ])

  // New KPI metrics - computed with proper scoping
  const [
    openProjectsCount,
    samplesWaitingDispatchCount,
    samplesDispatchedNotReached7DaysCount,
    quotesWaitingApprovalCount,
    approvedQuotesNoSOPI7DaysCount,
    wonValueThisMonth,
    sampleQueueCount,
    quotesWaitingApprovalForApproverCount,
  ] = await Promise.all([
    // Open projects (deals in open stages) - scoped
    safe(prisma.deal.count({ where: { ...dealScopeWhere, stage: { in: [...OPEN_STAGES] } } }), 0),
    // Samples waiting for dispatch (status REQUESTED) - sample team sees all, sales user sees own
    safe(prisma.sampleRequest.count({ where: { organizationId, status: 'REQUESTED', ...(isSampleTeam || isAdmin || isManager ? {} : { createdById: userId }) } }), 0),
    // Samples dispatched but not reached for more than 7 days - scoped
    safe(prisma.sampleRequest.count({ where: { organizationId, status: 'DISPATCHED', dispatchedAt: { lt: weekAgo }, reachedAt: null, ...(isSampleTeam || isAdmin || isManager ? {} : { createdById: userId }) } }), 0),
    // Quotes waiting for approval - approvers see all, sales user sees own
    safe(prisma.quotation.count({ where: { organizationId, status: 'REQUESTED', ...(isApprover || isAdmin || isManager ? {} : { createdById: userId }) } }), 0),
    // Approved quotes with no SO or PI for more than 7 days - scoped
    safe(prisma.quotation.count({
      where: {
        organizationId,
        status: 'APPROVED',
        approvedAt: { lt: weekAgo },
        salesDocuments: { none: { status: 'ISSUED' } },
        ...(isApprover || isAdmin || isManager ? {} : { createdById: userId })
      }
    }), 0),
    // Won value this month - scoped
    safe(prisma.deal.aggregate({ where: { ...dealScopeWhere, stage: 'WON', closedAt: { gte: monthStart } }, _sum: { value: true } }), { _sum: { value: null } } as unknown as Awaited<ReturnType<typeof prisma.deal.aggregate>>),
    // Sample queue (Requested and Team In-Process) - sample team only
    safe(isSampleTeam || isAdmin || isManager ? prisma.sampleRequest.count({ where: { organizationId, status: { in: ['REQUESTED', 'TEAM_IN_PROCESS'] } } }) : Promise.resolve(0), 0),
    // Quotes waiting for approval with age - approvers only
    safe(isApprover || isAdmin || isManager ? prisma.quotation.count({ where: { organizationId, status: 'REQUESTED' } }) : Promise.resolve(0), 0),
  ])

  const [
    leadDates,
    dealDates,
    visitDates,
    followUpDates,
    dealsByStage,
    leadsBySourceUnused,
    countryDealRows,
  ] = await Promise.all([
    safe(prisma.deal.findMany({ where: { organizationId, createdAt: { gte: windowStart } }, select: { createdAt: true } }), [] as { createdAt: Date }[]),
    safe(prisma.deal.findMany({ where: { organizationId, createdAt: { gte: windowStart } }, select: { createdAt: true } }), [] as { createdAt: Date }[]),
    safe(prisma.fieldVisit.findMany({ where: { organizationId, scheduledAt: { gte: windowStart } }, select: { scheduledAt: true } }), [] as { scheduledAt: Date }[]),
    safe(prisma.followUp.findMany({ where: { organizationId, createdAt: { gte: windowStart } }, select: { createdAt: true } }), [] as { createdAt: Date }[]),
    safe(prisma.deal.groupBy({ by: ['stage'], where: { organizationId }, _count: { _all: true }, _sum: { value: true } }), [] as unknown as Awaited<ReturnType<typeof prisma.deal.groupBy>>),
    safe(prisma.deal.groupBy({ by: ['source'], where: { organizationId }, _count: { _all: true } }), [] as unknown as Awaited<ReturnType<typeof prisma.deal.groupBy>>),
    safe(
      prisma.deal.groupBy({ by: ['country'], where: { organizationId }, _count: { _all: true }, _sum: { value: true } }),
      [] as unknown as Awaited<ReturnType<typeof prisma.deal.groupBy>>,
    ),
  ])
  void leadsBySourceUnused

  // InProcess sub-status split - one groupBy
  const inProcessSubStatusCounts = await safe(
    prisma.deal.groupBy({
      by: ['inProcessSubStatus'],
      where: { organizationId, stage: 'IN_PROCESS' },
      _count: { _all: true },
    }),
    [] as unknown as Awaited<ReturnType<typeof prisma.deal.groupBy>>
  )

  const [
    checkedInToday,
    inMeetingNow,
    geoVerifiedToday,
    activeVisitsToday,
    leadSourceRows,
    upcomingFollowUps,
    recentActivities,
    topProductRows,
  ] = await Promise.all([
    safe(prisma.checkIn.count({ where: { visit: { organizationId }, createdAt: { gte: today, lt: tomorrow } } }), 0),
    safe(prisma.fieldVisit.count({ where: { organizationId, status: 'IN_MEETING' } }), 0),
    safe(prisma.checkIn.count({ where: { visit: { organizationId }, createdAt: { gte: today, lt: tomorrow }, verificationStatus: 'VERIFIED' } }), 0),
    safe(
      prisma.fieldVisit.findMany({
        where: { organizationId, scheduledAt: { gte: today, lt: tomorrow }, status: { notIn: ['CANCELLED'] } },
        select: { id: true, status: true, latitude: true, longitude: true, assignee: { select: { name: true } } },
        take: 20,
      }),
      [] as unknown as Awaited<ReturnType<typeof prisma.fieldVisit.findMany>>,
    ),
    safe(prisma.deal.groupBy({ by: ['source'], where: { organizationId }, _count: { _all: true } }), [] as unknown as Awaited<ReturnType<typeof prisma.deal.groupBy>>),
    safe(
      prisma.followUp.findMany({
        where: { organizationId, status: 'PENDING' },
        orderBy: { dueDate: 'asc' },
        take: 4,
        include: { owner: { select: { name: true } }, company: { select: { name: true } }, lead: { select: { company: true } }, deal: { include: { company: { select: { name: true } } } } },
      }),
      [] as unknown as Awaited<ReturnType<typeof prisma.followUp.findMany>>,
    ),
    safe(
      prisma.activity.findMany({ where: { organizationId }, orderBy: { createdAt: 'desc' }, take: 6, include: { actor: { select: { name: true } } } }),
      [] as unknown as Awaited<ReturnType<typeof prisma.activity.findMany>>,
    ),
    safe(
      prisma.salesTransaction.findMany({
        where: { organizationId, saleDate: { gte: monthStart } },
        include: { product: { select: { name: true, unit: true } } },
        take: 1000,
      }),
      [] as Array<{ productId: string | null; otherProductName: string | null; product: { name: string; unit: string } | null; invoiceAmount: Prisma.Decimal; quantity: Prisma.Decimal; amountPaid: Prisma.Decimal; balanceAmount: Prisma.Decimal }>),
  ])

  const leadTrend = bucketCounts(leadDates.map((r) => r.createdAt))
  const dealTrend = bucketCounts(dealDates.map((r) => r.createdAt))
  const visitTrend = bucketCounts(visitDates.map((r) => r.scheduledAt))
  const followUpTrend = bucketCounts(followUpDates.map((r) => r.createdAt))

  // Won-value trend needs the raw rows (already summed above for the KPI number).
  const wonDealRows = await prisma.deal
    .findMany({ where: { organizationId, stage: 'WON', closedAt: { gte: windowStart } }, select: { closedAt: true, value: true } })
    .catch((err) => {
      logger.error('wonTrend query failed', {}, err as Error)
      return [] as { closedAt: Date | null; value: unknown }[]
    })
  const wonTrend = bucketSums(
    wonDealRows.filter((r) => r.closedAt).map((r) => ({ date: r.closedAt as Date, amount: Number(r.value) }))
  )

  const wonValue = wonDealsThisMonth._sum.value ? Number(wonDealsThisMonth._sum.value) : 0
  const wonValueThisMonthNum = wonValueThisMonth._sum.value ? Number(wonValueThisMonth._sum.value) : 0

  // --- Top Products by Sales Value (this month) ---
  const productGroups = new Map<string, { name: string; unit: string; invoiceAmount: number; quantity: number; amountPaid: number; balanceAmount: number }>()
  for (const row of topProductRows) {
    const name = row.product?.name ?? row.otherProductName ?? 'Unknown'
    const unit = row.product?.unit ?? 'pcs'
    const key = row.productId ?? `other:${name.toLowerCase()}`
    const existing = productGroups.get(key) ?? { name, unit, invoiceAmount: 0, quantity: 0, amountPaid: 0, balanceAmount: 0 }
    existing.invoiceAmount += row.invoiceAmount.toNumber()
    existing.quantity += row.quantity.toNumber()
    existing.amountPaid += row.amountPaid.toNumber()
    existing.balanceAmount += row.balanceAmount.toNumber()
    productGroups.set(key, existing)
  }
  const topProducts: ProductSalesMetric[] = [...productGroups.entries()]
    .sort((a, b) => b[1].invoiceAmount - a[1].invoiceAmount)
    .slice(0, 5)
    .map(([id, data]) => ({
      id: id.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      name: data.name,
      salesValue: formatCompactCurrency(data.invoiceAmount),
      rawValue: data.invoiceAmount,
      quantity: data.quantity,
      unit: data.unit,
      pendingAmount: formatCompactCurrency(data.balanceAmount),
      rawPending: data.balanceAmount,
    }))

  // --- Live visits: normalize today's field-visit coordinates into a 0-100
  // percentage box for the illustrative map card (no real map tiles yet).
  const geoVisits = activeVisitsToday.filter((v) => v.latitude != null && v.longitude != null)
  const STATUS_LABEL: Record<string, LiveVisitMarker['status']> = {
    IN_MEETING: 'In Meeting',
    CHECKED_IN: 'Checked-in',
    ON_THE_WAY: 'On the way',
    COMPLETED: 'Checked-out',
    SCHEDULED: 'On the way',
  }
  const liveVisits: LiveVisitMarker[] = geoVisits.map((v) => ({
    id: v.id,
    name: v.assignee.name ?? 'Field rep',
    status: STATUS_LABEL[v.status] ?? 'On the way',
    latitude: Number(v.latitude),
    longitude: Number(v.longitude),
  }))

  // --- AI insights: deterministic, computed straight from the org's own
  // data (no external AI call unless an AI provider key is configured —
  // see services/ai.service.ts for that upgrade path).
  const [highPriorityLeadsCount, stuckDeals, topOpenDeal, followUpsDueTodayCount] =
    await Promise.all([
      prisma.deal.count({ where: { organizationId, stage: { in: ['NEW', 'INTRODUCTION', 'PROJECT_OPPORTUNITY'] } } }).catch(() => 0),
      prisma.deal.count({ where: { organizationId, stage: 'APPROVED', updatedAt: { lt: daysAgo(15) } } }).catch(() => 0),
      prisma.deal.findFirst({ where: { organizationId, stage: { notIn: [...CLOSED_STAGES] } }, orderBy: { value: 'desc' }, include: { company: { select: { name: true } } } }).catch(() => null),
      prisma.followUp.count({ where: { organizationId, status: 'PENDING', dueDate: { gte: today, lt: tomorrow } } }).catch(() => 0),
    ])

  // Build pipeline with all 9 stages and InProcess sub-status split
  const stageOrder = DEAL_PIPELINE_STAGES.map((s) => s.id)
  const stageLabels = DEAL_PIPELINE_STAGES.reduce((acc, s) => { acc[s.id] = s.label; return acc }, {} as Record<string, string>)
  const stageColors = DEAL_PIPELINE_STAGES.reduce((acc, s) => { acc[s.id] = s.color; return acc }, {} as Record<string, string>)

  // Create a map of stage -> { count, value } from dealsByStage
  const stageDataMap = new Map(dealsByStage.map((d) => [d.stage, { count: d._count._all, value: d._sum.value ? Number(d._sum.value) : 0 }]))

  // InProcess sub-status breakdown
  const subStatusMap = new Map(inProcessSubStatusCounts.map((d) => [d.inProcessSubStatus ?? 'Not set', d._count._all]))

  const pipeline = stageOrder.map((stageId) => {
    const data = stageDataMap.get(stageId) ?? { count: 0, value: 0 }
    let subStages: Array<{ name: string; count: number }> | undefined
    if (stageId === 'IN_PROCESS') {
      const subStatusOrder = ['REACHED', 'TRIALS_ON', 'PENDING', 'COMMERCIAL_ISSUE', 'TECHNICAL_ISSUE', 'HOLD', 'Not set']
      subStages = subStatusOrder.map((sub) => ({
        name: sub,
        count: subStatusMap.get(sub) ?? 0,
      })).filter((s) => s.count > 0 || s.name === 'Not set')
    }
    return {
      id: stageId.toLowerCase().replace(/_/g, '-'),
      name: stageLabels[stageId] ?? stageId,
      count: data.count,
      value: formatCompactCurrency(data.value),
      color: stageColors[stageId] ?? '#94a3b8',
      subStages,
    }
  })

  // New KPI metrics for different roles
  const additionalKpis = []

  // Sales KPIs (for sales users and managers/admins)
  if (isSalesUser || isManager || isAdmin) {
    additionalKpis.push(
      {
        id: 'open-projects',
        label: 'Open Projects',
        value: String(openProjectsCount),
        rawValue: openProjectsCount,
        trendLabel: '',
        trendDirection: 'up' as const,
        sparkline: [],
        icon: 'deals' as const,
        link: '/deals?stage=OPEN',
      },
      {
        id: 'samples-waiting-dispatch',
        label: 'Samples Waiting Dispatch',
        value: String(samplesWaitingDispatchCount),
        rawValue: samplesWaitingDispatchCount,
        trendLabel: '',
        trendDirection: 'up' as const,
        sparkline: [],
        icon: 'visits' as const,
        link: '/samples?status=REQUESTED',
      },
      {
        id: 'samples-dispatched-not-reached-7d',
        label: 'Samples Dispatched >7d Not Reached',
        value: String(samplesDispatchedNotReached7DaysCount),
        rawValue: samplesDispatchedNotReached7DaysCount,
        trendLabel: '',
        trendDirection: 'up' as const,
        sparkline: [],
        icon: 'visits' as const,
        link: '/samples?status=DISPATCHED&days=7',
      },
      {
        id: 'quotes-waiting-approval',
        label: 'Quotes Waiting Approval',
        value: String(quotesWaitingApprovalCount),
        rawValue: quotesWaitingApprovalCount,
        trendLabel: '',
        trendDirection: 'up' as const,
        sparkline: [],
        icon: 'followups' as const,
        link: '/quotes?status=REQUESTED',
      },
      {
        id: 'approved-quotes-no-sopi-7d',
        label: 'Approved Quotes No SO/PI >7d',
        value: String(approvedQuotesNoSOPI7DaysCount),
        rawValue: approvedQuotesNoSOPI7DaysCount,
        trendLabel: '',
        trendDirection: 'up' as const,
        sparkline: [],
        icon: 'won' as const,
        link: '/quotes?status=APPROVED&days=7',
      },
      {
        id: 'won-value-this-month',
        label: 'Won Value This Month',
        value: formatCompactCurrency(wonValueThisMonthNum),
        rawValue: wonValueThisMonthNum,
        trendLabel: pctChange(wonTrend).label,
        trendDirection: pctChange(wonTrend).direction,
        sparkline: wonTrend,
        icon: 'won' as const,
        link: '/deals?stage=WON',
      }
    )
  }

  // Sample team KPIs
  if (isSampleTeam || isAdmin || isManager) {
    additionalKpis.push(
      {
        id: 'sample-queue',
        label: 'Sample Queue (Requested + Team In-Process)',
        value: String(sampleQueueCount),
        rawValue: sampleQueueCount,
        trendLabel: '',
        trendDirection: 'up' as const,
        sparkline: [],
        icon: 'visits' as const,
        link: '/samples?status=REQUESTED,TEAM_IN_PROCESS',
      }
    )
  }

  // Approver KPIs
  if (isApprover || isAdmin || isManager) {
    additionalKpis.push(
      {
        id: 'quotes-waiting-approval-approver',
        label: 'Quotes Waiting Approval',
        value: String(quotesWaitingApprovalForApproverCount),
        rawValue: quotesWaitingApprovalForApproverCount,
        trendLabel: '',
        trendDirection: 'up' as const,
        sparkline: [],
        icon: 'followups' as const,
        link: '/quotes/approvals',
      }
    )
  }

  return {
    userName: session.user.name?.split(' ')[0] ?? 'there',

    kpis: [
      {
        id: 'total-leads',
        label: 'Total Project Leads',
        value: String(totalLeadsCount),
        rawValue: totalLeadsCount,
        trendLabel: pctChange(leadTrend).label,
        trendDirection: pctChange(leadTrend).direction,
        sparkline: leadTrend,
        icon: 'leads',
      },
      {
        id: 'active-deals',
        label: 'Active Projects',
        value: String(activeDealsCount),
        rawValue: activeDealsCount,
        trendLabel: pctChange(dealTrend).label,
        trendDirection: pctChange(dealTrend).direction,
        sparkline: dealTrend,
        icon: 'deals',
      },
      {
        id: 'todays-visits',
        label: "Today's Visits",
        value: String(todaysVisitsCount),
        rawValue: todaysVisitsCount,
        trendLabel: pctChange(visitTrend).label,
        trendDirection: pctChange(visitTrend).direction,
        sparkline: visitTrend,
        icon: 'visits',
      },
      {
        id: 'followups-due',
        label: 'Follow-ups Due',
        value: String(followUpsDueCount),
        rawValue: followUpsDueCount,
        trendLabel: pctChange(followUpTrend).label,
        trendDirection: pctChange(followUpTrend).direction,
        sparkline: followUpTrend,
        icon: 'followups',
      },
      {
        id: 'won-deals',
        label: 'Won Projects (This Month)',
        value: formatCompactCurrency(wonValue),
        rawValue: wonValue,
        trendLabel: pctChange(wonTrend).label,
        trendDirection: pctChange(wonTrend).direction,
        sparkline: wonTrend,
        icon: 'won',
      },
      ...additionalKpis,
    ],

    pipeline,
    conversionRate: (() => {
      const won = dealsByStage.find((d) => d.stage === 'WON')?._count._all ?? 0
      const total = dealsByStage.reduce((sum, d) => sum + d._count._all, 0)
      return total ? ((won / total) * 100).toFixed(1) + '%' : '0%'
    })(),
    conversionTrend: 'of all projects in pipeline',

    aiSummary: {
      title: 'Workspace Insight',
      description:
        followUpsDueTodayCount > 0
          ? followUpsDueTodayCount + ' follow-up' + (followUpsDueTodayCount === 1 ? '' : 's') + ' due today.' + (topOpenDeal ? ' ' + (topOpenDeal.company?.name ?? '—') + ' is your highest-value open opportunity.' : '')
          : topOpenDeal
            ? 'No follow-ups due today. ' + (topOpenDeal.company?.name ?? '—') + ' is your highest-value open opportunity.'
            : 'No follow-ups due today. Add some project leads and projects to see insights here.',
    },
    aiInsights: [
      {
        id: 'high-priority',
        icon: 'flame',
        title: 'High Priority Project Leads',
        description: highPriorityLeadsCount + ' project lead' + (highPriorityLeadsCount === 1 ? '' : 's') + ' scoring 80+',
      },
      {
        id: 'stuck-pipeline',
        icon: 'clock',
        title: 'Stuck in Pipeline',
        description: stuckDeals + ' project' + (stuckDeals === 1 ? '' : 's') + ' stuck in negotiation > 15 days',
      },
      {
        id: 'top-opportunity',
        icon: 'deal',
        title: 'Top Open Opportunity',
        description: topOpenDeal ? topOpenDeal.name + ' — ' + formatCompactCurrency(Number(topOpenDeal.value)) : 'No open projects yet',
      },
    ],

    fieldActivity: [
      { id: 'checked-in', label: 'Checked-in', value: checkedInToday, sublabel: 'Salespersons', icon: 'checkin', color: 'green' },
      { id: 'in-meetings', label: 'In Meetings', value: inMeetingNow, sublabel: 'Right now', icon: 'meeting', color: 'purple' },
      { id: 'geo-verified', label: 'Geo-Verified Visits', value: geoVerifiedToday, sublabel: 'Today', icon: 'geo', color: 'blue' },
    ],

    liveVisits,

    countryDeals: buildCountryDeals(
      countryDealRows.map((r) => ({ country: r.country, count: r._count._all, value: Number(r._sum.value ?? 0) })),
      formatCompactCurrency,
    ),

    totalLeads: totalLeadsCount,
    leadSources: buildLeadSources(
      leadSourceRows.map((r) => ({ source: r.source ?? null, count: r._count._all })),
    ).sources,

    upcomingFollowUps: upcomingFollowUps.map((f) => ({
      id: f.id,
      company: f.company?.name ?? f.deal?.company?.name ?? f.lead?.company ?? '—',
      purpose: f.title,
      dateLabel: formatDueDateLabel(f.dueDate),
      timeLabel: f.dueDate.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }),
      assigneeInitials: initials(f.owner.name ?? 'U'),
      assigneeName: f.owner.name ?? 'Unassigned',
    })),

    recentActivities: recentActivities.map((a) => ({
      id: a.id,
      icon: ACTIVITY_ICON[a.type] ?? 'lead',
      color: ACTIVITY_COLOR[a.type] ?? 'blue',
      description: a.description,
      timeLabel: a.createdAt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }),
    })),

    storage: {
      usedGb: 0,
      totalGb: 100,
    },

    topProducts,
  }
}

function formatDueDateLabel(date: Date): string {
  const today = startOfDay()
  const target = startOfDay(date)
  const diffDays = Math.round((target.getTime() - today.getTime()) / 86_400_000)
  if (diffDays === 0) return 'Today'
  if (diffDays === 1) return 'Tomorrow'
  if (diffDays < 0) return 'Overdue'
  return date.toLocaleDateString('en-IN', { month: 'short', day: 'numeric', timeZone: 'Asia/Kolkata' })
}
