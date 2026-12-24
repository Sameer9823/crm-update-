'use client'

import * as React from 'react'
import { cn } from '@/lib/utils'

const ScrollArea = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  (props, ref) => {
    const { className, ...rest } = props
    return (
      <div
        ref={ref}
        className={cn('overflow-auto', className)}
        {...rest}
      />
    )
  }
)
ScrollArea.displayName = 'ScrollArea'

export { ScrollArea }