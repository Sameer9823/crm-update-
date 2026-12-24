'use client'

import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { RichTextEditor } from '@/components/ui/rich-text-editor'
import { getDealSubStatusHistoryAction } from '@/app/deals/actions'
import { DEAL_SUB_STATUS_LABELS, type DealSubStatus } from '@/lib/deal-sub-status'
import { toast } from 'sonner'

export function ViewRemarksDialog({
  open,
  onOpenChange,
  dealId,
  onMail,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  dealId: string
  onMail: (historyId: string, subStatus: DealSubStatus, remark: string | null) => void
}) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [history, setHistory] = useState<any[]>([])

  useEffect(() => {
    if (!open) return
    setLoading(true)
    setError(null)
    getDealSubStatusHistoryAction(dealId)
      .then((res) => {
        if (!res.success) setError(res.error ?? 'Failed to load')
        else setHistory(res.history ?? [])
      })
      .catch(() => setError('Failed to load'))
      .finally(() => setLoading(false))
  }, [open, dealId])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>View remarks</DialogTitle>
        </DialogHeader>
        {loading && <p className="text-sm text-[var(--color-text-muted)]">Loading…</p>}
        {error && <p className="text-sm text-[var(--color-danger)]">{error}</p>}
        {!loading && !error && history.length === 0 && (
          <p className="text-sm text-[var(--color-text-muted)]">No remarks yet.</p>
        )}
        {!loading && !error && history.length > 0 && (
          <div className="space-y-3 max-h-[60vh] overflow-auto">
            {history.map((h) => (
              <div key={h.id} className="border border-[var(--color-border)] rounded p-3 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold">{DEAL_SUB_STATUS_LABELS[h.subStatus as DealSubStatus] ?? h.subStatus}</span>
                  <button
                    type="button"
                    className="text-[var(--color-primary)]"
                    onClick={() => onMail(h.id, h.subStatus, h.remark)}
                    aria-label="Mail manager"
                  >
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 5L2 7"/></svg>
                  </button>
                </div>
                {h.remark && <p className="text-sm">{h.remark}</p>}
                <p className="text-xs text-[var(--color-text-muted)]">
                  {h.userName ?? 'Unknown'} · {new Date(h.createdAt).toLocaleString()}
                </p>
                <p className="text-xs text-[var(--color-text-muted)]">
                  {h.mailSentAt ? `Mailed to ${h.mailTo} at ${new Date(h.mailSentAt).toLocaleString()}` : 'Not mailed'}
                </p>
              </div>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
