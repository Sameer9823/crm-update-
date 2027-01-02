import { MainLayout } from '@/components/layout'
import { Suspense } from 'react'
import { ForbiddenBanner } from '@/components/dashboard/forbidden-banner'
import { DashboardGate } from '@/components/dashboard/dashboard-gate'
import { PipelineCard } from '@/components/dashboard/pipeline-card'
import { LeadSourceChart } from '@/components/dashboard/lead-source-chart'
import { TopProductsCard } from '@/components/dashboard/top-products-card'
import { RevenueChart } from '@/components/reports/revenue-chart'
import { Card } from '@/components/ui/card'
import Link from 'next/link'
import { NewActionDropdown } from '@/components/dashboard/new-action-dropdown'
import { ExportMenu } from '@/components/report-engine/export-menu'
import { buildDashboardReport } from '@/lib/report-engine/builders/dashboard'
import { getDashboardMetrics } from '@/services/dashboard.service'
import { VoiceAssistant } from '@/components/voice/voice-assistant'
import { getSession } from '@/lib/session'

export const metadata = {
  title: 'Dashboard | Kawman ExAct',
}

const STAT_TONE = {
  won: 'text-[var(--color-success)]',
  lost: 'text-[var(--color-danger)]',
  open: 'text-[var(--color-text-main)]',
  'win-rate': 'text-[var(--color-text-main)]',
} as const

export default async function DashboardPage() {
  const session = await getSession()
  const hasDashboardAccess = ((session?.user.permissions as string[] | undefined) ?? []).includes('dashboard.view')
  if (!hasDashboardAccess) {
    return (
      <MainLayout>
        <div className="space-y-6 animate-in">
          <Suspense fallback={null}>
            <ForbiddenBanner />
          </Suspense>
          <DashboardGate />
        </div>
      </MainLayout>
    )
  }

  const metrics = await getDashboardMetrics()
  const sessionUser = session?.user as unknown as { name?: string; email?: string; organization?: { name?: string } | null } | undefined
  const exportReport = buildDashboardReport({
    metrics,
    generatedBy: sessionUser?.name ?? sessionUser?.email,
    organizationName: sessionUser?.organization?.name ?? undefined,
  })

  return (
    <MainLayout>
      <div className="space-y-6 animate-in">
        <Suspense fallback={null}>
          <ForbiddenBanner />
        </Suspense>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-[20px] sm:text-2xl font-bold text-[var(--color-text-main)] flex flex-wrap items-center gap-2 leading-tight">
              Welcome back, {metrics.userName}! <span aria-hidden="true">👋</span>
            </h1>
            <p className="text-[var(--color-text-muted)] text-sm mt-1">
              Here&apos;s what&apos;s happening in your workspace today.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ExportMenu report={exportReport} />
            <NewActionDropdown />
          </div>
        </div>

        {/* Won / lost / open valuation */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {metrics.stats.map((stat) => (
            <Link key={stat.id} href={stat.link} className="block">
              <Card className="p-5 hover:bg-[var(--color-bg-hover)] transition-colors">
                <p className="text-sm text-[var(--color-text-muted)]">{stat.label}</p>
                <p className={`text-2xl font-bold mt-1 ${STAT_TONE[stat.id]}`}>{stat.value}</p>
                <p className="text-xs text-[var(--color-text-muted)] mt-1">{stat.detail}</p>
              </Card>
            </Link>
          ))}
        </div>

        <RevenueChart data={metrics.revenueByMonth} />

        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
          <PipelineCard stages={metrics.pipeline} conversionRate={metrics.winRate} conversionTrend="of closed projects" />
          <TopProductsCard items={metrics.topProducts} />
          <LeadSourceChart sources={metrics.leadSources} total={metrics.totalProjects} />
        </div>

        <Card className="p-5">
          <h2 className="text-base font-semibold text-[var(--color-text-main)] mb-3">Needs attention</h2>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {metrics.attention.map((item) => (
              <Link key={item.id} href={item.link} className="rounded-lg border border-[var(--color-border)] p-4 hover:bg-[var(--color-bg-hover)] transition-colors">
                <p className="text-2xl font-bold text-[var(--color-text-main)]">{item.count}</p>
                <p className="text-xs text-[var(--color-text-muted)] mt-1">{item.label}</p>
              </Link>
            ))}
          </div>
        </Card>
      </div>
      <VoiceAssistant />
    </MainLayout>
  )
}
