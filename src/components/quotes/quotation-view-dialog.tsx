'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { X } from 'lucide-react'
import { QuotationDocument } from '@/components/quotes/quotation-document'
import { getQuotationByIdAction } from '@/app/quotes/actions'
import { sendQuotationMailAction } from '@/app/quotes/actions'
import { SendToClientDialog } from '@/components/quotes/send-to-client-dialog'
import { toast } from 'sonner'

interface QuotationViewDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  quotationId: string
}

export function QuotationViewDialog({ open, onOpenChange, quotationId }: QuotationViewDialogProps) {
  const router = useRouter()
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [clientSendOpen, setClientSendOpen] = useState(false)

  useEffect(() => {
    if (!open) {
      setData(null)
      setError(null)
      setLoading(false)
      setClientSendOpen(false)
      return
    }
    setLoading(true)
    setError(null)
    void getQuotationByIdAction(quotationId)
      .then((quotation) => {
        if (!quotation) {
          setError('Quotation not found or not accessible')
          setLoading(false)
          return
        }
        setData(quotation)
        setLoading(false)
      })
      .catch(() => {
        setError('Failed to load quotation')
        setLoading(false)
      })
  }, [open, quotationId])

  const isApproved = data?.status === 'APPROVED'
  const canEdit = !isApproved && Boolean(data?.status)

  const handlePdf = () => {
    if (!data) return
    window.open(`/api/quotes/${data.id}/pdf`, '_blank')
  }

  const handleClientSend = async (toEmail: string | undefined, cc: string[], subject: string, message: string) => {
    const res = await sendQuotationMailAction(data.id, toEmail, cc, subject, message)
    if (res.success) {
      toast.success(`Quotation ${data.quotationNumber} sent to client`)
      setClientSendOpen(false)
      setData(null)
      onOpenChange(false)
    } else {
      toast.error(res.error ?? 'Failed to send quotation to client')
    }
  }

  const handleEdit = () => {
    if (!data) return
    router.push(`/quotes/new?dealId=${encodeURIComponent(data.dealId)}&quotationId=${encodeURIComponent(data.id)}`)
    onOpenChange(false)
  }

  if (!open) return null

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl max-h-[90vh] overflow-hidden flex flex-col">
        <DialogHeader className="mb-2">
          <div className="flex items-center justify-between w-full">
            <div>
              <DialogTitle className="text-lg font-bold text-[var(--color-primary)] uppercase tracking-tighter">QUOTATION</DialogTitle>
              <p className="text-sm text-[var(--color-text-muted)]">{data?.quotationNumber ?? ''}</p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => onOpenChange(false)}
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </DialogHeader>
        <div className="flex-1 overflow-y-auto p-4 md:p-6 min-h-0">
          {loading && (
            <div className="flex h-full items-center justify-center">
              <p className="text-sm text-[var(--color-text-muted)]">Loading quotation…</p>
            </div>
          )}
          {error && (
            <div className="flex h-full items-center justify-center text-center p-6">
              <p className="text-sm text-[var(--color-danger)]">{error}</p>
            </div>
          )}
          {data && !loading && !error && (
            <QuotationDocument quotation={data} />
          )}
        </div>
        <DialogFooter className="pt-4 border-t border-[var(--color-border)] gap-2">
          {canEdit && (
            <Button type="button" size="sm" onClick={handleEdit} disabled={loading}>
              Edit
            </Button>
          )}
          <Button type="button" size="sm" variant="outline" onClick={handlePdf} disabled={loading || !data}>
            Download PDF
          </Button>
          {isApproved && (
            <Button type="button" size="sm" onClick={() => setClientSendOpen(true)} disabled={loading || !data || !data.contactEmail}>
              Send to client
            </Button>
          )}
          <Button type="button" size="sm" variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
        {isApproved && data && (
          <SendToClientDialog
            open={clientSendOpen}
            onOpenChange={setClientSendOpen}
            quotationId={data.id}
            defaultTo={data.contactEmail ?? ''}
            quotationNumber={data.quotationNumber}
            customerName={data.customerName}
            onSent={handleClientSend}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
