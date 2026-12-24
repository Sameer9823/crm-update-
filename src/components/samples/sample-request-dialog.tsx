'use client'

import { useEffect, useState } from 'react'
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

  useEffect(() => {
    if (!open || !dealId) { setPrefill(null); return }
    let cancelled = false
    getSampleRequestPrefillAction(dealId).then((res) => {
      if (!cancelled && res.success) setPrefill(res.data)
      else if (!cancelled) console.error(res.error)
    })
    return () => { cancelled = true }
  }, [open, dealId])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl p-0 overflow-hidden">
        <DialogTitle className="sr-only">Sample Request</DialogTitle>
        {!open ? null : !dealId ? (
          <div className="p-6 text-sm text-muted-foreground">Select a deal to start a sample request.</div>
        ) : !prefill ? (
          <div className="p-6 text-sm text-muted-foreground">Loading...</div>
        ) : (
          <SampleRequestForm
            mode="create"
            prefill={prefill}
            onSuccess={() => { setPrefill(null); onSuccess?.() }}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}