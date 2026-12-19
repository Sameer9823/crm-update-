'use client'

import { useState, useTransition, type ReactNode } from 'react'
import {
  FileText,
  Hash,
  Layers,
  Wallet,
  CheckCircle2,
  Clock,
} from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { formatCurrency } from '@/lib/utils'
import type { ProductBreakdownRow, SalesKpis, SalesPageData, SalespersonBreakdownRow } from '@/types/sales'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Button } from '@/components/ui/button'
import { deleteSaleAction } from '@/app/sales-tracking/actions'
import { useRouter } from 'next/navigation'

/**
 * Headline KPIs. Quantity is deliberately reported PER UNIT when the filtered
 * rows mix units — one meaningless sum across kg and litres helps nobody, so
 * the card shows a breakdown instead.
 */
export function SalesKpiCards({ kpis, truncated }: { kpis: SalesKpis; truncated: boolean }) {
  const mixedUnits = kpis.quantityByUnit.length > 1

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
      <KpiCard
        icon={FileText}
        label="Total Sales"
        value={String(kpis.totalSales)}
        sublabel="distinct invoices"
      />
      <KpiCard
        icon={Hash}
        label="Transactions"
        value={String(kpis.transactionCount)}
        sublabel="product lines"
      />
      <KpiCard
        icon={Layers}
        label="Quantity Sold"
        value={
          kpis.totalQuantity === null
            ? '—'
            : `${formatNumber(kpis.totalQuantity)} ${kpis.totalQuantity === 0 ? '' : unitOf(kpis.quantityByUnit)}`.trim()
        }
        sublabel={
          mixedUnits
            ? kpis.quantityByUnit.map((q) => `${formatNumber(q.quantity)} ${q.unit}`).join(' · ')
            : `${formatNumber(kpis.totalQuantity ?? 0)} ${unitOf(kpis.quantityByUnit)}`
        }
        warning={mixedUnits ? 'mixed units' : undefined}
      />
      <KpiCard
        icon={Wallet}
        label="Total Sales Value"
        value={formatCurrency(kpis.totalSalesValue)}
        sublabel={`${kpis.totalProductsSold} distinct products`}
      />
      <KpiCard
        icon={CheckCircle2}
        label="Total Amount Paid"
        value={formatCurrency(kpis.totalAmountPaid)}
        sublabel="received to date"
      />
      <KpiCard
        icon={Clock}
        label="Total Pending"
        value={formatCurrency(kpis.totalPendingAmount)}
        sublabel="outstanding"
        tone={kpis.totalPendingAmount > 0 ? 'warning' : 'default'}
      />

      {truncated && (
        <p className="sm:col-span-2 xl:col-span-3 2xl:col-span-6 text-xs text-amber-300/80">
          Totals cover the first 50,000 matching lines. Narrow the filters for an exact figure.
        </p>
      )}
    </div>
  )
}

function unitOf(byUnit: Array<{ unit: string }>): string {
  return byUnit.length === 1 ? byUnit[0].unit : ''
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 3 }).format(value)
}

function KpiCard({
  icon: Icon,
  label,
  value,
  sublabel,
  tone = 'default',
  warning,
}: {
  icon: typeof FileText
  label: string
  value: string
  sublabel: string
  tone?: 'default' | 'warning'
  warning?: string
}) {
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs uppercase tracking-wider text-[var(--color-text-muted)]">{label}</span>
        <Icon className="h-4 w-4 shrink-0 text-[var(--color-text-muted)]" />
      </div>
      <p
        className={tone === 'warning' ? 'mt-2 text-xl font-semibold text-[var(--color-warning)]' : 'mt-2 text-xl font-semibold text-[var(--color-text-main)]'}
      >
        {value}
      </p>
      {/* The per-unit breakdown matters more than the headline, so it is shown
          even when a "mixed units" badge is present. */}
      <p className="mt-1 text-xs text-[var(--color-text-muted)]">
        {warning && (
          <Badge variant="warning" className="mr-1.5 align-middle">
            {warning}
          </Badge>
        )}
        {sublabel}
      </p>
    </Card>
  )
}

function MiniStat({
  label,
  value,
  tone = 'default',
}: {
  label: string
  value: ReactNode
  tone?: 'default' | 'success' | 'warning'
}) {
  const baseClass = 'mt-0.5 text-sm font-semibold'
  const toneClass = tone === 'success'
    ? 'text-[var(--color-success)]/90'
    : tone === 'warning'
      ? 'text-[var(--color-warning)]/90'
      : 'text-[var(--color-text-main)]'
  
  return (
    <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-hover)] px-3 py-2">
      <p className="text-[11px] uppercase tracking-wider text-[var(--color-text-muted)]">{label}</p>
      <p className={baseClass + ' ' + toneClass}>
        {value}
      </p>
    </div>
  )
}

