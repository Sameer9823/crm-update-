import { MainLayout } from '@/components/layout'
import { PageHeader } from '@/components/crm/page-header'
import { Card } from '@/components/ui/card'
import Link from 'next/link'
import { User, Shield, ChevronRight } from 'lucide-react'

export const metadata = { title: 'Settings | Kawman ExAct' }

export default function SettingsPage() {
  return (
    <MainLayout>
      <div className="space-y-6 max-w-3xl">
        <PageHeader title="Settings" subtitle="Manage your workspace preferences" />
        <div className="grid gap-3">
          <Link href="/settings/profile" className="block">
            <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)] p-4 hover:bg-[var(--color-bg-hover)] hover:border-[var(--color-border-strong)] transition-colors group">
              <div className="flex items-center gap-3">
                <div className="h-9 w-9 rounded-lg bg-[var(--color-primary)]/15 border border-[var(--color-primary)]/20 flex items-center justify-center">
                  <User className="h-4 w-4 text-[var(--color-primary)]" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-[var(--color-text-main)]">My Profile</p>
                  <p className="text-xs text-[var(--color-text-muted)]">Name, email, phone, avatar and password</p>
                </div>
                <ChevronRight className="h-4 w-4 text-[var(--color-text-muted)] group-hover:text-[var(--color-text-main)] transition-colors" />
              </div>
            </Card>
          </Link>
          <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)] p-4 opacity-60">
            <div className="flex items-center gap-3">
              <div className="h-9 w-9 rounded-lg bg-[var(--color-bg-hover)] border border-[var(--color-border)] flex items-center justify-center">
                <Shield className="h-4 w-4 text-[var(--color-text-muted)]" />
              </div>
              <div>
                <p className="text-sm font-medium text-[var(--color-text-main)]">Workspace Settings</p>
                <p className="text-xs text-[var(--color-text-muted)]">Admin-only — manage organization, users and roles in <Link href="/admin/settings" className="text-[var(--color-primary)] hover:underline">Admin → System Settings</Link></p>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </MainLayout>
  )
}
