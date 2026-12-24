'use client'

import { useState } from 'react'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { SampleRequestForm } from './sample-request-form'
import { getSampleRequestPrefillAction } from '@/app/samples/actions'

interface SampleRequestDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  dealId?: string
  onSuccess?: () => void
}

export function SampleRequestDialog({ open, onOpenChange, dealId, onSuccess }: SampleRequestDialogProps) {
  const [prefill, setPrefill] = useState<any>(null)

  const load = async () => {
    if (!dealId) return
    const res = await getSampleRequestPrefillAction(dealId)
    if (res.success) setPrefill(res.data)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl p-0 overflow-hidden">
        <DialogTitle className="sr-only">Sample Request</DialogTitle>
        {open && dealId && !prefill ? (
          <div className="p-6 text-sm text-muted-foreground">Loading...</div>
        ) : open && dealId && prefill ? (
          <SampleRequestForm
            mode="create"
            prefill={prefill}
            onSuccess={() => { setPrefill(null); onSuccess?.() }}
            onClose={() => onOpenChange(false)}
          />
        ) : (
          <div className="p-6 text-sm text-muted-foreground">Select a deal to start a sample request.</div>
        )}
      </DialogContent>
    </Dialog>
  )
}