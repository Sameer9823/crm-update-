'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { toast } from 'sonner'
import { sendForApprovalAction } from '@/app/quotes/actions'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  quotationId: string
  quotationNumber: string
  customerName: string
  defaultFrom?: string
  onSent?: () => void
}

export function SendApprovalDialog({
  open,
  onOpenChange,
  quotationId,
  quotationNumber,
  customerName,
  defaultFrom,
  onSent,
}: Props) {
  const [fromEmail, setFromEmail] = useState(defaultFrom ?? '')
  const [managerEmail, setManagerEmail] = useState('')
  const [note, setNote] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function send() {
    setLoading(true)
    setError(null)
    try {
      const res = await sendForApprovalAction(quotationId, managerEmail, fromEmail, note)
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
          Quotation {quotationNumber} - {customerName}. A secure link will be emailed to the manager.
        </p>
        <div className="space-y-3">
          <Input value={fromEmail} onChange={(e) => setFromEmail(e.target.value)} placeholder="From email" type="email" />
          <Input value={managerEmail} onChange={(e) => setManagerEmail(e.target.value)} placeholder="Manager email" type="email" />
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional)" rows={3} />
          {error && <p className="text-sm text-[var(--color-danger)]">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)} disabled={loading}>
            Cancel
          </Button>
          <Button size="sm" onClick={send} loading={loading} disabled={loading || !fromEmail.trim() || !managerEmail.trim()}>
            Send approval
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
