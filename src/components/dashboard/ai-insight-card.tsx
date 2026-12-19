'use client'

import Link from 'next/link'
import { Sparkles, Flame, Clock, TrendingUp, Users, Target, Calendar, Activity, MapPin, CheckCircle, Zap } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import type { AIInsight } from '@/types/dashboard'

const ICONS = {
  flame: Flame,
  clock: Clock,
  trend: TrendingUp,
  meeting: Users,
  leads: Target,
  deals: TrendingUp,
  visits: Calendar,
  followups: Activity,
  won: Sparkles,
  deal: Target,
  checkin: CheckCircle,
  geo: MapPin,
  mom: Zap,
  lead: Target,
} as const

export function AIInsightCard({
  summary,
  insights,
}: {
  summary: { title: string; description: string }
  insights: AIInsight[]
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="text-base font-semibold">AI CRM Insights</CardTitle>
        <Link href="/ai/reports" className="text-sm text-[var(--color-primary)] hover:text-[var(--color-primary-hover)] transition-colors">
          View all
        </Link>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="rounded-lg border border-[var(--color-primary)/30] bg-[var(--color-primary)/0.07] p-3">
          <div className="flex items-start gap-3">
            <div className="h-9 w-9 shrink-0 rounded-lg bg-[var(--color-primary)/20] flex items-center justify-center">
              <Sparkles className="h-4.5 w-4.5 text-[var(--color-primary)]" />
            </div>
            <div>
              <p className="text-sm font-semibold text-[var(--color-primary)]">{summary.title}</p>
              <p className="text-sm text-[var(--color-text-muted)] mt-0.5">{summary.description}</p>
            </div>
          </div>
        </div>

        <div className="space-y-1">
          {insights.map((insight) => {
            const Icon = ICONS[insight.icon as keyof typeof ICONS] || Target
            return (
              <div key={insight.id} className="flex items-start gap-3 rounded-lg p-2 hover:bg-[var(--color-bg-hover)] transition-colors">
                <div className="h-8 w-8 shrink-0 rounded-lg bg-[var(--color-bg-hover)] flex items-center justify-center">
                  <Icon className="h-4 w-4 text-[var(--color-text-muted)]" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[var(--color-text-main)] truncate">{insight.title}</p>
                  <p className="text-xs text-[var(--color-text-muted)] truncate">{insight.description}</p>
                </div>
              </div>
            )
          })}
        </div>
      </CardContent>
    </Card>
  )
}
