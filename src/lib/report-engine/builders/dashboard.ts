import type { UniversalReportDefinition } from '../types'
import type { DashboardMetrics } from '@/types/dashboard'

export function buildDashboardReport(opts: {
  metrics: DashboardMetrics
  generatedBy?: string
  organizationName?: string
}): UniversalReportDefinition {
  const m = opts.metrics

  return {
    name: 'Executive-Dashboard',
    title: 'Executive Dashboard Report',
    subtitle: `Welcome back, ${m.userName} — workspace snapshot`,
    periodLabel: `Generated ${new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })}`,
    metadata: {
      generatedAt: new Date().toISOString(),
      generatedBy: opts.generatedBy ?? m.userName,
      organizationName: opts.organizationName,
      recordCount: m.totalProjects,
    },
    metrics: m.stats.map((s) => ({ label: s.label.toUpperCase(), value: s.value, sublabel: s.detail })),
    charts: [
      {
        title: 'Won vs Lost Value',
        type: 'bar',
        data: m.revenueByMonth as unknown as Record<string, unknown>[],
        xKey: 'month',
        series: [{ key: 'won', label: 'Won' }, { key: 'lost', label: 'Lost' }],
        currencyKeys: ['won', 'lost'],
      },
      {
        title: 'Pipeline by Stage',
        type: 'bar',
        data: m.pipeline.map((s) => ({ stage: s.name, count: s.count })),
        xKey: 'stage',
        series: [{ key: 'count', label: 'Projects' }],
      },
      {
        title: 'Project Leads by Source',
        type: 'donut',
        data: m.leadSources.map((s) => ({ source: s.name, count: s.count })),
        xKey: 'source',
        series: [{ key: 'count', label: 'Project Leads' }],
      },
    ],
    tables: [
      {
        title: 'Top Products by Won Revenue',
        columns: [
          { key: 'name', header: 'Product' },
          { key: 'revenue', header: 'Revenue', align: 'right', format: 'currency' },
        ],
        rows: m.topProducts as unknown as Record<string, unknown>[],
        emptyMessage: 'No products on won projects yet.',
      },
    ],
  }
}
