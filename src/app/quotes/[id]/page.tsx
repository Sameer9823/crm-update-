import { notFound } from 'next/navigation'
import { MainLayout } from '@/components/layout'
import { QuotationViewClient } from './quotation-view-client'
import { getQuotationByIdAction } from '@/app/quotes/actions'
import { prisma } from '@/lib/db'
import { requireApiSession } from '@/lib/session'
import { PERMISSIONS } from '@/lib/permissions-data'

export const metadata = { title: 'Quotation | Kawman ExAct' }

interface QuotationViewPageProps {
  params: Promise<{ id: string }>
}

export default async function QuotationViewPage({ params }: QuotationViewPageProps) {
  const { id } = await params
  const session = await requireApiSession()

  const quotation = await getQuotationByIdAction(id)
  if (!quotation) notFound()

  if (quotation.organizationId !== session.user.organizationId) notFound()

  const deal = await prisma.deal.findFirst({
    where: { id: quotation.dealId, organizationId: session.user.organizationId },
    select: { id: true, name: true, stage: true, value: true, projectId: true },
  })

  if (!deal) notFound()

  const plainDeal = {
    id: deal.id,
    name: deal.name,
    stage: deal.stage,
    value: deal.value ? Number(deal.value) : deal.value,
    projectId: deal.projectId,
  }

  return (
    <MainLayout>
      <QuotationViewClient quotation={quotation} deal={plainDeal} />
    </MainLayout>
  )
}