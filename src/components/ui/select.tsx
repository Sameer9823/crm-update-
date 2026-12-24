'use client'

import * as React from 'react'
import { cn } from '@/lib/utils'

const SelectContext = React.createContext<{
  value: string
  onValueChange: (value: string) => void
  disabled?: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  labels: Map<string, string>
  registerLabel: (value: string, label: string) => void
  unregisterLabel: (value: string) => void
  contentRef: React.RefObject<HTMLDivElement | null>
} | null>(null)

function useSelectContext() {
  const context = React.useContext(SelectContext)
  if (!context) {
    throw new Error('Select components must be used within Select')
  }
  return context
}

interface SelectProps {
  value?: string
  onValueChange?: (value: string) => void
  defaultValue?: string
  disabled?: boolean
  children: React.ReactNode
}

export function Select({ value, onValueChange, defaultValue, disabled, children }: SelectProps) {
  const [uncontrolledValue, setUncontrolledValue] = React.useState(defaultValue ?? '')
  const [open, setOpen] = React.useState(false)
  const controlled = value !== undefined
  const currentValue = controlled ? value : uncontrolledValue
  const triggerRef = React.useRef<HTMLDivElement>(null)
  const [labels, setLabels] = React.useState<Map<string, string>>(new Map())
  const contentRef = React.useRef<HTMLDivElement>(null)

  const registerLabel = React.useCallback((value: string, label: string) => {
    setLabels((prev) => {
      if (prev.get(value) === label) return prev
      const next = new Map(prev)
      next.set(value, label)
      return next
    })
  }, [])
  const unregisterLabel = React.useCallback((value: string) => {
    setLabels((prev) => {
      if (!prev.has(value)) return prev
      const next = new Map(prev)
      next.delete(value)
      return next
    })
  }, [])

  const handleChange = React.useCallback((newValue: string) => {
    if (!controlled) setUncontrolledValue(newValue)
    onValueChange?.(newValue)
    setOpen(false)
  }, [controlled, onValueChange])

  const handleOpenChange = React.useCallback((newOpen: boolean) => {
    setOpen(newOpen)
  }, [])

  const handleTriggerClick = () => {
    if (!disabled) {
      setOpen((prev) => !prev)
    }
  }

  React.useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        open &&
        triggerRef.current &&
        !triggerRef.current.contains(event.target as Node) &&
        contentRef.current &&
        !contentRef.current.contains(event.target as Node)
      ) {
        setOpen(false)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [open])

  const contextValue = React.useMemo(
    () => ({
      value: currentValue,
      onValueChange: handleChange,
      disabled,
      open,
      onOpenChange: handleOpenChange,
      labels,
      registerLabel,
      unregisterLabel,
      contentRef,
    }),
    [currentValue, handleChange, disabled, open, handleOpenChange, labels, registerLabel, unregisterLabel]
  )

  return (
    <SelectContext.Provider value={contextValue}>
      <div className="relative" ref={triggerRef}>
        {children}
      </div>
    </SelectContext.Provider>
  )
}

interface SelectTriggerProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  className?: string
}

export const SelectTrigger = React.forwardRef<HTMLButtonElement, SelectTriggerProps>(
  ({ className, children, disabled, ...props }, ref) => {
    const { value, disabled: ctxDisabled, open, onOpenChange } = useSelectContext()
    const isDisabled = disabled ?? ctxDisabled

    return (
      <button
        ref={ref}
        type="button"
        disabled={isDisabled}
        onClick={(e) => {
          e.preventDefault()
          onOpenChange(!open)
        }}
        className={cn(
          'flex h-10 w-full items-center justify-between rounded-md border border-[var(--color-border)] bg-[var(--color-bg-input)] px-3 py-2 text-sm text-[var(--color-text-main)] placeholder:text-[var(--color-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--color-ring)] focus:border-[var(--color-border-focus)] transition-colors min-h-[40px]',
          isDisabled && 'opacity-50 cursor-not-allowed',
          className
        )}
        aria-haspopup="listbox"
        aria-expanded={open}
        {...props}
      >
        {children ?? value}
        <svg className={cn('ml-2 h-4 w-4 text-[var(--color-text-muted)] transition-transform', open && 'rotate-180')} viewBox="0 0 20 20" fill="currentColor">
          <path fillRule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clipRule="evenodd" />
        </svg>
      </button>
    )
  }
)
SelectTrigger.displayName = 'SelectTrigger'

