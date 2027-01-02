import 'server-only'
import { prisma } from '@/lib/db'
import { requireSession } from '@/lib/session'
import { formatCompactCurrency } from '@/lib/currency'
import { buildLeadSources } from '@/lib/lead-sources'
import { CLOSED_STAGES, DEAL_PIPELINE_STAGES } from '@/lib/deal-pipeline'
import { ownerScopeWhere } from '@/lib/record-scope-helpers'
import { PERMISSIONS } from '@/lib/permissions-data'
import { getProductSalesByEmployee } from '@/services/crm-reports.service'
import type { DashboardMetrics } from '@/types/dashboard'
import type { Prisma } from '@/generated/prisma'

const MONTHS = 12
const DAY_MS = 86_400_000
const SUB_STATUSES = ['REACHED', 'TRIALS_ON', 'PENDING', 'COMMERCIAL_ISSUE', 'TECHNICAL_ISSUE', 'HOLD']

/** "2027-01" as seen in India. The server runs in UTC. */
function istMonth(date: Date): string {
  return date.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }).slice(0, 7)
}

/** The last `MONTHS` month keys, oldest first, ending with the current one. */
function recentMonths(now: Date): string[] {
  const [year, month] = istMonth(now).split('-').map(Number)
  return Array.from({ length: MONTHS }, (_, i) => new Date(Date.UTC(year, month - MONTHS + i, 1)).toISOString().slice(0, 7))
}

