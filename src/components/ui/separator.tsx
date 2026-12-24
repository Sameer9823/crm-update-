'use client'

import * as React from 'react'
import { cn } from '@/lib/utils'

const Separator = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & { orientation?: 'horizontal' | 'vertical'; decorative?: boolean }
>((props, ref) => {
    const { className, orientation = 'horizontal', decorative = true, ...restProps } = props
    return (
      <div
        ref={ref}
        role={decorative ? 'none' : 'separator'}
        aria-orientation={decorative ? undefined : orientation}
        className={cn(
          'bg-[var(--color-border)]',
          orientation === 'horizontal' ? 'w-full h-px' : 'h-full w-px',
          className
        )}
        {...restProps}
      />
    )
  }
)
Separator.displayName = 'Separator'

export { Separator }