/** Renders a total only when the rows share one unit; otherwise per unit. */
function QuantityStat({ byUnit, fallback }: { byUnit: Array<{ unit: string; quantity: number }>; fallback: string }) {
  if (byUnit.length === 0) return <>{fallback}</>
  if (byUnit.length === 1) {
    const q = byUnit[0]
    return <>{formatNumber(q.quantity) + ' ' + q.unit}</>
  }
  return <>{byUnit.map((q) => formatNumber(q.quantity) + ' ' + q.unit).join(' · ')}</>
}

/** "<Name> - Sales Summary" shown when the salesperson filter is active. */
export function SalespersonSummary({
  summary,
}: {
  summary: NonNullable<SalesPageData['salespersonSummary']>
}) {
  return (
    <Card className="p-5 space-y-4">
      <div>
        <h2 className="text-base font-semibold text-[var(--color-text-main)]">{summary.salespersonName} &mdash; Sales Summary</h2>
        <p className="mt-0.5 text-xs text-[var(--color-text-muted)]">
          {summary.totalProductsSold} distinct product{summary.totalProductsSold === 1 ? '' : 's'} sold
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <MiniStat label="Products Sold" value={String(summary.totalProductsSold)} />
        <MiniStat
          label="Quantity"
          value={
            summary.quantityByUnit.length > 0 ? (
              <QuantityStat byUnit={summary.quantityByUnit} fallback="0" />
            ) : (
              formatNumber(summary.totalQuantity ?? 0) + ' kg'
            )
          }
        />
        <MiniStat label="Sales Value" value={formatCurrency(summary.totalSalesValue)} />
        <MiniStat label="Paid" value={formatCurrency(summary.amountPaid)} tone="success" />
        <MiniStat label="Pending" value={formatCurrency(summary.pendingAmount)} tone="warning" />
      </div>

      <ProductBreakdownTable
        title="Product-wise breakdown"
        products={summary.products}
        emptyMessage="No sales recorded for this salesperson in the current filters."
      />
    </Card>
  )
}

/** Salesperson x product matrix for the no-salesperson-filtered case. */
export function SalespersonMatrix({ rows }: { rows: SalespersonBreakdownRow[] }) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set())

  function toggle(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  // Expansion is derived from the CURRENT rows rather than reset in an effect:
  // a filter change that removes someone automatically makes them collapsed,
  // with no extra render pass.
  const present = new Set(rows.map((row) => row.salespersonId))

  if (rows.length === 0) return null

  return (
    <Card className="overflow-hidden">
      <div className="p-5 pb-3">
        <h2 className="text-base font-semibold text-[var(--color-text-main)]">Salesperson &times; Product</h2>
        <p className="mt-0.5 text-xs text-[var(--color-text-muted)]">
          Which products each person sold, with quantity and value. Expand a row for the product
          breakdown.
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-[var(--color-text-muted)] text-xs uppercase tracking-wide border-y border-[var(--color-border)]">
              <th className="px-4 py-2.5 font-medium">Salesperson</th>
              <th className="px-4 py-2.5 font-medium">Products</th>
              <th className="px-4 py-2.5 font-medium text-right">Quantity</th>
              <th className="px-4 py-2.5 font-medium text-right">Value</th>
              <th className="px-4 py-2.5 font-medium text-right">Paid</th>
              <th className="px-4 py-2.5 font-medium text-right">Pending</th>
              <th className="px-4 py-2.5" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const isOpen = expanded.has(row.salespersonId) && present.has(row.salespersonId)
              return [
                <tr
                  key={row.salespersonId}
                  className="border-b border-[var(--color-border)] hover:bg-[var(--color-bg-hover)] transition-colors"
                >
                  <td className="px-4 py-3 font-medium text-[var(--color-text-main)]">{row.salespersonName}</td>
                  <td className="px-4 py-3 text-[var(--color-text-muted)]">{row.products.length}</td>
                  <td className="px-4 py-3 text-right text-[var(--color-text-main)]/70">
                    <QuantityStat byUnit={row.quantityByUnit} fallback={`0 ${row.unit}`} />
                  </td>
                  <td className="px-4 py-3 text-right text-[var(--color-text-main)]">{formatCurrency(row.totalSalesValue)}</td>
                  <td className="px-4 py-3 text-right text-[var(--color-success)]/90">
                    {formatCurrency(row.amountPaid)}
                  </td>
                  <td className="px-4 py-3 text-right text-[var(--color-warning)]/90">
                    {formatCurrency(row.pendingAmount)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-expanded={isOpen}
                      onClick={() => toggle(row.salespersonId)}
                    >
                      {isOpen ? 'Hide' : 'Details'}
                    </Button>
                  </td>
                </tr>,
                isOpen ? (
                  <tr
                    key={`${row.salespersonId}-detail`}
                    className="border-b border-[var(--color-border)] bg-[var(--color-bg-hover)]"
                  >
                    <td colSpan={7} className="px-4 py-3">
                      <ul className="space-y-1.5">
                        {row.products.map((product) => (
                          <li
                            key={product.key}
                            className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs"
                          >
                            <span className="min-w-[12rem] font-medium text-[var(--color-text-main)]/80">
                              {product.productName}
                            </span>
                            <span className="text-[var(--color-text-muted)]">
                              {formatNumber(product.quantity)} {product.unit}
                            </span>
                            <span className="text-[var(--color-text-main)]">{formatCurrency(product.totalValue)}</span>
                            <span className="text-[var(--color-success)]/80">
                              {formatCurrency(product.amountPaid)} paid
                            </span>
                            <span className="text-[var(--color-warning)]/80">
                              {formatCurrency(product.pendingAmount)} pending
                            </span>
                            <span className="text-[var(--color-text-muted)]">
                              {product.share}% of their sales
                            </span>
                          </li>
                        ))}
                      </ul>
                    </td>
                  </tr>
                ) : null,
              ]
            })}
          </tbody>
        </table>
      </div>
    </Card>
  )
}

