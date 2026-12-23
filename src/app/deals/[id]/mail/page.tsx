import { notFound } from 'next/navigation'
import { MainLayout } from '@/components/layout'
import { PageHeader } from '@/components/crm/page-header'
import { MailForm } from './mail-form'
import { getDealById } from '@/services/deal.service'
import { requirePermission } from '@/lib/session'
import { PERMISSIONS } from '@/lib/permissions-data'

export const metadata = { title: 'Send Mail | Kawman ExAct' }

export default async function MailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const session = await requirePermission(PERMISSIONS['deals.update'].name)

  const deal = await getDealById(id)
  if (!deal) notFound()

  if (deal.organizationId !== session.user.organizationId) notFound()

  return (
    <MainLayout>
      <div className="space-y-6 max-w-3xl">
        <PageHeader
          title="Send Mail"
          subtitle={`To: ${deal.company} · ${deal.name}`}
        />
        <MailForm deal={deal} />
      </div>
    </MainLayout>
  )
}