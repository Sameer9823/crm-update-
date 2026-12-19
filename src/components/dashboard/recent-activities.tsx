'use client'

import Link from 'next/link'
import { UserCheck, Users, FileText, Target, Handshake } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import type { RecentActivity } from '@/types/dashboard'

const ICONS = {
  checkin: UserCheck,
  meeting: Users,
  mom: FileText,
  lead: Target,
  deal: Handshake,
} as const

const COLOR: Record<RecentActivity['color'], { icon: string; bg: string }> = {
  green: { icon: 'text-[var(--color-success)]', bg: 'bg-[var(--color-success-bg)]' },
  purple: { icon: 'text-[var(--color-primary)]', bg: 'bg-[var(--color-primary)/15]' },
  orange: { icon: 'text-[var(--color-warning)]', bg: 'bg-[var(--color-warning-bg)]' },
  blue: { icon: 'text-[var(--color-info)]', bg: 'bg-[var(--color-info-bg)]' },
  pink: { icon: 'text-[var(--color-danger)]', bg: 'bg-[var(--color-danger-bg)]' },
}

export function RecentActivities({ items }: { items: RecentActivity[] }) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="text-base font-semibold">Recent Activities</CardTitle>
        <Link href="/admin/activity" className="text-sm text-[var(--color-primary)] hover:text-[var(--color-primary-hover)] transition-colors">
          View all
        </Link>
      </CardHeader>
      <CardContent className="space-y-1">
        {items.map((item) => {
          const Icon = ICONS[item.icon]
          const theme = COLOR[item.color]
          return (
            <div key={item.id} className="flex items-center gap-3 rounded-lg p-2 hover:bg-[var(--color-bg-hover)] transition-colors">
              <div className={cn('h-8 w-8 shrink-0 rounded-lg flex items-center justify-center', theme.bg)}>
                <Icon className={cn('h-4 w-4', theme.icon)} />
              </div>
              <p className="text-sm text-[var(--color-text-main)]/75 flex-1 min-w-0 truncate">{item.description}</p>
              <span className="text-xs text-[var(--color-text-muted)] whitespace-nowrap">{item.timeLabel}</span>
            </div>
          )
        })}
      </CardContent>
    </Card>
  )
}
