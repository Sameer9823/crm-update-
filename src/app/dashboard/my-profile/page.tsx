import { MainLayout } from '@/components/layout'
import { PageHeader } from '@/components/crm/page-header'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { isAIConfigured } from '@/lib/ai'
import { getInitials } from '@/lib/utils'
import { requireSession } from '@/lib/session'
import { listEmployeeReports, type ReportSummary } from '@/services/ai.service'
import { MailLink } from '@/components/ui/mail-link'

export const metadata = { title: 'My Profile | Kawman ExAct' }

export default async function MyProfilePage() {
  const session = await requireSession()

  const [aiConfigured, employeeReports] = await Promise.all([
    Promise.resolve(isAIConfigured()),
    listEmployeeReports(session.user.id).catch(() => [] as ReportSummary[]),
  ])

  return (
    <MainLayout>
      <div className="space-y-6">
        <PageHeader title={session.user.name ?? 'My Profile'} subtitle={<MailLink email={session.user.email} className="text-[var(--color-text-muted)] hover:text-[var(--color-text-main)] transition-colors" />} />

        <Card className="p-5 bg-[var(--color-bg-card)] border-[var(--color-border)]">
          <div className="flex flex-wrap gap-6 items-start">
            <div className="h-14 w-14 rounded-full bg-[var(--color-primary)]/20 text-[var(--color-primary)] flex items-center justify-center text-lg font-semibold shrink-0">
              {getInitials(session.user.name ?? session.user.email)}
            </div>
            <div className="space-y-1">
              <p className="text-[var(--color-text-main)] font-medium">{session.user.name ?? 'Unnamed'}</p>
              <div className="flex flex-wrap gap-2">
                <Badge variant={session.user.status === 'ACTIVE' ? 'success' : 'neutral'}>{session.user.status}</Badge>
              </div>
            </div>
          </div>
        </Card>
      </div>
    </MainLayout>
  )
}