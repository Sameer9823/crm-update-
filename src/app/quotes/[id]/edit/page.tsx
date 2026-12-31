import { notFound } from 'next/navigation'
import { MainLayout } from '@/components/layout'
import { PageHeader } from '@/components/crm/page-header'
import { Button } from '@/components/ui/button'
import { ArrowLeft } from 'lucide-react'
import Link from 'next/link'
import { QuotationFormClient } from '@/components/quotes/quotation-form-client'
import { getQuotationById } from '@/services/quote.service'
import { getDealById } from '@/services/deal.service'
import { getBillingBranches, getTermsTemplates, getCompaniesForQuotation, getContactsForQuotation } from '@/services/quote.service'
import { getActiveProductOptions } from '@/services/product.service'
import { requireApiSession } from '@/lib/session'
import { prisma } from '@/lib/db'
import { getStateNameFromGstin } from '@/lib/gstin-state'
import { PERMISSIONS } from '@/lib/permissions-data'
import { ownerScopeWhere } from '@/lib/record-scope-helpers'

export const metadata = { title: 'Edit Quotation | Kawman ExAct' }

export default async function EditQuotationPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const session = await requireApiSession()
  const canUpdate = (session.user.permissions as string[]).includes(PERMISSIONS['quotes.update'].name)
  if (!canUpdate) return notFound()

  const [quotation, billingBranches, termsTemplates, products, companies, contacts] = await Promise.all([
    getQuotationById(id, {
      organizationId: session.user.organizationId,
      id: session.user.id,
      roles: (session.user.roles as string[]) ?? [],
    }),
    getBillingBranches(session.user.organizationId),
    getTermsTemplates(session.user.organizationId),
    getActiveProductOptions(),
    getCompaniesForQuotation(session.user.organizationId),
    getContactsForQuotation(session.user.organizationId),
  ])

  if (!quotation) return notFound()

  const dealData = await getDealById(quotation.dealId)
  if (!dealData) return notFound()

  const initialData = {
    dealId: quotation.dealId,
    companyId: quotation.companyId ?? undefined,
    contactId: quotation.contactId ?? undefined,
    customerName: quotation.customerName,
    customerLocation: quotation.customerLocation ?? undefined,
    customerGstin: quotation.customerGstin ?? undefined,
    customerAddress: quotation.customerAddress ?? undefined,
    customerState: quotation.customerState ?? undefined,
    contactName: quotation.contactName ?? undefined,
    contactEmail: quotation.contactEmail ?? undefined,
    contactPhone: quotation.contactPhone ?? undefined,
    salespersonName: quotation.salespersonName,
    quotationDate: quotation.quotationDate,
    validityDate: quotation.validityDate,
    deliveryDate: quotation.deliveryDate ?? undefined,
    contractType: quotation.contractType ?? undefined,
    freightLabel: quotation.freightLabel ?? undefined,
    billingBranchId: quotation.billingBranchId ?? undefined,
    termsTemplateId: quotation.termsTemplateId ?? undefined,
    items: (quotation.items ?? []).map((item: any) => ({
      id: item.id,
      productId: item.productId ?? undefined,
      productName: item.productName,
      hsnCode: item.hsnCode ?? undefined,
      quantity: item.quantity,
      unit: item.unit,
      unitPrice: item.unitPrice,
      gstRate: item.gstRate,
    })),
    termsSnapshot: quotation.termsSnapshot ?? undefined,
    // Delivery address choice
    deliveryAddressType: quotation.deliveryAddressType ?? undefined,
    delivery: {
      country: quotation.deliveryCountry ?? undefined,
      address: quotation.deliveryAddress ?? undefined,
      city: quotation.deliveryCity ?? undefined,
      state: quotation.deliveryState ?? undefined,
      pinCode: quotation.deliveryPinCode ?? undefined,
    },
    deliveryRecipientName: quotation.deliveryRecipientName ?? undefined,
    deliveryRecipientPhone: quotation.deliveryRecipientPhone ?? undefined,
  }

  return (
    <MainLayout>
      <div className="max-w-5xl space-y-6">
        <PageHeader
          title="Edit Quotation"
          subtitle={`${quotation.customerName} · ${quotation.quotationNumber}`}
          action={
            <Button asChild variant="outline" size="sm" className="gap-1.5">
              <Link href={`/quotes/${id}`}>
                <ArrowLeft className="h-4 w-4" />
                Back to quotation
              </Link>
            </Button>
          }
        />
        <QuotationFormClient
          deal={dealData as any}
          billingBranches={(billingBranches ?? []) as any[]}
          termsTemplates={(termsTemplates ?? []) as any[]}
          products={products as any[]}
          companies={(companies ?? []) as any[]}
          contacts={(contacts ?? []) as any[]}
          dealId={quotation.dealId}
          quotationId={id}
          initialData={initialData}
        />
      </div>
    </MainLayout>
  )
}
