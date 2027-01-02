'use client'

import Link from 'next/link'
import { TrendingUp, ChevronDown, ChevronUp } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import type { PipelineStage, PipelineSubStage } from '@/types/dashboard'
import { useState } from 'react'

export function PipelineCard({
  stages,
  conversionRate,
  conversionTrend,
}: {
  stages: PipelineStage[]
  conversionRate: string
  conversionTrend: string
}) {
  const maxCount = Math.max(1, ...stages.map((s) => s.count))
  const [expandedStage, setExpandedStage] = useState<string | null>(null)

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="text-base font-semibold">Sales Pipeline</CardTitle>
        <Link href="/deals" className="text-sm text-[var(--color-primary)] hover:text-[var(--color-primary-hover)] transition-colors">
          View all
        </Link>
      </CardHeader>
      <CardContent className="space-y-3">
        {stages.map((stage) => {
          const widthPct = Math.max((stage.count / maxCount) * 100, 14)
          const hasSubStages = stage.subStages && stage.subStages.length > 0
          const isExpanded = expandedStage === stage.id

          return (
            <div key={stage.id} className="space-y-1">
              <div
                className="relative rounded-lg h-10 flex items-center overflow-hidden bg-[var(--color-bg-hover)] border border-[var(--color-border)]"
                onClick={hasSubStages ? () => setExpandedStage(isExpanded ? null : stage.id) : undefined}
                style={{ cursor: hasSubStages ? 'pointer' : 'default' }}
              >
                <div
                  className="absolute inset-y-0 left-0 rounded-lg opacity-25"
                  style={{ width: `${Math.max((stage.count / maxCount) * 100, 14)}%`, backgroundColor: stage.color }}
                  aria-hidden="true"
                />
                <div className="relative flex w-full items-center justify-between px-3">
                  <span className="text-sm font-medium text-[var(--color-text-main)]">{stage.name}</span>
                  <div className="flex items-center gap-3">
                    <span className="text-sm text-[var(--color-text-muted)]">{stage.count}</span>
                    <span className="text-sm font-semibold text-[var(--color-text-main)]">{stage.value}</span>
                    {hasSubStages && (
                      <span className="text-[var(--color-text-muted)] transition-transform duration-200" style={{ transform: isExpanded ? 'rotate(180deg)' : 'rotate(0deg)' }}>
                        <ChevronDown className="h-4 w-4" />
                      </span>
                    )}
                  </div>
                </div>
              </div>
              {hasSubStages && isExpanded && (
                <div className="ml-4 mt-1 space-y-1 border-l-2 border-[var(--color-border)] pl-3">
                  {stage.subStages!.map((sub) => (
                    <div key={sub.name} className="flex items-center justify-between text-sm py-1">
                      <span className="text-[var(--color-text-muted)]">{sub.name}</span>
                      <span className="text-[var(--color-text-main)] font-medium">{sub.count}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )
        })}

        <div className="flex items-center justify-between pt-2 mt-2 border-t border-[var(--color-border)]">
          <span className="text-sm text-[var(--color-text-muted)]">Conversion Rate</span>
          <div className="flex items-center gap-1.5">
            <span className="text-sm font-semibold text-[var(--color-success)] flex items-center gap-1">
              {conversionRate} <TrendingUp className="h-3.5 w-3.5" />
            </span>
            <span className="text-xs text-[var(--color-text-muted)]">{conversionTrend}</span>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
