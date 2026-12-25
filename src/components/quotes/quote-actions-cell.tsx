'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Mail } from 'lucide-react'
import { SendApprovalDialog } from '@/components/quotes/send-approval-dialog'
import { QuotationViewDialog } from '@/components/quotes/quotation-view-dialog'

export function QuoteActionsCell({
  quotation,
  onSent,
}: {
  quotation: { id: string; quotationNumber: string; customerName: string; totalAmount?: unknown; status?: string }
  onSent?: () => void
}) {
  const [viewOpen, setViewOpen] = useState(false)
  const [sendOpen, setSendOpen] = useState(false)

  const canSend = quotation.status === 'REQUESTED' || quotation.status === 'DRAFT'

  return (
    <>
      <div className="flex items-center justify-center gap-1">
        <Button
          size="sm"
          variant="outline"
          title="View quotation"
          aria-label="View quotation"
          onClick={() => setViewOpen(true)}
        >
          View
        </Button>
        {canSend && (
          <Button
            size="sm"
            variant="ghost"
            title="Send for manager approval"
            aria-label="Send for approval"
            onClick={() => setSendOpen(true)}
          >
            <Mail className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>
      <QuotationViewDialog
        open={viewOpen}
        onOpenChange={setViewOpen}
        quotationId={quotation.id}
      />
      <SendApprovalDialog
        open={sendOpen}
        onOpenChange={setSendOpen}
        quotationId={quotation.id}
        quotationNumber={quotation.quotationNumber}
        customerName={quotation.customerName}
        onSent={onSent}
      />
    </>
  )
}
