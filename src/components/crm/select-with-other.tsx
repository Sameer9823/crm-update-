'use client'

import { Fragment, useState, useEffect, useRef } from 'react'
import { X, ChevronDown } from 'lucide-react'
import { createPortal } from 'react-dom'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'

interface SelectWithOtherProps {
  name: string
  options: readonly string[]
  defaultValue?: string
  label?: string
  error?: string
  placeholder?: string
  required?: boolean
  disabled?: boolean
  onChange?: (value: string) => void
  value?: string
  onValueChange?: (value: string) => void
}

export function SelectWithOther({
  name,
  options,
  defaultValue = '',
  label = 'Select',
  error,
  placeholder = 'Select...',
  required = false,
  disabled = false,
  onChange,
  value,
  onValueChange,
}: SelectWithOtherProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [showOtherInput, setShowOtherInput] = useState(false)
  const [otherInputValue, setOtherInputValue] = useState('')
  const [selectedValue, setSelectedValue] = useState<string>(defaultValue)
  // Controlled mode: when `value` is provided it wins over internal state.
  const isControlled = value !== undefined
  const currentValue = isControlled ? value : selectedValue
  const setSelectedValueAndNotify = (next: string) => {
    if (!isControlled) setSelectedValue(next)
    onChange?.(next)
    onValueChange?.(next)
  }
  const [customValues, setCustomValues] = useState<string[]>([])
  const dropdownRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const [dropdownPosition, setDropdownPosition] = useState<{ top: number; left: number; width: number } | null>(null)

  const allOptions = [...options]
  const standardOptions = allOptions.filter((o) => o !== 'Other')
  const hasOther = allOptions.includes('Other')
  const selectedStandard = standardOptions.includes(currentValue) ? currentValue : ''
  const selectedCustom = customValues.includes(currentValue) ? currentValue : ''

  useEffect(() => {
    if ((isOpen || showOtherInput) && buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect()
      setDropdownPosition({
        top: rect.bottom + 4,
        left: rect.left,
        width: rect.width,
      })
    } else {
      setDropdownPosition(null)
    }
  }, [isOpen, showOtherInput])

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node) &&
        buttonRef.current &&
        !buttonRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false)
        setShowOtherInput(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  useEffect(() => {
    if (!isOpen && !showOtherInput) return
    function handleScroll(event: Event) {
      const target = event.target as Node | null
      if (target && dropdownRef.current && dropdownRef.current.contains(target)) return
      if (target && buttonRef.current && buttonRef.current.contains(target)) return
      setIsOpen(false)
      setShowOtherInput(false)
    }
    document.addEventListener('scroll', handleScroll, { passive: true, capture: true })
    window.addEventListener('resize', handleScroll)
    return () => {
      document.removeEventListener('scroll', handleScroll, { passive: true, capture: true })
      window.removeEventListener('resize', handleScroll)
    }
  }, [isOpen, showOtherInput])

  const handleToggle = () => {
    if (disabled) return
    setIsOpen((prev) => !prev)
    setShowOtherInput(false)
  }

  const handleSelectStandard = (value: string) => {
    setSelectedValueAndNotify(value)
    setIsOpen(false)
  }

  const handleSelectCustom = (value: string) => {
    setSelectedValueAndNotify(value)
    setShowOtherInput(false)
  }

  const handleRemoveCustom = (index: number) => {
    setCustomValues((prev) => prev.filter((_, i) => i !== index))
    if (currentValue === customValues[index]) setSelectedValueAndNotify('')
  }

  const handleAddCustom = () => {
    const trimmed = otherInputValue.trim()
    if (!trimmed) return
    if (!customValues.includes(trimmed)) {
      setCustomValues((prev) => [...prev, trimmed])
    }
    setSelectedValueAndNotify(trimmed)
    setOtherInputValue('')
    setShowOtherInput(false)
  }

  const handleOpenOther = () => {
    setIsOpen(false)
    setShowOtherInput(true)
  }

  const handleCloseOther = () => {
    setShowOtherInput(false)
    setOtherInputValue('')
  }

  const hasCustomSelected = selectedCustom !== ''

  return (
    <div className="space-y-1.5">
      <label className="text-sm text-[var(--color-text-muted)]">
        {label} {required && <span className="text-[var(--color-danger)]">*</span>}
      </label>

      <div className="relative">
        <button
          ref={buttonRef}
          type="button"
          onClick={handleToggle}
          disabled={disabled}
          className={`w-full min-h-9 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-input)] px-3 py-1.5 text-sm text-left text-[var(--color-text-main)] placeholder:[var(--color-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--color-ring)] transition-colors flex items-center justify-between gap-2 ${
            disabled ? 'opacity-50 cursor-not-allowed' : 'hover:border-[var(--color-border-strong)] hover:bg-[var(--color-bg-hover)]'
          }`}
        >
          {!selectedStandard && !hasCustomSelected ? (
            <span className="text-[var(--color-text-muted)]">{placeholder}</span>
          ) : (
            <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto flex-1">
              {selectedStandard && (
                <Badge
                  key={selectedStandard}
                  variant="neutral"
                  className="gap-1 h-5 px-2 py-0.5 text-xs"
                  onClick={(e) => {
                    e.stopPropagation()
                    setSelectedValueAndNotify('')
                  }}
                >
                  <span className="truncate max-w-[180px]">{selectedStandard}</span>
                  <X className="h-3 w-3 cursor-pointer hover:text-[var(--color-danger)]" />
                </Badge>
              )}
              {customValues.map((customValue, index) => (
                <Badge
                  key={`custom-${index}`}
                  variant="neutral"
                  className="gap-1 h-5 px-2 py-0.5 text-xs"
                  onClick={(e) => {
                    e.stopPropagation()
                    handleRemoveCustom(index)
                  }}
                >
                  <span className="truncate max-w-[180px]">{customValue}</span>
                  <X className="h-3 w-3 cursor-pointer hover:text-[var(--color-danger)]" />
                </Badge>
              ))}
            </div>
          )}
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-[var(--color-text-muted)] transition-transform ${isOpen ? 'rotate-180' : ''}`}
          />
        </button>

        {isOpen && !disabled && !showOtherInput && typeof window !== 'undefined' && dropdownPosition &&
          createPortal(
            <div
              ref={dropdownRef}
              className="fixed z-[60] rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-dropdown)] backdrop-blur-sm p-2 shadow-xl overflow-y-auto overscroll-contain"
              style={{
                top: dropdownPosition.top,
                left: dropdownPosition.left,
                width: dropdownPosition.width,
                maxHeight: '320px',
              }}
            >
              <div className="space-y-1">
                {standardOptions.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => handleSelectStandard(opt)}
                    className={`w-full px-3 py-2 text-sm text-left rounded transition-colors ${
                      currentValue === opt
                        ? 'bg-[var(--color-primary)/15] text-[var(--color-primary)]'
                        : 'text-[var(--color-text-main)] hover:bg-[var(--color-bg-hover)]'
                    }`}
                  >
                    <span className="block truncate">{opt}</span>
                    {currentValue === opt && <span className="ml-2 float-right">✓</span>}
                  </button>
                ))}
                {hasOther && (
                  <button
                    type="button"
                    onClick={handleOpenOther}
                    className="w-full px-3 py-2 text-sm text-left rounded transition-colors text-[var(--color-warning)] hover:bg-[var(--color-warning-bg)]"
                  >
                    + Other
                  </button>
                )}
                {customValues.length > 0 && (
                  <>
                    <hr className="border-[var(--color-border)] my-1" />
                    {customValues.map((customValue, index) => (
                      <button
                        key={`custom-${index}`}
                        type="button"
                        onClick={() => handleSelectCustom(customValue)}
                        className={`w-full px-3 py-2 text-sm text-left rounded transition-colors ${
                          currentValue === customValue
                            ? 'bg-[var(--color-primary)/15] text-[var(--color-primary)]'
                            : 'text-[var(--color-text-main)] hover:bg-[var(--color-bg-hover)]'
                        }`}
                      >
                        <span className="block truncate">{customValue}</span>
                        {currentValue === customValue && <span className="ml-2 float-right">✓</span>}
                      </button>
                    ))}
                  </>
                )}
              </div>
            </div>,
            document.body
          )}

        {showOtherInput && typeof window !== 'undefined' && dropdownPosition &&
          createPortal(
            <div
              ref={dropdownRef}
              className="fixed z-[70] rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-dropdown)] backdrop-blur-sm p-2 shadow-xl"
              style={{
                top: dropdownPosition.top,
                left: dropdownPosition.left,
                width: dropdownPosition.width,
              }}
            >
              <div className="flex gap-2">
                <Input
                  type="text"
                  value={otherInputValue}
                  onChange={(e) => setOtherInputValue(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      handleAddCustom()
                    }
                  }}
                  placeholder="Enter value..."
                  maxLength={120}
                  autoFocus
                  className="flex-1 h-9 text-sm bg-[var(--color-bg-input)] border-[var(--color-border)]"
                />
                <button
                  type="button"
                  onClick={handleAddCustom}
                  className="h-9 px-3 text-sm text-[var(--color-text-on-primary)] bg-[var(--color-primary)] rounded hover:bg-[var(--color-primary-hover)] transition-colors"
                >
                  Add
                </button>
                <button
                  type="button"
                  onClick={handleCloseOther}
                  className="h-9 px-3 text-sm text-[var(--color-text-muted)] bg-[var(--color-bg-hover)] border border-[var(--color-border)] rounded hover:bg-[var(--color-bg-active)] transition-colors"
                >
                  Cancel
                </button>
              </div>
            </div>,
            document.body
          )}
      </div>

      {error && <p className="text-xs text-[var(--color-danger)]">{error}</p>}

      {/* Hidden inputs for form submission */}
      {selectedStandard && <input key={`${name}-standard`} type="hidden" name={name} value={selectedStandard} />}
      {hasCustomSelected && <input key={`${name}-custom`} type="hidden" name={name} value={selectedCustom} />}
    </div>
  )
}