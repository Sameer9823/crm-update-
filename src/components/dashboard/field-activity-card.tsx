'use client'

import Link from 'next/link'
import { UserCheck, Users, MapPinCheck, FileText } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import type { FieldActivityMetric } from '@/types/dashboard'

const ICONS = {
  checkin: UserCheck,
  meeting: Users,
  geo: MapPinCheck,
  mom: FileText,
} as const

const COLOR: Record<FieldActivityMetric['color'], { icon: string; bg: string }> = {
  green: { icon: 'text-[var(--color-success)]', bg: 'bg-[var(--color-success-bg)]' },
  purple: { icon: 'text-[var(--color-primary)]', bg: 'bg-[var(--color-primary)/15]' },
  blue: { icon: 'text-[var(--color-info)]', bg: 'bg-[var(--color-info-bg)]' },
  orange: { icon: 'text-[var(--color-warning)]', bg: 'bg-[var(--color-warning-bg)]' },
}

export function FieldActivityCard({ metrics }: { metrics: FieldActivityMetric[] }) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="text-base font-semibold">Today&apos;s Field Activity</CardTitle>
        <Link href="/field-sales" className="text-sm text-[var(--color-primary)] hover:text-[var(--color-primary-hover)] transition-colors">
          View all
        </Link>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-2 gap-3">
          {metrics.map((metric) => {
            const Icon = ICONS[metric.icon]
            const theme = COLOR[metric.color]
            return (
              <div key={metric.id} className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-hover)] p-3">
                <div className={cn('h-8 w-8 rounded-lg flex items-center justify-center mb-2', theme.bg)}>
                  <Icon className={cn('h-4 w-4', theme.icon)} />
                </div>
                <p className="text-xl font-bold text-[var(--color-text-main)] leading-none">{metric.value}</p>
                <p className="text-xs text-[var(--color-text-muted)] mt-1">{metric.label}</p>
                <p className="text-[11px] text-[var(--color-text-muted)]/70">{metric.sublabel}</p>
              </div>
            )
          })}
        </div>
      </CardContent>
    </Card>
  )
}
