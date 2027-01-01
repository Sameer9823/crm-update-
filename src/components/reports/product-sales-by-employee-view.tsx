'use client'

import * as React from 'react'
import { usePathname, useRouter } from 'next/navigation'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Boxes, ChevronDown, ChevronRight, IndianRupee, Percent, TrendingUp, Wallet } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import type {
  ProductSalesByEmployeeResult,
  ProductSalesByEmployeeRow,
} from '@/services/crm-reports.service'
import { cn, formatCurrency, formatNumber } from '@/lib/utils'

/**
 * Read-only view for the Product Sales by Employee report.
 *
 * The server component has already applied org scope, record scope and the
 * date window; this component only presents the result and owns the two pieces
 * of interaction state: the URL-backed date range and which employee rows are
 * expanded.
 *
 * `canViewCost` is computed server-side from `reports.view_all`. A user without
 * it never receives cost / profit / margin in the payload shape used here, and
 * the columns and KPI cards are omitted entirely rather than shown as zero.
 */

interface ProductSalesByEmployeeViewProps {
  data: ProductSalesByEmployeeResult
  /** Holders of `reports.view_all` see cost, profit and margin. */
  canViewCost: boolean
  /** Resolved window, as YYYY-MM-DD — echoed back into the date inputs. */
  from: string
  to: string
}

/** How many employees the chart shows before it stops being readable. */
const CHART_EMPLOYEE_LIMIT = 12

function pct(value: number | null): string {
  return value === null ? '—' : `${(value * 100).toFixed(1)}%`
}

