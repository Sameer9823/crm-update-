import * as React from 'react'
import { cn } from '@/lib/utils'

export type BadgeVariant = 'success' | 'warning' | 'danger' | 'info' | 'neutral' | 'secondary' | 'outline' | 'default'

const VARIANT_STYLES: Record<BadgeVariant, string> = {
  success: 'bg-[var(--color-success-bg)] text-[var(--color-success)] border-[var(--color-success-border)]',
  warning: 'bg-[var(--color-warning-bg)] text-[var(--color-warning)] border-[var(--color-warning-border)]',
  danger: 'bg-[var(--color-danger-bg)] text-[var(--color-danger)] border-[var(--color-danger-border)]',
  info: 'bg-[var(--color-info-bg)] text-[var(--color-info)] border-[var(--color-info-border)]',
  neutral: 'bg-[var(--color-bg-hover)] text-[var(--color-text-muted)] border-[var(--color-border)]',
  secondary: 'bg-[var(--color-bg-hover)] text-[var(--color-text-main)] border-[var(--color-border)]',
  outline: 'bg-transparent text-[var(--color-text-main)] border-[var(--color-border)]',
  default: 'bg-[var(--color-bg-hover)] text-[var(--color-text-main)] border-[var(--color-border)]',
}

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant
}

export function Badge({ className, variant = 'neutral', ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap',
        VARIANT_STYLES[variant],
        className
      )}
      {...props}
    />
  )
}
