import Link from 'next/link'
import { ShieldAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'

export function DashboardGate() {
  return (
    <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--color-warning)]/10 border border-[var(--color-warning)]/20 mb-5">
        <ShieldAlert className="h-7 w-7 text-[var(--color-warning)]" />
      </div>
      <h2 className="text-xl font-semibold text-[var(--color-text-main)]">Dashboard access restricted</h2>
      <p className="mt-2 max-w-md text-sm leading-6 text-[var(--color-text-muted)]">
        You don&apos;t have access to dashboards. Dashboards are available to <span className="font-medium text-[var(--color-text-main)]">Admin</span> and{' '}
        <span className="font-medium text-[var(--color-text-main)]">Super Admin</span> only. Please contact your admin to request
        access.
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <Button asChild variant="outline" className="border-[var(--color-border)] bg-[var(--color-bg-card)] text-[var(--color-text-main)] hover:bg-[var(--color-bg-hover)]">
          <Link href="/deals?view=leads">Go to Project Leads</Link>
        </Button>
        <Button asChild className="bg-[var(--color-primary)] hover:bg-[var(--color-primary-hover)] text-[var(--color-text-on-primary)]">
          <Link href="/files/my-files">Go to My Files</Link>
        </Button>
      </div>
      <p className="mt-4 text-xs text-[var(--color-text-muted)]">If you believe this is a mistake, ask your admin to grant you the <span className="font-mono text-[var(--color-text-muted)]">dashboard.view</span> permission.</p>
    </div>
  )
}
