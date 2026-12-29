'use client'

import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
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
  lastManagerEmail?: string
  onSent?: () => void
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function SendApprovalDialog({
  open,
  onOpenChange,
  quotationId,
  quotationNumber,
  customerName,
  lastManagerEmail,
  onSent,
}: Props) {
  const [managerEmail, setManagerEmail] = useState('')
  const [cc, setCc] = useState('')
  const [note, setNote] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [toError, setToError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setManagerEmail(lastManagerEmail ?? '')
    setCc('')
    setNote('')
    setError(null)
    setToError(null)
  }, [open, lastManagerEmail])

  function validateTo(value: string) {
    if (!value.trim()) {
      setToError('To is required.')
      return false
    }
    if (!EMAIL_RE.test(value.trim())) {
      setToError('Enter a valid email address.')
      return false
    }
    setToError(null)
    return true
  }

  async function send() {
    if (!validateTo(managerEmail)) return
    setLoading(true)
    setError(null)
    try {
      const res = await sendForApprovalAction(quotationId, managerEmail.trim(), cc.trim() || undefined, note)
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

  const canSend = managerEmail.trim() !== '' && EMAIL_RE.test(managerEmail.trim()) && !loading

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
            <label className="text-xs text-[var(--color-text-muted)] block mb-1">To (manager email)</label>
            <Input
              type="email"
              value={managerEmail}
              onChange={(e) => {
                setManagerEmail(e.target.value)
                if (toError) validateTo(e.target.value)
              }}
              onBlur={() => validateTo(managerEmail)}
              placeholder="manager@example.com"
              required
            />
            {toError && <p className="text-xs text-[var(--color-danger)] mt-1">{toError}</p>}
          </div>
          <div>
            <label className="text-xs text-[var(--color-text-muted)] block mb-1">CC</label>
            <Input
              type="text"
              value={cc}
              onChange={(e) => setCc(e.target.value)}
              placeholder="cc1@example.com, cc2@example.com"
            />
          </div>
          <div>
            <label className="text-xs text-[var(--color-text-muted)] block mb-1">Note</label>
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional)" rows={3} />
          </div>
          {error && <p className="text-sm text-[var(--color-danger)]">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)} disabled={loading}>
            Cancel
          </Button>
          <Button size="sm" onClick={send} loading={loading} disabled={!canSend}>
            Send approval
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}