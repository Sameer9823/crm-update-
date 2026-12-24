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
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open || !dealId) { setPrefill(null); setError(null); return }
    let cancelled = false
    setError(null)
    getSampleRequestPrefillAction(dealId).then((res) => {
      if (cancelled) return
      if (res.success) setPrefill(res.data)
      else setError(res.error ?? 'Failed to load sample request form')
    })
    return () => { cancelled = true }
  }, [open, dealId])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl p-0 overflow-hidden">
        <DialogTitle className="sr-only">Sample Request</DialogTitle>
        {!open ? null : !dealId ? (
          <div className="p-6 text-sm text-muted-foreground">Select a deal to start a sample request.</div>
        ) : error ? (
          <div className="p-6 text-sm text-red-600">{error}</div>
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