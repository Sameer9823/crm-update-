import { MainLayout } from '@/components/layout'
import { PageHeader } from '@/components/crm/page-header'
import { DealsKanban } from '@/components/crm/deals-kanban'
import { DealsTable } from '@/components/crm/deals-table'
import { ExportCsvButton } from '@/components/crm/export-csv-button'
import { ExportMenu } from '@/components/report-engine/export-menu'
import { buildDealsReport } from '@/lib/report-engine/builders/deals'
import { Button } from '@/components/ui/button'
import { Plus } from 'lucide-react'
import Link from 'next/link'
import { getDeals, getDealsPage, getPipelineSummary, type DealSortKey } from '@/services/deal.service'
import { getOrgUserOptions } from '@/services/user.service'
import { getSession } from '@/lib/session'
import { PERMISSIONS } from '@/lib/permissions-data'
import { canManageAssignments } from '@/lib/record-scope'
import { formatCurrency } from '@/lib/utils'
import { isOk } from '@/lib/result'
import { DEAL_PIPELINE_STAGES } from '@/lib/deal-pipeline'
import { ImportDealsButton } from '@/components/crm/import-deals-button'

type InProcessSubStatus = 'REACHED' | 'TRIALS_ON' | 'PENDING' | 'COMMERCIAL_ISSUE' | 'TECHNICAL_ISSUE' | 'HOLD'

const IN_PROCESS_SUB_STATUSES: { id: InProcessSubStatus; label: string }[] = [
  { id: 'REACHED', label: 'Reached' },
  { id: 'TRIALS_ON', label: 'Trials On' },
  { id: 'PENDING', label: 'Pending' },
  { id: 'COMMERCIAL_ISSUE', label: 'Commercial Issue' },
  { id: 'TECHNICAL_ISSUE', label: 'Technical Issue' },
  { id: 'HOLD', label: 'Hold' },
]

export const metadata = { title: 'Projects & Pipeline | Kawman ExAct' }

const SORT_KEYS: DealSortKey[] = ['name', 'value', 'lastActivityAt', 'createdAt', 'projectId']

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}

/**
 * One segment. Leads and deals are the same record, so there is no separate
 * leads list — `view=list` is the table view of the very same deals the
 * kanban shows, and the board is the default.
 */
function isListView(view: string | undefined): boolean {
  return view !== 'board'
}

