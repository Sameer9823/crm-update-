import { Suspense } from 'react'
import { MainLayout } from '@/components/layout'
import { SampleRequestNewClient } from './sample-request-new-client'

export const metadata = { title: 'New Sample Request | Kawman ExAct' }

export default function NewSampleRequestPage() {
  return (
    <MainLayout>
      <Suspense fallback={<div className="p-6 text-sm text-muted-foreground">Loading...</div>}>
        <SampleRequestNewClient />
      </Suspense>
    </MainLayout>
  )
}