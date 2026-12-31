import { notFound, redirect } from 'next/navigation'
import { MainLayout } from '@/components/layout'
import { PageHeader } from '@/components/crm/page-header'
import { Button } from '@/components/ui/button'
import { ArrowLeft } from 'lucide-react'
import Link from 'next/link'
import { QuotationFormClient } from '@/components/quotes/quotation-form-client'
import { getDealById } from '@/services/deal.service'
import { getBillingBranches, getTermsTemplates, getCompaniesForQuotation, getContactsForQuotation } from '@/services/quote.service'
import { getActiveProductOptions } from '@/services/product.service'
import { requireApiSession } from '@/lib/session'
import { PERMISSIONS } from '@/lib/permissions-data'

export const metadata = { title: 'Create Quotation | Kawman ExAct' }

export default async function NewQuotationPage({
  searchParams,
}: {
  searchParams: Promise<{ dealId?: string }>
}) {
  const params = await searchParams
  const dealId = params.dealId
  const session = await requireApiSession()
  const canCreate = (session.user.permissions as string[]).includes(PERMISSIONS['quotes.create'].name)
  if (!canCreate) return notFound()

  if (!dealId) {
    redirect('/deals')
  }

  const [deal, billingBranches, termsTemplates, products, companies, contacts] = await Promise.all([
    getDealById(dealId),
    getBillingBranches(session.user.organizationId),
    getTermsTemplates(session.user.organizationId),
    getActiveProductOptions(),
    getCompaniesForQuotation(session.user.organizationId),
    getContactsForQuotation(session.user.organizationId),
  ])

  if (!deal) return notFound()

  return (
    <MainLayout>
      <div className="max-w-5xl space-y-6">
        <PageHeader
          title="Create Quotation"
          subtitle={`Deal: ${deal.name} · ${deal.company}`}
          action={
            <Button asChild variant="outline" size="sm" className="gap-1.5">
              <Link href={`/deals/${dealId}`}>
                <ArrowLeft className="h-4 w-4" />
                Back to deal
              </Link>
            </Button>
          }
        />
        <QuotationFormClient
          deal={deal as any}
          billingBranches={(billingBranches ?? []) as any[]}
          termsTemplates={(termsTemplates ?? []) as any[]}
          products={products as any[]}
          companies={(companies ?? []) as any[]}
          contacts={(contacts ?? []) as any[]}
          dealId={dealId}
        />
      </div>
    </MainLayout>
  )
}
