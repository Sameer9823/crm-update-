'use client'

import { Users, DollarSign, MapPin, Bell, Trophy, ArrowUp, ArrowDown, ExternalLink } from 'lucide-react'
import Link from 'next/link'
import { cn } from '@/lib/utils'
import { Card } from '@/components/ui/card'
import { Sparkline } from './sparkline'
import type { KpiMetric } from '@/types/dashboard'

const ICONS = {
  leads: Users,
  deals: DollarSign,
  visits: MapPin,
  followups: Bell,
  won: Trophy,
} as const

const THEME: Record<KpiMetric['icon'], { icon: string; iconBg: string; spark: string }> = {
  leads: { icon: 'text-[var(--color-primary)]', iconBg: 'bg-[var(--color-primary)/15]', spark: 'var(--color-primary)' },
  deals: { icon: 'text-[var(--color-info)]', iconBg: 'bg-[var(--color-info-bg)]', spark: 'var(--color-info)' },
  visits: { icon: 'text-[var(--color-success)]', iconBg: 'bg-[var(--color-success-bg)]', spark: 'var(--color-success)' },
  followups: { icon: 'text-[var(--color-warning)]', iconBg: 'bg-[var(--color-warning-bg)]', spark: 'var(--color-warning)' },
  won: { icon: 'text-[var(--color-primary)]', iconBg: 'bg-[var(--color-primary)/15]', spark: 'var(--color-primary)' },
}

export function KpiCard({ kpi }: { kpi: KpiMetric }) {
  const Icon = ICONS[kpi.icon]
  const theme = THEME[kpi.icon]
  const hasLink = !!kpi.link

  const renderContent = () => (
    <>
      <div className="flex items-start justify-between">
        <div className={cn('h-11 w-11 rounded-xl flex items-center justify-center', theme.iconBg)}>
          <Icon className={cn('h-5 w-5', theme.icon)} />
        </div>
        {hasLink && (
          <ExternalLink className="h-4 w-4 text-[var(--color-text-muted)] opacity-0 group-hover:opacity-100 transition-opacity" />
        )}
      </div>
      <div className="mt-3">
        <p className="text-sm text-[var(--color-text-muted)]">{kpi.label}</p>
        <p className="text-2xl font-bold text-[var(--color-text-main)] mt-0.5">{kpi.value}</p>
      </div>
      <div className="flex items-center gap-1 mt-1.5">
        {kpi.trendDirection === 'up' ? (
          <ArrowUp className="h-3.5 w-3.5 text-[var(--color-success)]" />
        ) : (
          <ArrowDown className="h-3.5 w-3.5 text-[var(--color-danger)]" />
        )}
        <span
          className={cn(
            'text-xs font-medium',
            kpi.trendDirection === 'up' ? 'text-[var(--color-success)]' : 'text-[var(--color-danger)]'
          )}
        >
          {kpi.trendLabel}
        </span>
      </div>
      <div className="mt-3 -mb-1">
        <Sparkline data={kpi.sparkline} color={theme.spark} />
      </div>
    </>
  )

  if (hasLink && kpi.link) {
    return (
      <Link href={kpi.link} className="group block">
        <Card className="p-5 hover:bg-[var(--color-bg-hover)] transition-colors">{renderContent()}</Card>
      </Link>
    )
  }

  return (
    <Card className="p-5">{renderContent()}</Card>
  )
}
