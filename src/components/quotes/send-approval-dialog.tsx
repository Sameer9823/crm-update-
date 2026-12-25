'use client'

import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { toast } from 'sonner'
import { sendForApprovalAction } from '@/app/quotes/actions'
import { getEligibleApproversAction } from '@/app/quotes/actions'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  quotationId: string
  quotationNumber: string
  customerName: string
  onSent?: () => void
}

export function SendApprovalDialog({
  open,
  onOpenChange,
  quotationId,
  quotationNumber,
  customerName,
  onSent,
}: Props) {
  const [approverUserId, setApproverUserId] = useState<string>('')
  const [cc, setCc] = useState('')
  const [note, setNote] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [approvers, setApprovers] = useState<Array<{ id: string; name: string; email: string }>>([])
  const [approversLoading, setApproversLoading] = useState(false)

  useEffect(() => {
    if (!open) return
    setApproversLoading(true)
    getEligibleApproversAction(quotationId)
      .then((users) => {
        setApprovers(users)
        setApproversLoading(false)
      })
      .catch(() => {
        setApproversLoading(false)
      })
  }, [open, quotationId])

  async function send() {
    setLoading(true)
    setError(null)
    try {
      const ccList = cc.split(',').map((c) => c.trim()).filter(Boolean)
      const res = await sendForApprovalAction(quotationId, approverUserId, ccList, note)
      if (!res.success) {
        setError(res.error ?? 'Failed to send approval email')
        return
      }
      toast.success('Approval email sent to manager')
      onOpenChange(false)
      onSent?.()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to send approval email')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Send for approval</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-[var(--color-text-muted)]">
          Quotation {quotationNumber} - {customerName}. A secure link will be emailed to the selected approver.
        </p>
        <div className="space-y-3">
          <div>
            <label className="text-xs text-[var(--color-text-muted)] block mb-1">Approver</label>
            <Select
              value={approverUserId}
              onValueChange={setApproverUserId}
              disabled={approversLoading}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Select an approver" />
              </SelectTrigger>
              <SelectContent>
                {approversLoading ? (
                  <SelectItem disabled value="loading" className="text-[var(--color-text-muted)]">Loading approvers…</SelectItem>
                ) : approvers.length === 0 ? (
                  <SelectItem disabled value="none" className="text-[var(--color-text-muted)]">No eligible approvers found</SelectItem>
                ) : (
                  approvers.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.name} ({a.email})
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
          </div>
          <Input value={cc} onChange={(e) => setCc(e.target.value)} placeholder="CC emails (comma-separated)" type="email" />
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional)" rows={3} />
          {error && <p className="text-sm text-[var(--color-danger)]">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)} disabled={loading}>
            Cancel
          </Button>
          <Button
            size="sm"
            onClick={send}
            loading={loading}
            disabled={loading || !approverUserId.trim() || approversLoading}
          >
            Send approval
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