export function ProductBreakdownTable({
  title,
  products,
  emptyMessage,
}: {
  title: string
  products: ProductBreakdownRow[]
  emptyMessage: string
}) {
  return (
    <div>
      <h3 className="text-sm font-medium text-[var(--color-text-main)]/80">{title}</h3>
      {products.length === 0 ? (
        <p className="mt-2 text-xs text-[var(--color-text-muted)]">{emptyMessage}</p>
      ) : (
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[var(--color-text-muted)] text-xs uppercase tracking-wide border-b border-[var(--color-border)]">
                <th className="px-3 py-2 font-medium">Product</th>
                <th className="px-3 py-2 font-medium text-right">Quantity</th>
                <th className="px-3 py-2 font-medium text-right">Value</th>
                <th className="px-3 py-2 font-medium text-right">Paid</th>
                <th className="px-3 py-2 font-medium text-right">Pending</th>
                <th className="px-3 py-2 font-medium text-right">% of sales</th>
              </tr>
            </thead>
            <tbody>
              {products.map((product) => (
                <tr key={product.key} className="border-b border-[var(--color-border)]">
                  <td className="px-3 py-2.5 text-[var(--color-text-main)]/80">
                    {product.productName}
                    {product.isOther && (
                      <Badge variant="neutral" className="ml-2 align-middle">
                        Other
                      </Badge>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right text-[var(--color-text-muted)]">
                    {formatNumber(product.quantity)} {product.unit}
                  </td>
                  <td className="px-3 py-2.5 text-right text-[var(--color-text-main)]">{formatCurrency(product.totalValue)}</td>
                  <td className="px-3 py-2.5 text-right text-[var(--color-success)]/90">
                    {formatCurrency(product.amountPaid)}
                  </td>
                  <td className="px-3 py-2.5 text-right text-[var(--color-warning)]/90">
                    {formatCurrency(product.pendingAmount)}
                  </td>
                  <td className="px-3 py-2.5 text-right text-[var(--color-text-muted)]">{product.share}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

/** Delete one whole invoice, behind ConfirmDialog. */
export function DeleteSaleButton({ groupId, invoiceNumber }: { groupId: string; invoiceNumber: string }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  function run() {
    setError(null)
    startTransition(async () => {
      const result = await deleteSaleAction(groupId)
      if (result.error) {
        setError(result.error)
        return
      }
      setOpen(false)
      router.refresh()
    })
  }

  return (
    <div className="flex items-center gap-2">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="text-[var(--color-danger)] hover:text-[var(--color-danger)/80]"
        onClick={() => setOpen(true)}
      >
        Delete
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`Delete invoice ${invoiceNumber}?`}
        description="Every product line on this invoice is removed. This cannot be undone."
        confirmLabel="Delete"
        variant="destructive"
        loading={pending}
        onConfirm={run}
      />
      {error && (
        <span role="alert" className="text-xs text-[var(--color-danger)]">
          {error}
        </span>
      )}
    </div>
  )
}
