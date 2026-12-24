import { notFound } from 'next/navigation'
import Link from 'next/link'
import { MainLayout } from '@/components/layout'
import { PageHeader } from '@/components/crm/page-header'
import { IntroductionMailForm } from './introduction-mail-form'
import { getDealById } from '@/services/deal.service'
import { getContactOptions } from '@/services/contact.service'
import { getCompanyOptions } from '@/services/company.service'

export const metadata = { title: 'Send Introduction Mail | Kawman ExAct' }

export default async function IntroductionStagePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const [deal, contacts, companies] = await Promise.all([
    getDealById(id),
    getContactOptions(),
    getCompanyOptions(),
  ])
  if (!deal) notFound()

  // Filter contacts to only include those with valid email for the contact selector
  const contactsWithEmail = contacts.filter((c): c is { id: string; name: string; email: string; companyId: string | null } => c.email != null)

  // Find the company ID for the deal's company to filter contacts
  const dealCompanyId = deal.companyId
  const dealCompanyName = deal.company

  return (
    <MainLayout>
      <div className="space-y-6 max-w-4xl">
        <PageHeader
          title="Send Introduction Mail"
          subtitle="Notify the customer contact through email, with relevant product documents attached."
        />

        <IntroductionMailForm 
          deal={deal} 
          contacts={contactsWithEmail} 
          companies={companies}
          dealCompanyId={dealCompanyId}
          dealCompanyName={dealCompanyName}
        />
      </div>
    </MainLayout>
  )
}