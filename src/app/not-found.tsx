import Link from 'next/link'
import { SearchX, LayoutDashboard } from 'lucide-react'
import { Button } from '@/components/ui/button'

export default function NotFound() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center p-6">
      <div className="max-w-md w-full text-center space-y-4">
        <div className="h-14 w-14 rounded-2xl bg-[var(--color-bg-hover)] border border-[var(--color-border)] flex items-center justify-center mx-auto">
          <SearchX className="h-6 w-6 text-[var(--color-text-muted)]" />
        </div>
        <div>
          <h2 className="text-lg font-semibold text-[var(--color-text-main)]">Page not found</h2>
          <p className="text-sm text-[var(--color-text-muted)] mt-1">
            The page you&apos;re looking for doesn&apos;t exist or was moved.
          </p>
        </div>
        <Button asChild className="gap-1.5">
          <Link href="/dashboard" className="inline-flex items-center gap-1.5">
            <LayoutDashboard className="h-3.5 w-3.5" />
            Go to dashboard
          </Link>
        </Button>
      </div>
    </div>
  )
}
