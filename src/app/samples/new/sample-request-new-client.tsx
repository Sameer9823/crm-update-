'use client'

import { useEffect, useState } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import { SampleRequestForm } from '@/components/samples/sample-request-form'
import { getSampleRequestPrefillAction } from '@/app/samples/actions'

export function SampleRequestNewClient() {
  const params = useSearchParams()
  const router = useRouter()
  const dealId = params.get('dealId') ?? ''
  const [prefill, setPrefill] = useState<any>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!dealId) {
      setError('A deal is required (add ?dealId=<id>).')
      return
    }
    getSampleRequestPrefillAction(dealId).then((res) => {
      if (res.success) setPrefill(res.data)
      else setError(res.error ?? 'Failed to load form')
    })
  }, [dealId])

  if (error) {
    return <div className="p-6 text-sm text-red-600">{error}</div>
  }

  if (!prefill) return <div className="p-6 text-sm text-muted-foreground">Loading...</div>

  return (
    <div className="p-6">
      <SampleRequestForm
        mode="create"
        prefill={prefill}
        onSuccess={() => router.push('/samples')}
        onClose={() => router.push('/samples')}
      />
    </div>
  )
}