export default async function DealsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const params = await searchParams
  const view = first(params.view)

  const session = await getSession()
  const sessionUser = session?.user as unknown as {
    name?: string
    email?: string
    organization?: { name?: string } | null
  } | undefined
  const generatedBy = sessionUser?.name ?? sessionUser?.email
  const organizationName = sessionUser?.organization?.name ?? undefined

  // Fetch pipeline summary for stage tabs with counts
  const pipelineSummary = await getPipelineSummary()
  const totalValue = pipelineSummary.reduce((sum, s) => sum + s.value, 0)
  const totalDeals = pipelineSummary.reduce((sum, s) => sum + s.count, 0)

  const stageParam = first(params.stage)
  const subStatusParam = first(params.subStatus)
  const activeStage = stageParam && DEAL_PIPELINE_STAGES.some((s) => s.id === stageParam) ? stageParam : undefined
  const activeSubStatus = subStatusParam && IN_PROCESS_SUB_STATUSES.some((s) => s.id === subStatusParam) ? subStatusParam : undefined

  if (isListView(view)) {
    const search = first(params.q)
    const sortParam = first(params.sort)
    const sortKey = SORT_KEYS.includes(sortParam as DealSortKey) ? (sortParam as DealSortKey) : undefined
    const dirParam = first(params.dir)
    const sortDir = dirParam === 'asc' ? 'asc' : dirParam === 'desc' ? 'desc' : undefined
    const pageParam = Number(first(params.page))
    const page = Number.isFinite(pageParam) && pageParam > 0 ? pageParam : undefined

    const [result, ownersResult, allDeals] = await Promise.all([
      getDealsPage({ search, stage: activeStage, sortKey, sortDir, page }),
      getOrgUserOptions(),
      getDeals().catch(() => [] as Awaited<ReturnType<typeof getDeals>>),
    ])
    const owners = isOk(ownersResult) ? ownersResult.data : []
    const canAssign = session ? canManageAssignments(session.user) : false
    const permissionList = (session?.user?.permissions as string[] | undefined) ?? []
    const canCreate = permissionList.includes(PERMISSIONS['field_visits.create'].name)
    const exportReport = buildDealsReport({
      deals: allDeals.length ? allDeals : result.deals,
      generatedBy,
      organizationName,
      filters: {
        ...(search ? { Search: search } : {}),
        ...(activeStage ? { Stage: activeStage } : {}),
        ...(activeSubStatus ? { 'In-Process Sub-Status': activeSubStatus } : {}),
      },
    })

    return (
      <MainLayout>
        <div className="space-y-6">
          <PageHeader
            title="Projects & Pipeline"
            subtitle={`${totalDeals} projects • ${formatCurrency(totalValue)} total pipeline value`}
            action={
              <div className="flex items-center gap-2 flex-wrap">
                <ImportDealsButton />
                <ExportMenu report={exportReport} />
                <Button asChild className="gap-1.5">
                  <Link href="/deals/new">
                    <Plus className="h-4 w-4" />
                    New Project
                  </Link>
                </Button>
              </div>
            }
          />
          <StageTabs
            stages={pipelineSummary}
            activeStage={activeStage}
            activeSubStatus={activeSubStatus}
            totalDeals={totalDeals}
            view="list"
          />
          <DealsTable result={result} owners={owners} canAssign={canAssign} canCreate={canCreate} />
        </div>
      </MainLayout>
    )
  }

  const search = first(params.q)
  const deals = await getDeals(search)
  const exportReport = buildDealsReport({
    deals,
    generatedBy,
    organizationName,
    filters: search ? { Search: search } : undefined,
  })

  return (
    <MainLayout>
      <div className="space-y-6">
        <PageHeader
          title="Deals & Pipeline"
          subtitle={`${totalDeals} deals • ${formatCurrency(totalValue)} total pipeline value`}
          action={
            <div className="flex flex-wrap items-center gap-2">
              <ExportCsvButton href="/api/deals/export?format=csv" />
              <ExportMenu report={exportReport} />
              <Button asChild className="gap-1.5">
                <Link href="/deals/new">
                  <Plus className="h-4 w-4" />
                  New Project
                </Link>
              </Button>
            </div>
          }
        />
        <StageTabs
          stages={pipelineSummary}
          activeStage={activeStage}
          activeSubStatus={activeSubStatus}
          totalDeals={totalDeals}
          view="board"
        />
        <DealsKanban deals={deals} />
      </div>
    </MainLayout>
  )
}

/**
 * Stage tabs with deal counts. Clicking a stage filters the view.
 * When IN_PROCESS is active, shows sub-status tabs.
 */
