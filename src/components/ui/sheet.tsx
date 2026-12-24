'use client'

import * as React from 'react'
import { cn } from '@/lib/utils'

const SheetContext = React.createContext<{
  open: boolean
  onOpenChange: (open: boolean) => void
} | null>(null)

function useSheetContext() {
  const context = React.useContext(SheetContext)
  if (!context) {
    throw new Error('Sheet components must be used within Sheet')
  }
  return context
}

interface SheetProps {
  children: React.ReactNode
  open?: boolean
  onOpenChange?: (open: boolean) => void
}

const Sheet = ({ children, open: controlledOpen, onOpenChange: controlledOnOpenChange }: SheetProps) => {
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(false)
  const isControlled = controlledOpen !== undefined
  const open = isControlled ? controlledOpen : uncontrolledOpen
  const onOpenChange: (open: boolean) => void = isControlled
    ? (controlledOnOpenChange ?? setUncontrolledOpen)
    : setUncontrolledOpen
  
  return (
    <SheetContext.Provider value={{ open, onOpenChange }}>
      {children}
    </SheetContext.Provider>
  )
}

const SheetTrigger = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement> & { asChild?: boolean }>(
  ({ asChild, ...props }, ref) => {
    const { open, onOpenChange } = useSheetContext()
    const handleClick = () => onOpenChange(!open)
    if (asChild) {
      return React.cloneElement(props.children as React.ReactElement<any>, { onClick: handleClick, ref } as any)
    }
    return <button ref={ref} onClick={handleClick} {...props} />
  }
)
SheetTrigger.displayName = 'SheetTrigger'

const SheetContent = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement> & { side?: 'top' | 'right' | 'bottom' | 'left' }>(
  ({ side = 'right', className, children, ...props }, ref) => {
    const { open, onOpenChange } = useSheetContext()
    if (!open) return null
    return (
      <div
        ref={ref}
        className={cn(
          'fixed z-50 flex h-full w-full max-w-md',
          side === 'right' && 'right-0',
          side === 'left' && 'left-0',
          side === 'top' && 'top-0',
          side === 'bottom' && 'bottom-0',
          className
        )}
        {...props}
      >
        <div
          className="fixed inset-0 bg-black/50 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0"
          onClick={() => onOpenChange(false)}
        />
        <div
          className={cn(
            'flex flex-col h-full w-full bg-[var(--color-bg-card)] shadow-xl data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right',
            side === 'right' && 'rounded-l-xl border-l border-[var(--color-border)]',
            side === 'left' && 'rounded-r-xl border-r border-[var(--color-border)]'
          )}
        >
          {children}
        </div>
      </div>
    )
  }
)
SheetContent.displayName = 'SheetContent'

const SheetHeader = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      className={cn('flex items-center justify-between p-4 border-b border-[var(--color-border)]', className)}
      {...props}
    />
  )
)
SheetHeader.displayName = 'SheetHeader'

const SheetTitle = React.forwardRef<HTMLHeadingElement, React.HTMLAttributes<HTMLHeadingElement>>(
  ({ className, ...props }, ref) => (
    <h2
      ref={ref}
      className={cn('text-lg font-semibold text-[var(--color-text-main)]', className)}
      {...props}
    />
  )
)
SheetTitle.displayName = 'SheetTitle'

const SheetDescription = React.forwardRef<HTMLParagraphElement, React.HTMLAttributes<HTMLParagraphElement>>(
  ({ className, ...props }, ref) => (
    <p
      ref={ref}
      className={cn('text-sm text-[var(--color-text-muted)]', className)}
      {...props}
    />
  )
)
SheetDescription.displayName = 'SheetDescription'

Sheet.Title = SheetTitle
Sheet.Description = SheetDescription
Sheet.Content = SheetContent
Sheet.Header = SheetHeader
Sheet.Trigger = SheetTrigger

export { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger, SheetDescription }