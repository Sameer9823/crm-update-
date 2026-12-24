'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { DEAL_SUB_STATUSES, DEAL_SUB_STATUS_LABELS, requiresRemark, type DealSubStatus } from '@/lib/deal-sub-status'
import { changeDealSubStatusAction } from '@/app/deals/actions'
import { toast } from 'sonner'

export function DealSubStatusDialog({
  open,
  onOpenChange,
  dealId,
  current,
  onDone,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  dealId: string
  current?: DealSubStatus | null
  onDone?: () => void
}) {
  const [subStatus, setSubStatus] = useState<DealSubStatus>(current ?? 'REACHED')
  const [remark, setRemark] = useState('')
  const [loading, setLoading] = useState(false)

  async function submit() {
    setLoading(true)
    try {
      const res = await changeDealSubStatusAction({ dealId, subStatus, remark: remark.trim() || undefined })
      if (!res.success) {
        toast.error(res.error ?? 'Failed to update sub-status')
        return
      }
      toast.success('Sub-status updated')
      onOpenChange(false)
      onDone?.()
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Change In Process sub-status</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <Select value={subStatus} onValueChange={(v) => setSubStatus(v as DealSubStatus)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {DEAL_SUB_STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {DEAL_SUB_STATUS_LABELS[s]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {requiresRemark(subStatus) && (
            <Textarea
              value={remark}
              onChange={(e) => setRemark(e.target.value)}
              placeholder="Remark (required)"
              rows={3}
            />
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)} disabled={loading}>
            Cancel
          </Button>
          <Button size="sm" onClick={submit} loading={loading} disabled={loading || (requiresRemark(subStatus) && !remark.trim())}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
