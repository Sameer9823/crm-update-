'use client'

import { useMemo, useState, useTransition, useCallback, useEffect, useRef } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Building2, Calendar, Search, AlertCircle, Mail } from 'lucide-react'
import { cn, formatCurrency } from '@/lib/utils'
import type { Deal, DealStage, DealPriority } from '@/types/crm'
import { toast } from 'sonner'
import { changeDealStageAction, deleteDealAction } from '@/app/deals/actions'
import { getDefaultSubStatus } from '@/lib/deal-pipeline'
import { DeleteRowButton } from '@/components/crm/delete-row-button'
import { DealRowActions } from '@/components/crm/deal-row-actions'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { DEAL_PIPELINE_STAGES, LOST_REASONS } from '@/lib/deal-pipeline'

const PRIORITY_COLOR: Record<DealPriority, string> = {
  LOW: 'text-[var(--color-text-muted)] border-[var(--color-border)]',
  MEDIUM: 'text-[var(--color-warning)] border-[var(--color-warning)]/30',
  HIGH: 'text-[var(--color-danger)] border-[var(--color-danger)]/30',
}

const FUNNEL_STAGES = DEAL_PIPELINE_STAGES.filter((s) => s.isFunnel)

export function DealsKanban({ deals: initialDeals }: { deals: Deal[] }) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  const [deals, setDeals] = useState(initialDeals)
  const [prevInitialDeals, setPrevInitialDeals] = useState(initialDeals)
  if (prevInitialDeals !== initialDeals) {
    setPrevInitialDeals(initialDeals)
    setDeals(initialDeals)
  }

  const [draggedId, setDraggedId] = useState<string | null>(null)
  const [dragOverStage, setDragOverStage] = useState<string | null>(null)
  const [, startTransition] = useTransition()
  const [lostReasonOpen, setLostReasonOpen] = useState(false)
  const [pendingDropStage, setPendingDropStage] = useState<{ dealId: string; stage: string } | null>(null)
  const [lostReason, setLostReason] = useState('')

  const hasActiveFilters = Boolean(searchParams.get('q')?.trim())
  const [query, setQuery] = useState(searchParams.get('q') ?? '')
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [, startSearchTransition] = useTransition()

  const updateSearch = useCallback(
    (value: string) => {
      const next = new URLSearchParams(searchParams.toString())
      if (value) next.set('q', value)
      else next.delete('q')
      startSearchTransition(() => {
        router.push(`${pathname}?${next.toString()}`)
      })
    },
    [pathname, router, searchParams]
  )

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => {
      if (query !== (searchParams.get('q') ?? '')) updateSearch(query)
    }, 350)
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
  }, [query])

  const byStage = useMemo(() => {
    const map = new Map<string, Deal[]>()
    for (const stage of DEAL_PIPELINE_STAGES) map.set(stage.id, [])
    for (const deal of deals) {
      const stageKey = deal.stage as string
      const arr = map.get(stageKey)
      if (arr) arr.push(deal)
    }
    return map
  }, [deals])

  function handleDrop(stage: string) {
    if (!draggedId) return

    if (stage === 'LOST') {
      setPendingDropStage({ dealId: draggedId, stage })
      setLostReasonOpen(true)
      setDraggedId(null)
      setDragOverStage(null)
      return
    }

    const dealId = draggedId
    const previousStage = deals.find((d) => d.id === dealId)?.stage as string
    setDraggedId(null)
    setDragOverStage(null)

    if (previousStage && previousStage !== stage) {
      startTransition(async () => {
        try {
          const result = await changeDealStageAction({ dealId, stage: stage as never, subStatus: stage === 'IN_PROCESS' ? getDefaultSubStatus() : undefined })
          if (result.success) {
            setDeals((prev) => prev.map((deal) => (deal.id === dealId ? { ...deal, stage: stage as DealStage } : deal)))
          } else {
            toast.error(result.error ?? 'Cannot move to this stage')
            setDeals((prev) => prev.map((deal) => (deal.id === dealId ? { ...deal, stage: previousStage as DealStage } : deal)))
          }
        } catch {
          setDeals((prev) =>
            prev.map((deal) => (deal.id === dealId ? { ...deal, stage: previousStage as DealStage } : deal))
          )
        }
      })
    }
  }

  function handleLostConfirm() {
    if (!pendingDropStage) return
    const { dealId, stage } = pendingDropStage
    const previousStage = deals.find((d) => d.id === dealId)?.stage as string
    setLostReasonOpen(false)
    setPendingDropStage(null)

    startTransition(async () => {
      try {
        const result = await changeDealStageAction({ dealId, stage: stage as never, subStatus: stage === 'IN_PROCESS' ? getDefaultSubStatus() : undefined, reason: lostReason })
        if (result.success) {
          setDeals((prev) =>
            prev.map((deal) => (deal.id === dealId ? { ...deal, stage: stage as DealStage } : deal))
          )
        } else {
          setDeals((prev) =>
            prev.map((deal) => (deal.id === dealId ? { ...deal, stage: previousStage as DealStage } : deal))
          )
        }
      } catch {
        setDeals((prev) =>
          prev.map((deal) => (deal.id === dealId ? { ...deal, stage: previousStage as DealStage } : deal))
        )
      }
    })
  }

  return (
    <div className="space-y-4">
      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--color-text-muted)]" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search projects by name, company, contact, project ID..."
          className="h-9 w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-input)] pl-9 pr-3 text-sm text-[var(--color-text-main)] placeholder:[var(--color-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--color-ring)]"
        />
      </div>

      <div className="space-y-3">
        <div className="relative mb-4">
          <div
            className="absolute inset-0 rounded-lg pointer-events-none"
            style={{
              background: 'linear-gradient(90deg, #ef444420 0%, #f9731620 14%, #eab30820 28%, #22c55e20 42%, #3b82f620 57%, #1e40af20 71%, #8b5cf620 85%)',
            }}
          />
          <div className="relative h-2 rounded-full bg-[var(--color-border)] overflow-hidden">
            <div className="absolute inset-0 flex">
              {FUNNEL_STAGES.map((stage) => {
                const pct = 100 / FUNNEL_STAGES.length
                return (
                  <div
                    key={stage.id}
                    className="h-full border-r border-[var(--color-border)]"
                    style={{ width: `${pct}%` }}
                  />
                )
              })}
            </div>
          </div>
        </div>

        <div className="flex gap-3 overflow-x-auto pb-1 scroll-smooth snap-x snap-mandatory [-webkit-overflow-scrolling:touch]">
          {DEAL_PIPELINE_STAGES.map((stage) => {
            const stageDeals = byStage.get(stage.id) ?? []
            const stageTotal = stageDeals.reduce((sum, d) => sum + d.value, 0)
            const isDragOver = dragOverStage === stage.id
            const isLostStage = !stage.isFunnel

            return (
              <div
                key={stage.id}
                onDragOver={(event) => {
                  event.preventDefault()
                  setDragOverStage(stage.id)
                }}
                onDragLeave={() => setDragOverStage((current) => (current === stage.id ? null : current))}
                onDrop={() => handleDrop(stage.id)}
                className={cn(
                  'shrink-0 w-72 rounded-xl border bg-[var(--color-bg-hover)] transition-all',
                  isDragOver
                    ? 'border-[var(--color-primary)]/50 bg-[var(--color-primary)]/[0.04] scale-[1.02]'
                    : isLostStage
                      ? 'border-[var(--color-danger)]/20 bg-[var(--color-danger)]/[0.02]'
                      : 'border-[var(--color-border)]',
                    isLostStage && 'border-[var(--color-danger)]/30'
                )}
              >
                <div
                  className="px-3 py-3 border-b flex items-center justify-between"
                  style={{
                    borderColor: 'var(--color-border)',
                    backgroundColor: isLostStage ? 'rgba(239,68,68,0.1)' : 'transparent',
                  }}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{ backgroundColor: stage.color }}
                    />
                    <span className="text-sm font-semibold text-[var(--color-text-main)]">{stage.label}</span>
                    <span className="text-xs text-[var(--color-text-muted)]">({stageDeals.length})</span>
                  </div>
                  
                  {stageTotal > 0 && (
                    <span className="text-xs font-medium text-[var(--color-text-muted)]">{formatCurrency(stageTotal)}</span>
                  )}
                </div>

                <div className="px-3 pt-2 pb-1">
                  <p className="text-[10px] text-[var(--color-text-muted)] leading-tight">{stage.description}</p>
                </div>

                <div className="p-2 space-y-2 min-h-[120px]">
                  {stageDeals.map((deal) => (
                    <div
                      key={deal.id}
                      draggable
                      onDragStart={() => setDraggedId(deal.id)}
                      onDragEnd={() => {
                        setDraggedId(null)
                        setDragOverStage(null)
                      }}
                      className={cn(
                        'rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-card)] p-3 cursor-grab active:cursor-grabbing transition-opacity group relative',
                        draggedId === deal.id && 'opacity-40'
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          href={`/deals/${deal.id}`}
                          className="text-sm font-medium text-[var(--color-text-main)] leading-snug hover:text-[var(--color-primary)] transition-colors line-clamp-1"
                        >
                          {deal.name}
                        </Link>
                        <div className="flex items-center gap-1">
                          {deal.stage === 'NEW' && (
                            <Link
                              href={`/deals/${deal.id}/introduction`}
                              className="h-7 w-7 text-[var(--color-text-muted)] hover:text-[var(--color-primary)] hover:bg-[var(--color-primary)/10] rounded-lg flex items-center justify-center transition-colors shrink-0"
                              title="Send introduction mail"
                            >
                              <Mail className="h-4 w-4" />
                            </Link>
                          )}
                          <DealRowActions
                            deal={{
                              id: deal.id,
                              name: deal.name,
                               stage: deal.stage,
                               email: deal.email,
                               inProcessSubStatus: deal.inProcessSubStatus,
                            }}
                            canEdit
                            canDelete
                            canReassign
                            canCreateSample
                            onStageChange={async (dealId, stage, subStatus, reason) => {
                              const result = await changeDealStageAction({ dealId, stage: stage as never, subStatus, reason })
                              if (result.success) {
                                setDeals((prev) => prev.map((d) => (d.id === dealId ? { ...d, stage: stage as DealStage } : d)))
                              }
                              return result
                            }}
                            onDelete={async (dealId) => {
                              const result = await deleteDealAction(dealId)
                              if (result.success) {
                                setDeals((prev) => prev.filter((d) => d.id !== dealId))
                              }
                            }}
                          />
                        </div>
                      </div>

                      <p className="text-xs text-[var(--color-text-muted)] flex items-center gap-1 mt-1.5">
                        <Building2 className="h-3 w-3" />
                        <span className="truncate">{deal.company}</span>
                      </p>
                      <p className="mt-1 font-mono text-[10px] text-[var(--color-text-muted)]">{deal.projectId != null ? `PRJ-${String(deal.projectId).padStart(6, '0')}` : '—'}</p>

                      <div className="flex items-center justify-between mt-3">
                        <span className="text-sm font-semibold text-[var(--color-text-main)]">{formatCurrency(deal.value)}</span>
                        <span
                          className={cn('text-[10px] rounded-full border px-1.5 py-0.5', PRIORITY_COLOR[deal.priority])}
                        >
                          {deal.priority}
                        </span>
                      </div>

                      <div className="flex items-center justify-between mt-2.5">
                        <span className="text-xs text-[var(--color-text-muted)] flex items-center gap-1">
                          <Calendar className="h-3 w-3" /> {deal.expectedClose || 'No date'}
                        </span>
                        <div
                          className="h-5 w-5 rounded-full flex items-center justify-center text-[9px] font-medium"
                          style={{
                            backgroundColor: deal.stage === 'LOST' ? 'rgba(107,114,128,0.3)' : `${stage.color}20`,
                            color: deal.stage === 'LOST' ? '#9ca3af' : '#a78fea',
                          }}
                          title={deal.owner}
                        >
                          {deal.ownerInitials}
                        </div>
                      </div>

                      <div className="mt-2 h-1 rounded-full bg-[var(--color-border)] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${deal.probability}%`,
                            backgroundColor: stage.color,
                          }}
                        />
                      </div>

                      {deal.stage === 'WON' && deal.paymentStatus && (
                        <div className="mt-1.5 flex items-center gap-1.5">
                          <span
                            className={cn(
                              'text-[10px] rounded-full border px-1.5 py-0.5',
                              deal.paymentStatus === 'PAID'
                                ? 'text-[var(--color-success)] border-[var(--color-success)]/30'
                                : deal.paymentStatus === 'PARTIALLY_PAID'
                                  ? 'text-[var(--color-warning)] border-[var(--color-warning)]/30'
                                  : 'text-[var(--color-danger)] border-[var(--color-danger)]/30'
                            )}
                          >
                            {deal.paymentStatus.replace('_', ' ')}
                          </span>
                        </div>
                      )}
                    </div>
                  ))}
                  {stageDeals.length === 0 && (
                    <div className="text-xs text-[var(--color-text-muted)] text-center py-6 border border-dashed border-[var(--color-border)] rounded-lg">
                      No projects in this stage
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      <Dialog open={lostReasonOpen} onOpenChange={setLostReasonOpen}>
        <DialogContent className="bg-[var(--color-bg-card)] border-[var(--color-border)]">
          <DialogHeader>
            <DialogTitle>Mark as Lost — {pendingDropStage ? deals.find((d) => d.id === pendingDropStage.dealId)?.name : ''}</DialogTitle>
            <DialogDescription>
              Please provide a reason for losing this opportunity. This will be recorded for future reference.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <label className="text-sm text-[var(--color-text-muted)] flex items-center gap-2">
              <AlertCircle className="h-4 w-4 text-[var(--color-warning)]" />
              Lost Reason
            </label>
            <select
              value={lostReason}
              onChange={(e) => setLostReason(e.target.value)}
              className="w-full h-9 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-input)] px-3 text-sm text-[var(--color-text-main)] focus:outline-none focus:ring-2 focus:ring-[var(--color-ring)]"
            >
              <option value="">Select a reason...</option>
              {LOST_REASONS.map((reason) => (
                <option key={reason} value={reason}>{reason}</option>
              ))}
              {lostReason === 'Other' && (
                <option value="Other">Other</option>
              )}
            </select>
            {lostReason === 'Other' && (
              <textarea
                placeholder="Describe the reason..."
                value={lostReason}
                onChange={(e) => setLostReason(e.target.value)}
                rows={3}
                className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-input)] px-3 py-2 text-sm text-[var(--color-text-main)] placeholder:[var(--color-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--color-ring)] resize-none"
              />
            )}
          </div>
          <DialogFooter>
            <Button variant="ghost" size="sm" onClick={() => { setLostReasonOpen(false); setPendingDropStage(null); setLostReason('') }}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={handleLostConfirm}
              disabled={!lostReason.trim() && lostReason !== 'Other'}
            >
              Confirm Lost
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {deals.length === 0 && (
        <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-hover)] px-4 py-10 text-center">
          {hasActiveFilters ? (
            <span className="text-sm text-[var(--color-text-muted)]">No projects match your search.</span>
          ) : (
            <span className="flex flex-col items-center gap-3">
              <span className="text-sm text-[var(--color-text-muted)]">No projects yet.</span>
              <Link
                href="/deals/new"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-3 py-1.5 text-xs font-medium text-[var(--color-text-on-primary)] hover:bg-[var(--color-primary-hover)] transition-colors"
              >
                Create your first project
              </Link>
            </span>
          )}
        </div>
      )}
    </div>
  )
}