function StageTabs({
  stages,
  activeStage,
  activeSubStatus,
  totalDeals,
  view,
}: {
  stages: Awaited<ReturnType<typeof getPipelineSummary>>
  activeStage?: string
  activeSubStatus?: string
  totalDeals: number
  view: 'board' | 'list'
}) {
  const baseHref = view === 'list' ? '/deals?view=list' : '/deals'
  const funnelStages = stages.filter((s) => s.isFunnel)
  const terminalStages = stages.filter((s) => !s.isFunnel)

  return (
    <div className="space-y-2">
      {/* View switcher */}
      <div className="flex rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-hover)] p-0.5 text-sm w-fit">
        <Link
          href="/deals"
          aria-current={view === 'board' ? 'page' : undefined}
          className={
            view === 'board'
              ? 'px-3.5 py-1.5 rounded-md bg-[var(--color-primary)] text-[var(--color-text-on-primary)] font-medium'
              : 'px-3.5 py-1.5 rounded-md text-[var(--color-text-muted)] hover:text-[var(--color-text-main)] font-medium transition-colors'
          }
        >
          Pipeline
        </Link>
        <Link
          href="/deals?view=list"
          aria-current={view === 'list' ? 'page' : undefined}
          className={
            view === 'list'
              ? 'px-3.5 py-1.5 rounded-md bg-[var(--color-primary)] text-[var(--color-text-on-primary)] font-medium'
              : 'px-3.5 py-1.5 rounded-md text-[var(--color-text-muted)] hover:text-[var(--color-text-main)] font-medium transition-colors'
          }
        >
          All Projects
        </Link>
      </div>

      {/* Stage tabs */}
      <div className="flex flex-wrap gap-1">
        <Link
          href={baseHref}
          aria-current={!activeStage ? 'page' : undefined}
          className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
            !activeStage
              ? 'bg-[var(--color-primary)] text-[var(--color-text-on-primary)]'
              : 'bg-[var(--color-bg-hover)] text-[var(--color-text-main)] hover:bg-[var(--color-bg-hover)]/80'
          }`}
        >
          All <span className="ml-1.5 inline-flex items-center justify-center w-5 h-5 text-[11px] rounded-full bg-[var(--color-bg-input)] text-[var(--color-text-muted)]">{totalDeals}</span>
        </Link>
        {funnelStages.map((stage) => (
          <Link
            key={stage.stage}
            href={`${baseHref}&stage=${stage.stage}`}
            aria-current={activeStage === stage.stage && !activeSubStatus ? 'page' : undefined}
            className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
              activeStage === stage.stage && !activeSubStatus
                ? `bg-[${stage.color}] text-white`
                : 'bg-[var(--color-bg-hover)] text-[var(--color-text-main)] hover:bg-[var(--color-bg-hover)]/80'
            }`}
            style={{ borderLeft: activeStage === stage.stage ? `3px solid ${stage.color}` : undefined }}
          >
            {stage.label} <span className="ml-1.5 inline-flex items-center justify-center w-5 h-5 text-[11px] rounded-full bg-[var(--color-bg-input)] text-[var(--color-text-muted)]">{stage.count}</span>
          </Link>
        ))}
        {terminalStages.map((stage) => (
          <Link
            key={stage.stage}
            href={`${baseHref}&stage=${stage.stage}`}
            aria-current={activeStage === stage.stage ? 'page' : undefined}
            className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
              activeStage === stage.stage
                ? `bg-[${stage.color}] text-white`
                : 'bg-[var(--color-bg-hover)] text-[var(--color-text-main)] hover:bg-[var(--color-bg-hover)]/80'
            }`}
          >
            {stage.label} <span className="ml-1.5 inline-flex items-center justify-center w-5 h-5 text-[11px] rounded-full bg-[var(--color-bg-input)] text-[var(--color-text-muted)]">{stage.count}</span>
          </Link>
        ))}
      </div>

      {/* In-Process sub-status tabs */}
      {activeStage === 'IN_PROCESS' && (
        <div className="flex flex-wrap gap-1 pl-2 border-l-2 border-[var(--color-border)]">
          <Link
            href={`${baseHref}&stage=IN_PROCESS`}
            aria-current={!activeSubStatus ? 'page' : undefined}
            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
              !activeSubStatus
                ? 'bg-[var(--color-primary)] text-[var(--color-text-on-primary)]'
                : 'bg-[var(--color-bg-hover)] text-[var(--color-text-muted)] hover:bg-[var(--color-bg-hover)]/80 hover:text-[var(--color-text-main)]'
            }`}
          >
            All
          </Link>
          {IN_PROCESS_SUB_STATUSES.map((sub) => (
            <Link
              key={sub.id}
              href={`${baseHref}&stage=IN_PROCESS&subStatus=${sub.id}`}
              aria-current={activeSubStatus === sub.id ? 'page' : undefined}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                activeSubStatus === sub.id
                  ? 'bg-[var(--color-primary)] text-[var(--color-text-on-primary)]'
                  : 'bg-[var(--color-bg-hover)] text-[var(--color-text-muted)] hover:bg-[var(--color-bg-hover)]/80 hover:text-[var(--color-text-main)]'
              }`}
            >
              {sub.label}
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}