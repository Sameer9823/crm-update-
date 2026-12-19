import { notFound } from 'next/navigation'
import Link from 'next/link'
import { MainLayout } from '@/components/layout'
import { PageHeader } from '@/components/crm/page-header'
import { IntroductionMailForm } from './introduction-mail-form'
import { getDealById } from '@/services/deal.service'
import { getContactOptions } from '@/services/contact.service'
import { getCompanyOptions } from '@/services/company.service'
import { isOk } from '@/lib/result'

export const metadata = { title: 'Send Introduction Mail | Kawman ExAct' }

export default async function IntroductionStagePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const [deal, contactsResult, companiesResult] = await Promise.all([
    getDealById(id),
    getContactOptions(),
    getCompanyOptions(),
  ])
  if (!deal) notFound()
  const contacts = isOk(contactsResult) ? contactsResult.data : []
  const companies = isOk(companiesResult) ? companiesResult.data : []

  // Find the company ID for the deal's company to filter contacts
  const dealCompanyId = deal.companyId
  const dealCompanyName = deal.company

  return (
    <MainLayout>
      <div className="space-y-6 max-w-4xl">
        <PageHeader
          title="Send Introduction Mail"
          subtitle="Notify the customer contact through email, with relevant product documents attached."
          breadcrumb={['OPPORTUNITIES', 'INTRODUCTION STAGE']}
        />

        <IntroductionMailForm 
          deal={deal} 
          contacts={contacts} 
          companies={companies}
          dealCompanyId={dealCompanyId}
          dealCompanyName={dealCompanyName}
        />
      </div>
    </MainLayout>
  )
}