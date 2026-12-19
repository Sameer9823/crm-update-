import { notFound } from 'next/navigation'
import Link from 'next/link'
import { MainLayout } from '@/components/layout'
import { PageHeader } from '@/components/crm/page-header'
import { IntroductionMailForm } from './introduction-mail-form'
import { getDealById } from '@/services/deal.service'
import { isOk } from '@/lib/result'

export const metadata = { title: 'Send Introduction Mail | Kawman ExAct' }

export default async function IntroductionStagePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const deal = await getDealById(id)
  if (!deal) notFound()

  return (
    <MainLayout>
      <div className="space-y-6 max-w-4xl">
        <PageHeader
          title="Send Introduction Mail"
          subtitle="Notify the customer contact through email, with relevant product documents attached."
          breadcrumb={['OPPORTUNITIES', 'INTRODUCTION STAGE']}
        />

        <IntroductionMailForm deal={deal} />
      </div>
    </MainLayout>
  )
}