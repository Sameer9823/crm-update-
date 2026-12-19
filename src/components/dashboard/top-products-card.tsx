'use client'

import type { ProductSalesMetric } from '@/types/dashboard'

interface TopProductsCardProps {
  items: ProductSalesMetric[]
}

export function TopProductsCard({ items }: TopProductsCardProps) {
  if (!items?.length) return null

  return (
    <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-hover)] p-4">
      <h3 className="text-sm font-medium text-[var(--color-text-muted)] mb-3">Top Products This Month</h3>
      <div className="space-y-3">
        {items.map((item) => (
          <div key={item.id} className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 p-3 rounded-lg bg-[var(--color-bg-card)] border border-[var(--color-border)]">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="w-8 h-8 rounded-lg bg-[var(--color-primary)/15] flex items-center justify-center flex-shrink-0">
                <span className="text-xs font-medium text-[var(--color-primary)]">{item.name.charAt(0).toUpperCase()}</span>
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium text-[var(--color-text-main)] truncate line-clamp-2" title={item.name}>{item.name}</p>
                <p className="text-xs text-[var(--color-text-muted)] truncate">{item.quantity} {item.unit}</p>
              </div>
            </div>
            <div className="flex flex-col sm:items-end gap-1 text-right shrink-0 whitespace-nowrap">
              <p className="text-sm font-semibold text-[var(--color-success)]">{item.salesValue}</p>
              <p className="text-xs text-[var(--color-warning)]/80">Pending: {item.pendingAmount}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}