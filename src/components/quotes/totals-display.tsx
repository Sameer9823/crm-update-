'use client'

import type { QuoteTotals as TotalsType } from '@/lib/quote-calc'

interface TotalsDisplayProps {
  totals: Omit<TotalsType, 'lines'>
}

export function TotalsDisplay({ totals }: TotalsDisplayProps) {
  return (
    <div className="w-64 space-y-2 text-sm">
      <div className="flex justify-between">
        <span className="text-[var(--color-text-muted)]">Subtotal</span>
        <span className="font-mono font-medium">{totals.subtotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
      </div>
      {totals.isInterState ? (
        <div className="flex justify-between">
          <span className="text-[var(--color-text-muted)]">IGST</span>
          <span className="font-mono font-medium">{totals.igstAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
        </div>
      ) : (
        <div>
          <div className="flex justify-between">
            <span className="text-[var(--color-text-muted)]">CGST</span>
            <span className="font-mono font-medium">{totals.cgstAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[var(--color-text-muted)]">SGST</span>
            <span className="font-mono font-medium">{totals.sgstAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
          </div>
        </div>
      )}
      <div className="border-t border-[var(--color-border)] pt-2 flex justify-between text-lg font-semibold">
        <span>Grand Total</span>
        <span className="font-mono">{totals.totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
      </div>
      {totals.isInterState && (
        <p className="text-xs text-[var(--color-primary)]">Inter-state (IGST)</p>
      )}
    </div>
  )
}