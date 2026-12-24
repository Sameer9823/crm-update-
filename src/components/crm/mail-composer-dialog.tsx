'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { RichTextEditor } from '@/components/ui/rich-text-editor'
import { DEAL_SUB_STATUS_LABELS } from '@/lib/deal-sub-status'
import { toast } from 'sonner'

function esc(v: string) {
  return v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function fmtDate(d: Date) {
  const dd = String(d.getDate()).padStart(2, '0')
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const yyyy = d.getFullYear()
  const hh = String(d.getHours()).padStart(2, '0')
  const mi = String(d.getMinutes()).padStart(2, '0')
  return `${dd}/${mm}/${yyyy}, ${hh}:${mi}`
}

export function MailComposerDialog({
  open,
  onOpenChange,
  dealId,
  historyId,
  subStatus,
  remark,
  dealName,
  customer,
  contact,
  salesPerson,
  onSent,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  dealId: string
  historyId: string
  subStatus: string
  remark: string | null
  dealName: string
  customer: string
  contact: string
  salesPerson: string
  onSent?: () => void
}) {
  const subLabel = DEAL_SUB_STATUS_LABELS[subStatus as keyof typeof DEAL_SUB_STATUS_LABELS] ?? subStatus
  const subjectDefault = customer && customer === dealName ? `${subLabel}: ${dealName}` : `${subLabel}: ${dealName} - ${customer}`
  const bodyDefault = `<p>Hello,</p>
<p>Deal: ${esc(dealName)}</p>
<p>Customer: ${esc(customer || '-')}</p>
<p>Contact: ${esc(contact || '-')}</p>
<p>Sales person: ${esc(salesPerson || '-')}</p>
<p>Sub-status: ${esc(subLabel)}</p>
<p>Remark: ${esc(remark ?? '-')}</p>
<p>Date: ${esc(fmtDate(new Date()))}</p>`

  const [to, setTo] = useState('')
  const [cc, setCc] = useState('')
  const [subject, setSubject] = useState(subjectDefault)
  const [body, setBody] = useState(bodyDefault)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function send() {
    const ccArr = cc.split(',').map((s) => s.trim()).filter(Boolean)
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/deals/${dealId}/mail`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: [to.trim()],
          cc: ccArr,
          subject,
          html: body,
          text: body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
          historyId,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        const issues = data?.issues
        if (issues) {
          const msgs = Object.values(issues).flat().join(' ')
          setError(msgs || data?.error || 'Invalid request')
        } else {
          setError(data?.error ?? 'Failed to send mail')
        }
        return
      }
      toast.success('Mailed')
      onSent?.()
      onOpenChange(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to send mail')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Mail manager</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <Input value={to} onChange={(e) => setTo(e.target.value)} placeholder="To (manager email)" />
          <Input value={cc} onChange={(e) => setCc(e.target.value)} placeholder="CC (comma separated)" />
          <Input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject" />
          <RichTextEditor value={body} onChange={setBody} />
          {error && <p className="text-sm text-[var(--color-danger)]">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)} disabled={loading}>
            Cancel
          </Button>
          <Button size="sm" onClick={send} loading={loading} disabled={loading || !to.trim()}>
            Send
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
