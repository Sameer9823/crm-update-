import { MainLayout } from '@/components/layout'
import { PageHeader } from '@/components/crm/page-header'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { getEmployeeProfile } from '@/services/daily-report.service'
import { getStartOfDayInKolkata } from '@/lib/date'
import { isAIConfigured } from '@/lib/ai'
import { getInitials } from '@/lib/utils'
import { requireSession } from '@/lib/session'
import { listEmployeeReports, type ReportSummary } from '@/services/ai.service'
import { EmployeeTabs } from '@/app/admin/my-team/[userId]/employee-tabs'
import { TeamDateFilter } from '@/app/admin/my-team/team-date-filter'
import { MailLink } from '@/components/ui/mail-link'

export const metadata = { title: 'My Profile | Kawman ExAct' }

function parseDateRange(sp: Record<string, string | string[] | undefined>) {
  const rawPreset = typeof sp.preset === 'string' ? sp.preset : undefined
  const rawFrom = typeof sp.from === 'string' ? sp.from : undefined
  const rawTo = typeof sp.to === 'string' ? sp.to : undefined
  if (rawPreset === 'today') {
    const d = getStartOfDayInKolkata()
    const to = new Date(d.getTime() + 86399999)
    return { from: d, to, preset: 'today' }
  }
  if (rawPreset === 'yesterday') {
    const d = getStartOfDayInKolkata(); d.setDate(d.getDate()-1)
    const to = new Date(d.getTime() + 86399999)
    return { from: d, to, preset: 'yesterday' }
  }
  if (rawPreset === 'week') {
    const to = new Date(getStartOfDayInKolkata().getTime() + 86399999)
    const from = getStartOfDayInKolkata(); from.setDate(from.getDate()-6)
    return { from, to, preset: 'week' }
  }
  if (rawPreset === 'month') {
    const to = new Date(getStartOfDayInKolkata().getTime() + 86399999)
    const from = getStartOfDayInKolkata(); from.setDate(1)
    return { from, to, preset: 'month' }
  }
  if (rawFrom || rawTo) return { from: rawFrom ? new Date(rawFrom) : undefined, to: rawTo ? new Date(rawTo) : undefined, preset: 'custom' }
  return { from: undefined, to: undefined, preset: 'week' as string }
}

export default async function MyProfilePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const session = await requireSession()
  const sp = await searchParams
  const { from, to, preset } = parseDateRange(sp)

  // Self only — no team.view_all needed; getEmployeeProfile allows self via reports.submit/team.view etc.
  const [profileResult, aiConfigured, employeeReports] = await Promise.all([
    getEmployeeProfile(session.user.id, from && to ? { from, to } : undefined),
    Promise.resolve(isAIConfigured()),
    listEmployeeReports(session.user.id).catch(() => [] as ReportSummary[]),
  ])

  if (!profileResult.success) {
    return (
      <MainLayout>
        <div className="space-y-6">
          <PageHeader title="My Profile" subtitle="Unable to load profile" />
          <Card className="p-5 bg-[var(--color-danger)]/10 border-[var(--color-danger)]/20">
            <p className="text-[var(--color-danger)]">{profileResult.error}</p>
          </Card>
        </div>
      </MainLayout>
    )
  }

  const profile = profileResult.data

  return (
    <MainLayout>
      <div className="space-y-6">
        <PageHeader title={profile.user.name ?? 'My Profile'} subtitle={<MailLink email={profile.user.email} className="text-[var(--color-text-muted)] hover:text-[var(--color-text-main)] transition-colors" />} />

        <Card className="p-5 bg-[var(--color-bg-card)] border-[var(--color-border)]">
          <div className="flex flex-wrap gap-6 items-start">
            <div className="h-14 w-14 rounded-full bg-[var(--color-primary)]/20 text-[var(--color-primary)] flex items-center justify-center text-lg font-semibold shrink-0">
              {getInitials(profile.user.name ?? profile.user.email)}
            </div>
            <div className="space-y-1">
              <p className="text-[var(--color-text-main)] font-medium">{profile.user.name ?? 'Unnamed'} <span className="text-[var(--color-text-muted)]">· {profile.user.designation ?? 'No designation'}</span></p>
              <div className="flex flex-wrap gap-2">
                <Badge variant={profile.user.status === 'ACTIVE' ? 'success' : 'neutral'}>{profile.user.status}</Badge>
                {profile.user.department && <Badge variant="neutral">{profile.user.department}</Badge>}
                {profile.user.team && <Badge variant="neutral">{profile.user.team}</Badge>}
              </div>
              <p className="text-xs text-[var(--color-text-muted)]">Last activity: {profile.user.lastLoginAt ? new Date(profile.user.lastLoginAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : 'Never'} · Joined {new Date(profile.user.createdAt).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}</p>
            </div>
            <div className="ml-auto grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
              <Stat label="Reports" value={profile.overview.totalReports} />
              <Stat label="Submitted" value={profile.overview.submittedReports} />
              <Stat label="Avg tasks" value={profile.overview.avgTasksCompleted} />
              <Stat label="Active min" value={profile.overview.avgActiveMinutes} />
            </div>
          </div>
        </Card>

        <TeamDateFilter preset={preset} from={from?.toISOString().slice(0,10)} to={to?.toISOString().slice(0,10)} />

        <EmployeeTabs profile={profile} aiConfigured={aiConfigured} employeeReports={employeeReports} />
      </div>
    </MainLayout>
  )
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return <div className="rounded-lg bg-[var(--color-bg-hover)] border border-[var(--color-border)] px-3 py-2"><p className="text-xs text-[var(--color-text-muted)]">{label}</p><p className="text-[var(--color-text-main)] font-semibold">{value}</p></div>
}
