import { notFound } from 'next/navigation'
import Link from 'next/link'
import { MainLayout } from '@/components/layout'
import { PageHeader } from '@/components/crm/page-header'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { getContactById, type ContactDetail } from '@/services/contact.service'
import { getCompanyOptions } from '@/services/company.service'
import { getOrgUserOptions, type UserOption } from '@/services/user.service'
import { requireApiSession } from '@/lib/session'
import { canManageAssignments } from '@/lib/record-scope'
import { isOk } from '@/lib/result'
import { ContactDetailForm } from './contact-detail-form'

export const metadata = { title: 'Contact | Kawman ExAct' }

export default async function ContactDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const [contact, ownersResult, companies] = await Promise.all([
    getContactById(id),
    getOrgUserOptions(),
    getCompanyOptions(),
  ])
  if (!contact) notFound()

  const owners = isOk(ownersResult) ? ownersResult.data : []
  const session = await requireApiSession()
  const canAssign = canManageAssignments(session.user)
  const currentUser: UserOption = { id: session.user.id, name: session.user.name ?? 'Me' }
  const contactDetail: ContactDetail = contact

  return (
    <MainLayout>
      <div className="space-y-6 max-w-4xl">
        <PageHeader
          title={contact.name}
          subtitle={contact.designation === '—' ? contact.company : `${contact.designation} · ${contact.company}`}
          action={
            <Button asChild variant="outline" size="sm">
              <Link href="/contacts">Back to contacts</Link>
            </Button>
          }
        />

        <div className="flex flex-wrap items-center gap-2">
          {contact.isPrimary && <Badge variant="success">Primary contact</Badge>}
          {contact.companyId && <Badge variant="neutral">Company ID: {contact.companyId}</Badge>}
        </div>

        <ContactDetailForm
          contact={contactDetail}
          owners={owners}
          canAssign={canAssign}
          currentUser={currentUser}
          companies={companies}
        />
      </div>
    </MainLayout>
  )
}