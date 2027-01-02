import { MainLayout } from '@/components/layout'
import { requirePermission } from '@/lib/session'
import { PageHeader } from '@/components/crm/page-header'
import { ProductList } from './product-list'
import { ProductForm } from './product-form'
import { ImportDialog } from './import-dialog'
import { downloadTemplateAction } from './actions'

export const metadata = { title: 'Product Catalog | Kawman ExAct' }

export default async function ProductsPage() {
  await requirePermission('products.view')

  const template = await downloadTemplateAction()
  const csvBlob = new Blob([template.csv], { type: 'text/csv' })
  const templateUrl = URL.createObjectURL(csvBlob)

  return (
    <MainLayout>
      <div className="space-y-6">
        <PageHeader
          title="Product Catalog"
          subtitle="Product names and generic names"
          action={
            <a
              href={templateUrl}
              download="products-template.csv"
              className="inline-flex items-center gap-1.5 text-sm text-[var(--color-text-muted)] hover:text-[var(--color-text-main)] transition-colors"
            >
              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
              Download Template
            </a>
          }
        />
        <ProductList />
      </div>
    </MainLayout>
  )
}