export async function getDashboardMetrics(): Promise<DashboardMetrics> {
  const { user } = await requireSession()
  const organizationId = user.organizationId
  const roles = (user.roles ?? []) as string[]
  const permissions = (user.permissions as string[]) ?? []
  const seesAll = roles.some((r) => ['ADMIN', 'SUPER_ADMIN', 'MANAGER', 'SALES_MANAGER'].includes(r))
  const seesAllSamples = seesAll || roles.includes('SAMPLE_TEAM')
  const seesAllQuotes = seesAll || permissions.includes(PERMISSIONS['quotes.approve'].name)

  // Every project figure on the page uses the same record scope, so the numbers agree with each other.
  const deals: Prisma.DealWhereInput = { organizationId, ...ownerScopeWhere<Prisma.DealWhereInput>(user) }
  const samples = { organizationId, ...(seesAllSamples ? {} : { requestedById: user.id }) }
  const quotes = { organizationId, ...(seesAllQuotes ? {} : { createdById: user.id }) }

  const now = new Date()
  const months = recentMonths(now)
  const weekAgo = new Date(now.getTime() - 7 * DAY_MS)

  const [byStage, subStatus, closed, bySource, productSales, waitingDispatch, notReached, quotesWaiting, approvedNoOrder] =
    await Promise.all([
      prisma.deal.groupBy({ by: ['stage'], where: deals, _count: { _all: true }, _sum: { value: true } }),
      prisma.deal.groupBy({ by: ['inProcessSubStatus'], where: { ...deals, stage: 'IN_PROCESS' }, _count: { _all: true } }),
      prisma.deal.findMany({
        where: { ...deals, stage: { in: ['WON', 'LOST'] }, closedAt: { gte: new Date(`${months[0]}-01T00:00:00+05:30`) } },
        select: { stage: true, value: true, closedAt: true },
      }),
      prisma.deal.groupBy({ by: ['source'], where: deals, _count: { _all: true } }),
      getProductSalesByEmployee({ from: new Date(0), to: now }),
      prisma.sampleRequest.count({ where: { ...samples, status: 'REQUESTED' } }),
      prisma.sampleRequest.count({ where: { ...samples, status: 'DISPATCHED', dispatchedAt: { lt: weekAgo }, reachedAt: null } }),
      prisma.quotation.count({ where: { ...quotes, status: 'REQUESTED' } }),
      prisma.quotation.count({
        where: { ...quotes, status: 'APPROVED', approvedAt: { lt: weekAgo }, salesDocuments: { none: { status: 'ISSUED' } } },
      }),
    ])

  const stages = new Map(byStage.map((s) => [s.stage as string, { count: s._count._all, value: Number(s._sum.value ?? 0) }]))
  const stage = (id: string) => stages.get(id) ?? { count: 0, value: 0 }
  const open = [...stages].filter(([id]) => !(CLOSED_STAGES as readonly string[]).includes(id)).map(([, s]) => s)
  const openCount = open.reduce((sum, s) => sum + s.count, 0)
  const openValue = open.reduce((sum, s) => sum + s.value, 0)
  const won = stage('WON')
  const lost = stage('LOST')
  const winRate = won.count + lost.count === 0 ? '—' : `${Math.round((won.count / (won.count + lost.count)) * 100)}%`

  const buckets = new Map(months.map((m) => [m, { won: 0, lost: 0 }]))
  for (const deal of closed) {
    const bucket = deal.closedAt && buckets.get(istMonth(deal.closedAt))
    if (bucket) bucket[deal.stage === 'WON' ? 'won' : 'lost'] += Number(deal.value)
  }
  const thisMonth = buckets.get(months[MONTHS - 1])!
  const projects = (n: number) => `${n} project${n === 1 ? '' : 's'}`

  const subCounts = new Map<string, number>()
  for (const s of subStatus) subCounts.set(s.inProcessSubStatus ?? 'Not set', s._count._all)

  return {
    userName: user.name?.split(' ')[0] ?? 'there',
    stats: [
      { id: 'won', label: 'Won value', value: formatCompactCurrency(won.value), detail: `${projects(won.count)} · ${formatCompactCurrency(thisMonth.won)} this month`, link: '/deals?stage=WON' },
      { id: 'lost', label: 'Lost value', value: formatCompactCurrency(lost.value), detail: `${projects(lost.count)} · ${formatCompactCurrency(thisMonth.lost)} this month`, link: '/deals?stage=LOST' },
      { id: 'open', label: 'Open pipeline value', value: formatCompactCurrency(openValue), detail: projects(openCount), link: '/deals' },
      { id: 'win-rate', label: 'Win rate', value: winRate, detail: 'of won and lost projects', link: '/reports/sales' },
    ],
    revenueByMonth: months.map((m) => ({
      month: new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' }),
      ...buckets.get(m)!,
    })),
    pipeline: DEAL_PIPELINE_STAGES.map((s) => ({
      id: s.id.toLowerCase().replace(/_/g, '-'),
      name: s.label,
      count: stage(s.id).count,
      value: formatCompactCurrency(stage(s.id).value),
      color: s.color,
      subStages:
        s.id === 'IN_PROCESS'
          ? [...SUB_STATUSES, 'Not set'].map((name) => ({ name, count: subCounts.get(name) ?? 0 })).filter((x) => x.count > 0)
          : undefined,
    })),
    winRate,
    leadSources: buildLeadSources(bySource.map((r) => ({ source: r.source ?? null, count: r._count._all }))).sources,
    totalProjects: byStage.reduce((sum, s) => sum + s._count._all, 0),
    topProducts: productSales.productTotals.slice(0, 5).map((p) => ({ name: p.productName, revenue: p.revenue })),
    attention: [
      { id: 'samples-waiting', label: 'Samples waiting for dispatch', count: waitingDispatch, link: '/samples?status=REQUESTED' },
      { id: 'samples-late', label: 'Dispatched over 7 days, not reached', count: notReached, link: '/samples?status=DISPATCHED&days=7' },
      { id: 'quotes-waiting', label: 'Quotes waiting for approval', count: quotesWaiting, link: '/quotes?status=REQUESTED' },
      { id: 'quotes-no-order', label: 'Approved over 7 days, no SO/PI', count: approvedNoOrder, link: '/quotes?status=APPROVED&days=7' },
    ],
  }
}
