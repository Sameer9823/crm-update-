import { MainLayout } from '@/components/layout'
import { PageHeader } from '@/components/crm/page-header'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { getInitials } from '@/lib/utils'
import { requireSession } from '@/lib/session'
import { MailLink } from '@/components/ui/mail-link'

export const metadata = { title: 'Contact | Kawman ExAct' }

export default async function ContactDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const session = await requireSession()

  return (
    <MainLayout>
      <div className="space-y-6">
        <PageHeader title="Contact Details" subtitle={<MailLink email={session.user.email} className="text-[var(--color-text-muted)] hover:text-[var(--color-text-main)] transition-colors" />} />
        <Card className="p-5 bg-[var(--color-bg-card)] border-[var(--color-border)]">
          <p className="text-[var(--color-text-main)]">Contact ID: {id}</p>
        </Card>
      </div>
    </MainLayout>
  )
}