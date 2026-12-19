import { MainLayout } from '@/components/layout'
import { PageHeader } from '@/components/crm/page-header'
import { DeleteRowButton } from '@/components/crm/delete-row-button'
import Link from 'next/link'
import { prisma } from '@/lib/db'
import { requirePermission } from '@/lib/session'
import { revokeSessionAction } from './actions'

export const metadata = { title: 'Settings | Kawman ExAct Admin' }

export default async function AdminSettingsPage() {
  const session = await requirePermission('settings.manage')
  const sessions = await prisma.session.findMany({
    where: { userId: session.user.id },
    orderBy: { updatedAt: 'desc' },
  })

  return (
    <MainLayout>
      <div className="space-y-6 max-w-3xl">
        <PageHeader title="Settings" subtitle="Security & active sessions for your account" />

        <div className="rounded-xl border border-[var(--color-border)] overflow-hidden">
          <div className="bg-[var(--color-bg-hover)] px-4 py-2.5 text-sm font-medium text-[var(--color-text-main)]">Active sessions</div>
          <div className="divide-y divide-[var(--color-border)]">
            {sessions.map((s) => (
              <div key={s.id} className="flex items-center justify-between px-4 py-3">
                <div className="min-w-0">
                  <p className="text-sm text-[var(--color-text-main)]">{s.userAgent ?? 'Unknown device'}</p>
                  <p className="text-xs text-[var(--color-text-muted)]">
                    {s.ipAddress ?? 'Unknown IP'} · Active until {s.expiresAt.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}
                    {s.token === session.session.token && <span className="text-[var(--color-success)]"> · this device</span>}
                  </p>
                </div>
                {s.token !== session.session.token && (
                  <DeleteRowButton
                    action={revokeSessionAction.bind(null, s.id)}
                    confirmLabel="Sign this device out?"
                  />
                )}
              </div>
            ))}
            {sessions.length === 0 && <p className="text-sm text-[var(--color-text-muted)] px-4 py-6">No active sessions.</p>}
          </div>
        </div>

        <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-hover)] p-5 text-sm text-[var(--color-text-muted)]">
          More workspace settings (branding, integrations, notification preferences) are on the roadmap — organization
          profile lives at <Link href="/admin/organizations" className="text-[var(--color-primary)] hover:underline">Admin → Organization</Link> for now.
        </div>
      </div>
    </MainLayout>
  )
}
