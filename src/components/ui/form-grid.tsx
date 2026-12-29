'use client'

import { cn } from '@/lib/utils'

export function FormGrid({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={cn('grid max-sm:grid-cols-1', className)}
      style={{
        gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 260px))',
        justifyContent: 'start',
        gap: '12px 16px',
      }}
    >
      {children}
    </div>
  )
}

export function FormGridItem({ children, span = 1, className }: { children: React.ReactNode; span?: number; className?: string }) {
  return (
    <div
      className={cn(className)}
      style={{ gridColumn: span > 1 ? `span ${span}` : undefined }}
    >
      {children}
    </div>
  )
}