export function ProductSalesByEmployeeView({
  data,
  canViewCost,
  from,
  to,
}: ProductSalesByEmployeeViewProps) {
  const router = useRouter()
  const pathname = usePathname()
  const [, startTransition] = React.useTransition()

  const [fromInput, setFromInput] = React.useState(from)
  const [toInput, setToInput] = React.useState(to)
  const [expanded, setExpanded] = React.useState<Set<string>>(new Set())

  // Keep the inputs in step when the URL changes underneath us (Back button, or
  // a cleared filter). This is React's documented "adjust state during render"
  // pattern rather than an effect, so it costs no extra render pass and does
  // not clobber an input the user is mid-way through typing.
  const [syncedWindow, setSyncedWindow] = React.useState({ from, to })
  if (syncedWindow.from !== from || syncedWindow.to !== to) {
    setSyncedWindow({ from, to })
    setFromInput(from)
    setToInput(to)
  }

  const rowsByOwner = React.useMemo(() => {
    const map = new Map<string, ProductSalesByEmployeeRow[]>()
    for (const row of data.rows) {
      const list = map.get(row.ownerId) ?? []
      list.push(row)
      map.set(row.ownerId, list)
    }
    return map
  }, [data.rows])

  // The date range lives in the URL so the range is shareable, the back button
  // works, and the server component re-queries rather than filtering in the
  // browser. `from`/`to` are the only params this route supports.
  const pushRange = React.useCallback(
    (nextFrom: string, nextTo: string) => {
      const next = new URLSearchParams()
      if (nextFrom) next.set('from', nextFrom)
      if (nextTo) next.set('to', nextTo)
      const qs = next.toString()
      startTransition(() => {
        router.push(qs ? `${pathname}?${qs}` : pathname)
      })
    },
    [pathname, router]
  )

  const applyRange = React.useCallback(() => {
    pushRange(fromInput, toInput)
  }, [pushRange, fromInput, toInput])

  const clearRange = React.useCallback(() => {
    setFromInput('')
    setToInput('')
    pushRange('', '')
  }, [pushRange])

  const toggle = React.useCallback((ownerId: string) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(ownerId)) next.delete(ownerId)
      else next.add(ownerId)
      return next
    })
  }, [])

  const chartData = React.useMemo(
    () =>
      data.employeeTotals.slice(0, CHART_EMPLOYEE_LIMIT).map((row) => ({
        name: row.ownerName,
        revenue: row.revenue,
        ...(canViewCost ? { cost: row.cost } : {}),
      })),
    [data.employeeTotals, canViewCost]
  )

  const g = data.grandTotal
  const statCards = [
    { label: 'Units sold', value: formatNumber(g.quantity), icon: Boxes, tone: 'text-white' },
    { label: 'Revenue', value: formatCurrency(g.revenue), icon: IndianRupee, tone: 'text-white' },
  ]
  const costCards = [
    { label: 'Cost', value: formatCurrency(g.cost), icon: Wallet, tone: 'text-white' },
    {
      label: 'Profit',
      value: formatCurrency(g.profit),
      icon: TrendingUp,
      tone: g.profit < 0 ? 'text-red-400' : 'text-emerald-400',
    },
    { label: 'Margin', value: pct(g.margin), icon: Percent, tone: 'text-white' },
  ]
  const stats = canViewCost ? [...statCards, ...costCards] : statCards

  const isEmpty = data.rows.length === 0

  return (
    <div className="space-y-6">
      <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)]">
        <CardContent className="p-4">
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-xs text-[var(--color-text-muted)]">
              From
              <input
                type="date"
                value={fromInput}
                max={toInput || undefined}
                onChange={(e) => setFromInput(e.target.value)}
                className="mt-1 block rounded-md border border-[var(--color-border)] bg-[var(--color-bg-input)] px-2 py-1.5 text-xs text-[var(--color-text-main)]"
              />
            </label>
            <label className="text-xs text-[var(--color-text-muted)]">
              To
              <input
                type="date"
                value={toInput}
                min={fromInput || undefined}
                onChange={(e) => setToInput(e.target.value)}
                className="mt-1 block rounded-md border border-[var(--color-border)] bg-[var(--color-bg-input)] px-2 py-1.5 text-xs text-[var(--color-text-main)]"
              />
            </label>
            <Button onClick={applyRange} size="sm" variant="secondary" className="gap-1.5">
              Apply
            </Button>
            <button
              type="button"
              onClick={clearRange}
              className="text-xs text-[var(--color-text-muted)] underline hover:text-[var(--color-text-main)]"
            >
              Clear
            </button>
            <span className="ml-auto text-xs text-[var(--color-text-muted)]">
              Won deals only · closed {from} → {to}
            </span>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {stats.map((s) => (
          <Card key={s.label} className="p-5 bg-[var(--color-bg-card)] border-[var(--color-border)]">
            <div className="h-11 w-11 rounded-xl flex items-center justify-center bg-[var(--color-primary)]/15 text-[var(--color-primary)]">
              <s.icon className="h-5 w-5" />
            </div>
            <p className="text-sm text-[var(--color-text-muted)] mt-3">{s.label}</p>
            <p className={cn('text-2xl font-bold mt-0.5', s.tone)}>{s.value}</p>
          </Card>
        ))}
      </div>

      {isEmpty ? (
        <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)]">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-semibold text-[var(--color-text-main)]">No line items in this period</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-[var(--color-text-muted)]">
            <p>
              This report is built from deal line items, so it needs at least one won deal with
              products attached.
            </p>
            <p>
              Open a deal, add products on its line items tab, then move it to{' '}
              <span className="text-[var(--color-text-main)]">Won</span> with a close date inside the selected range.
              Deals with no line items contribute nothing here — their value still shows on the{' '}
              <a href="/reports/sales" className="text-[var(--color-primary)] underline">Sales Reports</a> page.
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)]">
            <CardHeader className="pb-2">
              <CardTitle className="text-base font-semibold text-[var(--color-text-main)]">Revenue vs Cost by Employee</CardTitle>
              <p className="text-xs text-[var(--color-text-muted)]">
                Top {Math.min(CHART_EMPLOYEE_LIMIT, data.employeeTotals.length)} of{' '}
                {data.employeeTotals.length} by revenue
              </p>
            </CardHeader>
            <CardContent>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
                    <XAxis
                      dataKey="name"
                      stroke="var(--color-text-muted)"
                      fontSize={12}
                      tickLine={false}
                      axisLine={false}
                      interval={0}
                      angle={-20}
                      textAnchor="end"
                      height={56}
                    />
                    <YAxis
                      stroke="var(--color-text-muted)"
                      fontSize={12}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={(v: number) => (v >= 1000 ? `₹${Math.round(v / 1000)}k` : `₹${v}`)}
                    />
                    <Tooltip
                      contentStyle={{
                        background: 'var(--color-bg-card)',
                        border: '1px solid var(--color-border)',
                        borderRadius: 8,
                      }}
                      labelStyle={{ color: 'var(--color-text-main)' }}
                      formatter={(v) => formatCurrency(Number(v))}
                    />
                    <Legend wrapperStyle={{ fontSize: 12, color: 'var(--color-text-muted)' }} />
                    <Bar dataKey="revenue" name="Revenue" fill="var(--color-success)" radius={[4, 4, 0, 0]} />
                    {canViewCost && (
                      <Bar dataKey="cost" name="Cost" fill="var(--color-border-strong)" radius={[4, 4, 0, 0]} />
                    )}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>

          <Card className="p-4 bg-[var(--color-bg-card)] border-[var(--color-border)]">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-medium text-[var(--color-text-main)]">
                Employee product breakdown
              </h3>
              <span className="text-xs text-[var(--color-text-muted)]">Click a row to expand its products</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-[var(--color-text-muted)] text-xs uppercase tracking-wide border-b border-[var(--color-border)]">
                    <th className="py-2 pr-2 font-medium">Employee</th>
                    <th className="py-2 px-2 font-medium text-right">Units</th>
                    <th className="py-2 px-2 font-medium text-right">Revenue</th>
                    {canViewCost && <th className="py-2 px-2 font-medium text-right">Cost</th>}
                    {canViewCost && <th className="py-2 px-2 font-medium text-right">Profit</th>}
                    {canViewCost && <th className="py-2 px-2 font-medium text-right">Margin</th>}
                    <th className="py-2 pl-2 font-medium" aria-label="Expand" />
                  </tr>
                </thead>
                <tbody>
                  {data.employeeTotals.map((total) => {
                    const isExpanded = expanded.has(total.ownerId)
                    const products = rowsByOwner.get(total.ownerId) ?? []
                    return (
                      <React.Fragment key={total.ownerId}>
                        <tr className="border-b border-[var(--color-border)] hover:bg-[var(--color-bg-hover)]">
                          <td className="py-2 pr-2 text-[var(--color-text-main)] font-medium">
                            <button
                              type="button"
                              onClick={() => toggle(total.ownerId)}
                              aria-expanded={isExpanded}
                              className="inline-flex items-center gap-1.5 text-left hover:text-[var(--color-primary)]"
                            >
                              {isExpanded ? (
                                <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                              ) : (
                                <ChevronRight className="h-3.5 w-3.5 shrink-0" />
                              )}
                              {total.ownerName}
                            </button>
                          </td>
                          <td className="py-2 px-2 text-right text-[var(--color-text-muted)]">
                            {formatNumber(total.quantity)}
                          </td>
                          <td className="py-2 px-2 text-right text-[var(--color-text-main)] font-medium">
                            {formatCurrency(total.revenue)}
                          </td>
                          {canViewCost && (
                            <td className="py-2 px-2 text-right text-[var(--color-text-muted)]">
                              {formatCurrency(total.cost)}
                            </td>
                          )}
                          {canViewCost && (
                            <td
                              className={cn(
                                'py-2 px-2 text-right font-medium',
                                total.profit < 0 ? 'text-[var(--color-danger)]' : 'text-[var(--color-success)]'
                              )}
                            >
                              {formatCurrency(total.profit)}
                            </td>
                          )}
                          {canViewCost && (
                            <td className="py-2 px-2 text-right text-[var(--color-text-muted)]">{pct(total.margin)}</td>
                          )}
                          <td className="py-2 pl-2" />
                        </tr>
                        {isExpanded && (
                          <tr className="border-b border-[var(--color-border)] bg-[var(--color-bg-hover)]">
                            <td colSpan={canViewCost ? 7 : 4} className="px-2 py-2">
                              <table className="w-full text-xs">
                                <thead>
                                  <tr className="text-left text-[var(--color-text-muted)] uppercase tracking-wide">
                                    <th className="py-1 pr-2 font-medium">Product</th>
                                    <th className="py-1 px-2 font-medium text-right">Units</th>
                                    <th className="py-1 px-2 font-medium text-right">Revenue</th>
                                    {canViewCost && (
                                      <th className="py-1 px-2 font-medium text-right">Cost</th>
                                    )}
                                    {canViewCost && (
                                      <th className="py-1 px-2 font-medium text-right">Profit</th>
                                    )}
                                    {canViewCost && (
                                      <th className="py-1 px-2 font-medium text-right">Margin</th>
                                    )}
                                  </tr>
                                </thead>
                                <tbody>
                                  {products.map((p) => (
                                    <tr key={`${p.ownerId}-${p.productId}`}>
                                      <td className="py-1 pr-2 text-[var(--color-text-muted)]">{p.productName}</td>
                                      <td className="py-1 px-2 text-right text-[var(--color-text-muted)]">
                                        {formatNumber(p.quantity)}
                                      </td>
                                      <td className="py-1 px-2 text-right text-[var(--color-text-main)]">
                                        {formatCurrency(p.revenue)}
                                      </td>
                                      {canViewCost && (
                                        <td className="py-1 px-2 text-right text-[var(--color-text-muted)]">
                                          {formatCurrency(p.cost)}
                                        </td>
                                      )}
                                      {canViewCost && (
                                        <td
                                          className={cn(
                                            'py-1 px-2 text-right',
                                            p.profit < 0 ? 'text-[var(--color-danger)]' : 'text-[var(--color-success)]'
                                          )}
                                        >
                                          {formatCurrency(p.profit)}
                                        </td>
                                      )}
                                      {canViewCost && (
                                        <td className="py-1 px-2 text-right text-[var(--color-text-muted)]">
                                          {pct(p.margin)}
                                        </td>
                                      )}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    )
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t border-[var(--color-border)] text-[var(--color-text-main)]">
                    <td className="py-2 pr-2 font-semibold">All employees</td>
                    <td className="py-2 px-2 text-right font-semibold">{formatNumber(g.quantity)}</td>
                    <td className="py-2 px-2 text-right font-semibold">{formatCurrency(g.revenue)}</td>
                    {canViewCost && (
                      <td className="py-2 px-2 text-right font-semibold">{formatCurrency(g.cost)}</td>
                    )}
                    {canViewCost && (
                      <td className="py-2 px-2 text-right font-semibold">{formatCurrency(g.profit)}</td>
                    )}
                    {canViewCost && (
                      <td className="py-2 px-2 text-right font-semibold">{pct(g.margin)}</td>
                    )}
                    <td className="py-2 pl-2" />
                  </tr>
                </tfoot>
              </table>
            </div>
          </Card>

          <Card className="p-4 bg-[var(--color-bg-card)] border-[var(--color-border)]">
            <h3 className="mb-3 text-sm font-medium text-[var(--color-text-main)]">Revenue by product</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-sm" aria-label="Revenue by product">
                <thead>
                  <tr className="text-left text-[var(--color-text-muted)] text-xs uppercase tracking-wide border-b border-[var(--color-border)]">
                    <th className="py-2 pr-2 font-medium">Product</th>
                    <th className="py-2 px-2 font-medium text-right">Units</th>
                    <th className="py-2 px-2 font-medium text-right">Revenue</th>
                    <th className="py-2 px-2 font-medium text-right">Share</th>
                    {canViewCost && <th className="py-2 px-2 font-medium text-right">Cost</th>}
                    {canViewCost && <th className="py-2 px-2 font-medium text-right">Profit</th>}
                    {canViewCost && <th className="py-2 px-2 font-medium text-right">Margin</th>}
                  </tr>
                </thead>
                <tbody>
                  {data.productTotals.map((p) => (
                    <tr key={p.productId} className="border-b border-[var(--color-border)] text-[var(--color-text-muted)]">
                      <td className="py-2 pr-2 text-[var(--color-text-main)]">{p.productName}</td>
                      <td className="py-2 px-2 text-right">{formatNumber(p.quantity)}</td>
                      <td className="py-2 px-2 text-right text-[var(--color-text-main)] font-medium">{formatCurrency(p.revenue)}</td>
                      <td className="py-2 px-2 text-right">{pct(g.revenue ? p.revenue / g.revenue : null)}</td>
                      {canViewCost && <td className="py-2 px-2 text-right">{formatCurrency(p.cost)}</td>}
                      {canViewCost && <td className="py-2 px-2 text-right">{formatCurrency(p.profit)}</td>}
                      {canViewCost && <td className="py-2 px-2 text-right">{pct(p.margin)}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

        </>
      )}
    </div>
  )
}