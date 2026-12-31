import Link from 'next/link'
import { Plus } from 'lucide-react'
import { MainLayout } from '@/components/layout'
import { PageHeader } from '@/components/crm/page-header'
import { CompaniesTable } from '@/components/crm/companies-table'
import { ContactsTable } from '@/components/crm/contacts-table'
import { getCompaniesPage, type CompanySortKey } from '@/services/company.service'
import { getContactsPage, type ContactSortKey } from '@/services/contact.service'
import { CustomerImportTrigger } from './import-dialog'

export const metadata = { title: 'Customers | Kawman ExAct' }

const COMPANY_SORT_KEYS: CompanySortKey[] = ['name', 'employees', 'revenue', 'createdAt']
const CONTACT_SORT_KEYS: ContactSortKey[] = ['name', 'lastActivityAt', 'createdAt']

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const params = await searchParams
  const view = first(params.view) === 'contacts' ? 'contacts' : 'companies'
  const search = first(params.q)
  const sortParam = first(params.sort)
  const dirParam = first(params.dir)
  const sortDir = dirParam === 'asc' ? 'asc' : dirParam === 'desc' ? 'desc' : undefined
  const pageParam = Number(first(params.page))
  const page = Number.isFinite(pageParam) && pageParam > 0 ? pageParam : undefined

  if (view === 'contacts') {
    const sortKey = CONTACT_SORT_KEYS.includes(sortParam as ContactSortKey) ? (sortParam as ContactSortKey) : undefined
    const result = await getContactsPage({ search, sortKey, sortDir, page })
    return (
      <MainLayout>
        <div className="space-y-6">
          <PageHeader
            title="Customers"
            subtitle={`${result.total} contacts`}
            action={
              <div className="flex flex-wrap items-center gap-2">
                <Link href="/customers?view=companies" className="rounded-lg border border-[var(--color-border)] px-3 py-1.5 text-sm text-[var(--color-text-muted)] hover:bg-[var(--color-bg-hover)]">
                  Companies
                </Link>
                <Link href="/customers?view=contacts" className="rounded-lg bg-[var(--color-primary)] px-3 py-1.5 text-sm text-[var(--color-text-on-primary)]">
                  Contacts
                </Link>
                <Link href="/companies/new" className="inline-flex items-center gap-1 rounded-lg border border-[var(--color-border)] px-3 py-1.5 text-sm text-[var(--color-text-main)] hover:bg-[var(--color-bg-hover)]">
                  <Plus className="h-4 w-4" />
                  New Company
                </Link>
                <Link href="/contacts/new" className="inline-flex items-center gap-1 rounded-lg bg-[var(--color-primary)] px-3 py-1.5 text-sm text-[var(--color-text-on-primary)]">
                  <Plus className="h-4 w-4" />
                  New Contact
                </Link>
                <CustomerImportTrigger />
              </div>
            }
          />
          <ContactsTable result={result} detailBase="/contacts" />
        </div>
      </MainLayout>
    )
  }

  const statusParam = first(params.status)
  const status = statusParam === 'ACTIVE' || statusParam === 'INACTIVE' ? statusParam : undefined
  const sortKey = COMPANY_SORT_KEYS.includes(sortParam as CompanySortKey) ? (sortParam as CompanySortKey) : undefined
  const result = await getCompaniesPage({ search, status, sortKey, sortDir, page })

  return (
    <MainLayout>
      <div className="space-y-6">
        <PageHeader
          title="Customers"
          subtitle={`${result.total} companies`}
          action={
            <div className="flex flex-wrap items-center gap-2">
              <Link href="/customers?view=companies" className="rounded-lg bg-[var(--color-primary)] px-3 py-1.5 text-sm text-[var(--color-text-on-primary)]">
                Companies
              </Link>
              <Link href="/customers?view=contacts" className="rounded-lg border border-[var(--color-border)] px-3 py-1.5 text-sm text-[var(--color-text-muted)] hover:bg-[var(--color-bg-hover)]">
                Contacts
              </Link>
              <Link href="/companies/new" className="inline-flex items-center gap-1 rounded-lg border border-[var(--color-border)] px-3 py-1.5 text-sm text-[var(--color-text-main)] hover:bg-[var(--color-bg-hover)]">
                <Plus className="h-4 w-4" />
                New Company
              </Link>
<Link href="/contacts/new" className="inline-flex items-center gap-1 rounded-lg bg-[var(--color-primary)] px-3 py-1.5 text-sm text-[var(--color-text-on-primary)]">
                  <Plus className="h-4 w-4" />
                  New Contact
                </Link>
                <CustomerImportTrigger />
              </div>
            }
          />
          <CompaniesTable result={result} detailBase="/companies" newHref="/companies/new" />
      </div>
    </MainLayout>
  )
}