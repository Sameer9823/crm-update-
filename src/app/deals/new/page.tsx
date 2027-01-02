import { MainLayout } from '@/components/layout'
import { getActiveProductOptions } from '@/services/product.service'
import { productOptionLabel } from '@/types/sales'
import { PageHeader } from '@/components/crm/page-header'
import { getOrgUserOptions } from '@/services/user.service'
import { getCompanyOptions } from '@/services/company.service'
import DealForm from './deal-form'
import { isOk } from '@/lib/result'
import { requireApiSession } from '@/lib/session'
import { canManageAssignments } from '@/lib/record-scope'
import type { UserOption } from '@/services/user.service'

export const metadata = { title: 'New Project | Kawman ExAct' }

export default async function NewDealPage() {
  const [ownersResult, companyOptions] = await Promise.all([
    getOrgUserOptions(),
    getCompanyOptions(),
  ])
  const owners = isOk(ownersResult) ? ownersResult.data : []
  const session = await requireApiSession()
  const canAssign = canManageAssignments(session.user)
  const currentUser: UserOption = { id: session.user.id, name: session.user.name ?? 'Me' }
  // Include IDs so the form can sync location/contacts for existing companies.
  const companies = companyOptions.map((c) => ({ id: c.id, name: c.name, city: c.city, address: c.address, state: c.state, country: c.country, pinCode: c.pinCode }))
  const catalog = await getActiveProductOptions()
  const productNames = catalog.map((p) => productOptionLabel(p))
  const genericNames = Object.fromEntries(catalog.map((p) => [productOptionLabel(p), p.genericName ?? '']))
  return (
    <MainLayout>
      <div className="space-y-3 max-w-5xl">
        <PageHeader title="New Project" subtitle="Add an opportunity to your pipeline" />
        <DealForm owners={owners} canAssign={canAssign} currentUser={currentUser} companies={companies} productNames={productNames} genericNames={genericNames} />
      </div>
    </MainLayout>
  )
}
