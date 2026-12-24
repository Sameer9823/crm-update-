import { MainLayout } from '@/components/layout'
import { PageHeader } from '@/components/crm/page-header'
import { getSession } from '@/lib/session'
import { PERMISSIONS } from '@/lib/permissions-data'
import { prisma } from '@/lib/db'
import { TermsTemplatesClient } from './TermsTemplatesClient'

export const metadata = { title: 'Terms Templates | Kawman ExAct' }

async function getTermsTemplates() {
  const session = await getSession()
  if (!session?.user?.organizationId) return []
  const templates = await prisma.termsTemplate.findMany({
    where: { organizationId: session.user.organizationId },
    orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
  })
  return templates.map(t => ({ ...t, lines: t.lines as string[] }))
}

export default async function TermsTemplatesPage() {
  const session = await getSession()
  const templates = await getTermsTemplates()
  const permissionList = (session?.user?.permissions as string[] | undefined) ?? []
  const canManage = permissionList.includes(PERMISSIONS['organizations.update'].name)

  return (
    <MainLayout>
      <div className="space-y-6">
        <PageHeader
          title="Terms Templates"
          subtitle="Manage terms and conditions templates for quotations"
        />
        <TermsTemplatesClient templates={templates} canManage={canManage} />
      </div>
    </MainLayout>
  )
}