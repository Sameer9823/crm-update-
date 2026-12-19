import { MainLayout } from '@/components/layout'
import { PageHeader } from '@/components/crm/page-header'
import { Card } from '@/components/ui/card'
import { Search, Bell, SunMoon, LayoutDashboard, Keyboard } from 'lucide-react'

export const metadata = { title: 'Help | Kawman ExAct' }

export default function HelpPage() {
  return (
    <MainLayout>
      <div className="space-y-6 max-w-3xl">
        <PageHeader title="Help" subtitle="Shortcuts and how to use the workspace" />
        <div className="grid gap-4">
          <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)] p-5">
            <h3 className="text-sm font-semibold text-[var(--color-text-main)] flex items-center gap-2"><Keyboard className="h-4 w-4 text-[var(--color-text-muted)]" /> Keyboard</h3>
            <ul className="mt-3 space-y-1.5 text-sm text-[var(--color-text-muted)]">
              <li><kbd className="rounded border border-[var(--color-border)] bg-[var(--color-bg-hover)] px-1.5 py-0.5 text-xs">⌘K</kbd> / <kbd className="rounded border border-[var(--color-border)] bg-[var(--color-bg-hover)] px-1.5 py-0.5 text-xs">Ctrl+K</kbd> — Open global search (leads, companies, contacts, deals, files)</li>
              <li><kbd className="rounded border border-[var(--color-border)] bg-[var(--color-bg-hover)] px-1.5 py-0.5 text-xs">Esc</kbd> — Close search / drawer</li>
            </ul>
          </Card>
          <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)] p-5">
            <h3 className="text-sm font-semibold text-[var(--color-text-main)] flex items-center gap-2"><Search className="h-4 w-4 text-[var(--color-text-muted)]" /> Search</h3>
            <p className="mt-2 text-sm text-[var(--color-text-muted)]">Click the search bar or press <kbd className="rounded border border-[var(--color-border)] bg-[var(--color-bg-hover)] px-1.5 py-0.5 text-xs">⌘K</kbd> anywhere. Type at least 2 characters — results are org-scoped and grouped by type. Arrow keys + Enter to jump.</p>
          </Card>
          <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)] p-5">
            <h3 className="text-sm font-semibold text-[var(--color-text-main)] flex items-center gap-2"><Bell className="h-4 w-4 text-[var(--color-text-muted)]" /> Notifications</h3>
            <p className="mt-2 text-sm text-[var(--color-text-muted)]">Bell icon shows unread count (refreshes every 60s). Open the menu to see the latest 6, click an item to mark it read, or open <a href="/notifications" className="text-[var(--color-primary)] hover:underline">View all notifications</a> for the full history.</p>
          </Card>
          <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)] p-5">
            <h3 className="text-sm font-semibold text-[var(--color-text-main)] flex items-center gap-2"><SunMoon className="h-4 w-4 text-[var(--color-text-muted)]" /> Theme</h3>
            <p className="mt-2 text-sm text-[var(--color-text-muted)]">Use the 3-way toggle (Light / Dark / System) in the header. Choice is persisted and drives the <code className="text-[var(--color-primary)]">next-themes</code> provider. The canvas is dark-first, so Light mostly affects the <code className="text-[var(--color-text-muted)]">html</code> class for future design-token work.</p>
          </Card>
          <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)] p-5">
            <h3 className="text-sm font-semibold text-[var(--color-text-main)] flex items-center gap-2"><LayoutDashboard className="h-4 w-4 text-[var(--color-text-muted)]" /> More</h3>
            <ul className="mt-2 space-y-1 text-sm text-[var(--color-text-muted)]">
              <li>Sidebar collapse is on desktop (panel icon). On mobile use the hamburger.</li>
              <li>Account menu → Profile / Settings / Sign out.</li>
            </ul>
          </Card>
        </div>
      </div>
    </MainLayout>
  )
}
