import { notFound } from 'next/navigation'
import { MainLayout } from '@/components/layout'
import { PageHeader } from '@/components/crm/page-header'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { getSalesDocument } from '@/services/sales-document.service'
import { requireApiSession } from '@/lib/session'
import { PERMISSIONS } from '@/lib/permissions-data'
import { formatCurrency } from '@/lib/utils'
import { Plus, FileText, FileCode, ArrowRight, ExternalLink, Download, Mail, Edit, Trash2 } from 'lucide-react'
import Link from 'next/link'
import { prisma } from '@/lib/db'
import { updateSalesDocumentAction, cancelSalesDocumentAction, sendSalesDocumentMailAction, getSalesDocumentAction } from '@/app/orders/actions'
import { SalesDocumentViewClient } from './sales-document-view-client'

export const metadata = { title: 'Sales Document | Kawman ExAct' }

export default async function SalesDocumentViewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const session = await requireApiSession()

  const doc = await getSalesDocument(id)
  if (!doc) notFound()

  if (doc.organizationId !== session.user.organizationId) notFound()

  const deal = await prisma.deal.findFirst({
    where: { id: doc.dealId, organizationId: session.user.organizationId },
    select: { id: true, name: true, stage: true, value: true },
  })

  if (!deal) notFound()

  return (
    <MainLayout>
      <SalesDocumentViewClient
        document={doc}
        deal={deal}
        canUpdate={(session.user.permissions as string[]).includes(PERMISSIONS['orders.update'].name)}
        canCancel={(session.user.permissions as string[]).includes(PERMISSIONS['orders.cancel'].name)}
        canSendMail={(session.user.permissions as string[]).includes(PERMISSIONS['orders.create'].name)}
      />
    </MainLayout>
  )
}