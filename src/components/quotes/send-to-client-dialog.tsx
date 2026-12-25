'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { sendQuotationMailAction } from '@/app/quotes/actions'
import { toast } from 'sonner'

interface SendToClientDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  quotationId: string
  defaultTo: string
  quotationNumber: string
  customerName: string
  onSent: (toEmail: string | undefined, cc: string[], subject: string, message: string) => Promise<void>
}

export function SendToClientDialog({
  open,
  onOpenChange,
  quotationId,
  defaultTo,
  quotationNumber,
  customerName,
  onSent,
}: SendToClientDialogProps) {
  const [toEmail, setToEmail] = useState(defaultTo)
  const [cc, setCc] = useState('')
  const [subject, setSubject] = useState(`Quotation ${quotationNumber} - ${customerName}`)
  const [message, setMessage] = useState(`Please find the quotation ${quotationNumber} attached.`)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function send() {
    setLoading(true)
    setError(null)
    try {
      const ccList = cc.split(',').map((c) => c.trim()).filter(Boolean)
      await onSent(toEmail.trim() || undefined, ccList, subject, message)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to send quotation to client')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Send to client</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-[var(--color-text-muted)]">
          Send quotation {quotationNumber} ({customerName}) to the client with a PDF attachment.
        </p>
        <div className="space-y-3">
          <Input
            value={toEmail}
            onChange={(e) => setToEmail(e.target.value)}
            placeholder="To email"
            type="email"
          />
          <Input
            value={cc}
            onChange={(e) => setCc(e.target.value)}
            placeholder="CC emails (comma-separated)"
            type="email"
          />
          <Input
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Subject"
          />
          <Textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Message"
            rows={4}
          />
          {error && <p className="text-sm text-[var(--color-danger)]">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)} disabled={loading}>
            Cancel
          </Button>
          <Button size="sm" onClick={send} loading={loading} disabled={loading || !subject.trim()}>
            Send to client
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
