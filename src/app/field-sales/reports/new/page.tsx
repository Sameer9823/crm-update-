import { MainLayout } from '@/components/layout'
import { PageHeader } from '@/components/crm/page-header'
import { getFieldVisits } from '@/services/field-visit.service'
import { isAIConfigured } from '@/lib/ai'
import { requireApiSession } from '@/lib/session'
import { VisitReportForm } from '../report-form'

export const metadata = { title: 'New Field Report | Kawman ExAct' }

export default async function NewVisitReportPage() {
  const session = await requireApiSession()
  const [visits, aiConfigured] = await Promise.all([getFieldVisits(), Promise.resolve(isAIConfigured())])

  // Show most recent 80 visits for the picker — enough for a rep's active pipeline
  const pickerVisits = visits.slice(0, 80).map((v) => ({
    id: v.id,
    title: v.title,
    company: v.company,
    scheduledAt: v.scheduledAt,
  }))

  return (
    <MainLayout>
      <div className="space-y-6 max-w-3xl">
        <PageHeader
          title="New Field Report"
          subtitle="Write what was discussed on site — this powers the AI sales summary."
        />
        <VisitReportForm visits={pickerVisits} aiConfigured={aiConfigured} dailyReportExists={false} />
      </div>
    </MainLayout>
  )
}