interface SelectValueProps {
  placeholder?: string
}

export function SelectValue({ placeholder }: SelectValueProps) {
  const { value, labels } = useSelectContext()
  if (!value) return <span className="text-[var(--color-text-muted)]">{placeholder}</span>
  const label = labels.get(value) ?? value
  return <span className="truncate">{label}</span>
}

interface SelectContentProps extends React.HTMLAttributes<HTMLDivElement> {
  className?: string
}

export const SelectContent = React.forwardRef<HTMLDivElement, SelectContentProps>(
  ({ className, children, ...props }, ref) => {
    const { open, contentRef } = useSelectContext()

    return (
      <div
        ref={(node) => {
          contentRef.current = node
          if (typeof ref === 'function') ref(node)
          else if (ref) ref.current = node
        }}
        hidden={!open}
        className={cn(
          'absolute z-50 min-w-[8rem] overflow-hidden rounded-md border border-[var(--color-border)] bg-[var(--color-bg-dropdown)] p-1 text-[var(--color-text-main)] shadow-lg animate-in fade-in-0 zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2',
          !open && 'hidden',
          className
        )}
        {...props}
      >
        {children}
      </div>
    )
  }
)
SelectContent.displayName = 'SelectContent'

interface SelectItemProps extends React.HTMLAttributes<HTMLDivElement> {
  value: string
  disabled?: boolean
}

export const SelectItem = React.forwardRef<HTMLDivElement, SelectItemProps>(
  ({ className, value, disabled, children, ...props }, ref) => {
    const { value: currentValue, onValueChange, disabled: ctxDisabled, registerLabel, unregisterLabel } = useSelectContext()
    const internalRef = React.useRef<HTMLDivElement>(null)
    const isSelected = currentValue === value
    const isDisabled = disabled ?? ctxDisabled

    React.useEffect(() => {
      const label = internalRef.current?.textContent?.trim() ?? ''
      if (label) registerLabel(value, label)
      else unregisterLabel(value)
      return () => unregisterLabel(value)
    }, [value, registerLabel, unregisterLabel])

    const handleClick = () => {
      if (!isDisabled) {
        onValueChange?.(value)
      }
    }

    return (
      <div
        ref={(node) => {
          internalRef.current = node
          if (typeof ref === 'function') ref(node)
          else if (ref) ref.current = node
        }}
        role="option"
        aria-selected={isSelected}
        aria-disabled={isDisabled}
        data-disabled={isDisabled ? '' : undefined}
        data-value={value}
        className={cn(
          'relative flex cursor-default select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none transition-colors focus:bg-[var(--color-bg-hover)] focus:text-[var(--color-text-main)] data-[disabled]:pointer-events-none data-[disabled]:opacity-50',
          isSelected && 'bg-[var(--color-primary)/15] text-[var(--color-primary)]',
          className
        )}
        onClick={handleClick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            handleClick()
          }
        }}
        {...props}
      >
        {children}
      </div>
    )
  }
)
SelectItem.displayName = 'SelectItem'

// Also export a simple native select wrapper for basic use cases
export interface NativeSelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  error?: string
  label?: string
  required?: boolean
  disabled?: boolean
  placeholder?: string
}

export const NativeSelect = React.forwardRef<HTMLSelectElement, NativeSelectProps>(
  ({ className, error, label, required, disabled, placeholder, children, ...props }, ref) => {
    return (
      <div className="space-y-1.5">
        {label && (
          <label className="text-sm text-[var(--color-text-muted)]">
            {label} {required && <span className="text-[var(--color-danger)]">*</span>}
          </label>
        )}
        <select
          ref={ref}
          disabled={disabled}
          className={cn(
            'h-10 w-full rounded-md border border-[var(--color-border)] bg-[var(--color-bg-input)] px-3 text-sm text-[var(--color-text-main)] placeholder:text-[var(--color-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--color-ring)] focus:border-[var(--color-border-focus)] transition-colors min-h-[40px]',
            disabled ? 'opacity-50 cursor-not-allowed' : 'hover:border-[var(--color-border-strong)]',
            className
          )}
          {...props}
        >
          {placeholder && <option value="" disabled>{placeholder}</option>}
          {children}
        </select>
        {error && <p className="text-xs text-[var(--color-danger)]">{error}</p>}
      </div>
    )
  }
)
NativeSelect.displayName = 'NativeSelect'