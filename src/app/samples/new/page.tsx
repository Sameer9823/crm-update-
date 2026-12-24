import { MainLayout } from '@/components/layout'
import { SampleRequestNewClient } from './sample-request-new-client'

export const metadata = { title: 'New Sample Request | Kawman ExAct' }

export default function NewSampleRequestPage() {
  return (
    <MainLayout>
      <SampleRequestNewClient />
    </MainLayout>
  )
}