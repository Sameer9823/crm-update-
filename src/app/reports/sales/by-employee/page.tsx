import { MainLayout } from '@/components/layout'
import { PageHeader } from '@/components/crm/page-header'
import { ExportMenu } from '@/components/report-engine/export-menu'
import { ProductSalesByEmployeeView } from '@/components/reports/product-sales-by-employee-view'
import { buildProductSalesReport } from '@/lib/report-engine/builders/product-sales'
import {
  getProductSalesByEmployee,
  PRODUCT_SALES_DEFAULT_WINDOW_DAYS,
  type ProductSalesByEmployeeRow,
} from '@/services/crm-reports.service'
import { getSession } from '@/lib/session'

export const metadata = { title: 'Product Sales by Employee | Kawman ExAct' }

const MS_PER_DAY = 24 * 60 * 60 * 1000

function first(v: string | string[] | undefined): string | undefined {
  const value = Array.isArray(v) ? v[0] : v
  const trimmed = value?.trim()
  return trimmed ? trimmed : undefined
}

/** A `YYYY-MM-DD` day starts at midnight IST, whatever timezone the server runs in (UTC on Vercel). */
function parseDay(value: string | undefined): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const d = new Date(`${value}T00:00:00+05:30`)
  return Number.isNaN(d.getTime()) ? null : d
}

function isoDay(d: Date): string {
  return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
}

function dayLabel(d: Date): string {
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })
}

export default async function ProductSalesByEmployeePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const [params, session] = await Promise.all([searchParams, getSession()])
  const permissions = ((session?.user.permissions as string[] | undefined) ?? [])
  // Cost, profit and margin are commercially sensitive. `reports.view_all` is
  // the existing permission that gates team-wide visibility — there is no
  // dedicated `reports.view_cost` in lib/permissions-data.ts and this report
  // deliberately does not invent one.
  const canViewCost = permissions.includes('reports.view_all')

  const fromParam = first(params.from)
  const toParam = first(params.to)
  const parsedFrom = parseDay(fromParam)
  const parsedTo = parseDay(toParam)

  const to = parsedTo ?? parseDay(isoDay(new Date()))!
  const from = parsedFrom ?? new Date(to.getTime() - PRODUCT_SALES_DEFAULT_WINDOW_DAYS * MS_PER_DAY)

  // The service window is half-open ([from, to)) and the picked `to` day is inclusive.
  const result = await getProductSalesByEmployee({ from, to: new Date(to.getTime() + MS_PER_DAY) })

  // Everything passed to a client component reaches the browser, so blank cost figures here, not just in the UI.
  const hideCost = <T extends ProductSalesByEmployeeRow>(row: T): T => ({ ...row, cost: 0, profit: 0, margin: null })
  const data = canViewCost
    ? result
    : {
        rows: result.rows.map(hideCost),
        employeeTotals: result.employeeTotals.map(hideCost),
        productTotals: result.productTotals.map(hideCost),
        grandTotal: hideCost(result.grandTotal),
      }
  const periodLabel = `${dayLabel(from)} – ${dayLabel(to)}`

  const sessionUser = session?.user as unknown as
    | { name?: string; email?: string; organization?: { name?: string } | null }
    | undefined
  const exportReport = buildProductSalesReport({
    data,
    generatedBy: sessionUser?.name ?? sessionUser?.email,
    organizationName: sessionUser?.organization?.name ?? undefined,
    periodLabel,
    canViewCost,
  })

  return (
    <MainLayout>
      <div className="space-y-6">
        <PageHeader
          title="Product Sales by Employee"
          subtitle="Which employee sold which product, and how much margin it earned — won deals only"
          action={<ExportMenu report={exportReport} />}
        />
        <ProductSalesByEmployeeView
          data={data}
          canViewCost={canViewCost}
          from={isoDay(from)}
          to={isoDay(to)}
        />
      </div>
    </MainLayout>
  )
}