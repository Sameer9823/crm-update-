'use client'

import { useState, useRef, useEffect } from 'react'
import { ChevronDown, Plus, Building2, X } from 'lucide-react'
import { createPortal } from 'react-dom'
import { Badge } from '@/components/ui/badge'

/**
 * Dropdown of existing companies with an "Other" option to type a new name.
 * Other is shown as a separate button that opens a text input when clicked.
 * Picking an existing company passes its ID to onChange; typing a new name
 * or clearing passes an empty string. The displayed value is always the name.
 */
export function CompanySelect({
  companies,
  defaultValue = '',
  placeholder = 'Select a company or type a new one',
  onChange,
  disabled = false,
}: {
  companies: { id: string; name: string }[]
  defaultValue?: string
  placeholder?: string
  onChange?: (value: string) => void
  disabled?: boolean
}) {
  const [isOpen, setIsOpen] = useState(false)
  const [otherInputValue, setOtherInputValue] = useState(defaultValue ?? '')
  const [selectedValue, setSelectedValue] = useState<string>(() => {
    if (defaultValue) {
      const found = companies.find((c) => c.id === defaultValue)
      if (found) return found.name
      const foundByName = companies.find((c) => c.name.toLowerCase() === defaultValue.toLowerCase())
      return foundByName ? foundByName.name : defaultValue
    }
    return ''
  })
  const [selectedId, setSelectedId] = useState<string>(() => {
    if (defaultValue) {
      const found = companies.find((c) => c.id === defaultValue)
      if (found) return found.id
      const foundByName = companies.find((c) => c.name.toLowerCase() === defaultValue.toLowerCase())
      return foundByName ? foundByName.id : ''
    }
    return ''
  })
  const buttonRef = useRef<HTMLButtonElement>(null)
  const [dropdownPosition, setDropdownPosition] = useState<{ top: number; left: number; width: number } | null>(null)

  useEffect(() => {
    if (isOpen && buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect()
      setDropdownPosition({
        top: rect.bottom + 4,
        left: rect.left,
        width: rect.width,
      })
    } else {
      setDropdownPosition(null)
    }
  }, [isOpen])

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      const target = event.target as Node | null
      if (target && buttonRef.current && buttonRef.current.contains(target)) return
      setIsOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  // Update selectedValue when defaultValue prop changes
  useEffect(() => {
    if (defaultValue) {
      const found = companies.find((c) => c.id === defaultValue)
      if (found) {
        setSelectedValue(found.name)
        setSelectedId(found.id)
      } else {
        const foundByName = companies.find((c) => c.name.toLowerCase() === defaultValue.toLowerCase())
        if (foundByName) {
          setSelectedValue(foundByName.name)
          setSelectedId(foundByName.id)
        } else {
          setSelectedValue(defaultValue)
          setSelectedId('')
        }
      }
    } else {
      setSelectedValue('')
      setSelectedId('')
    }
  }, [defaultValue, companies])

  const handleToggle = () => {
    setIsOpen((prev) => !prev)
  }

  const handleSelectStandard = (company: { id: string; name: string }) => {
    setSelectedValue(company.name)
    setSelectedId(company.id)
    setIsOpen(false)
    onChange?.(company.id)
  }

  const handleAddCustom = () => {
    const trimmed = otherInputValue.trim()
    if (!trimmed) return
    setSelectedValue(trimmed)
    setSelectedId('')
    setOtherInputValue('')
    setIsOpen(false)
    onChange?.('')
  }

  const handleOtherKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      handleAddCustom()
    }
  }

  const handleClear = () => {
    setSelectedValue('')
    setSelectedId('')
    setIsOpen(false)
    onChange?.('')
  }

  return (
    <>
      <div className="relative">
        <button
          ref={buttonRef}
          type="button"
          onClick={handleToggle}
          disabled={disabled}
          className={`w-full min-h-9 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-input)] px-3 py-1.5 text-sm text-left text-[var(--color-text-main)] placeholder:[var(--color-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--color-ring)] transition-colors flex items-center justify-between gap-2 hover:border-[var(--color-border-strong)] hover:bg-[var(--color-bg-hover)] ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
        >
          {selectedValue ? (
            <div className="flex items-center gap-1.5 flex-wrap flex-1">
              <Badge variant="neutral" className="gap-1 h-5 px-2 py-0.5 text-xs">
                <Building2 className="h-3 w-3" />
                <span className="truncate max-w-[180px]">{selectedValue}</span>
                <X className="h-3 w-3 cursor-pointer hover:text-[var(--color-danger)]" onClick={(e) => { e.stopPropagation(); handleClear() }} />
              </Badge>
            </div>
          ) : (
            <span className="text-[var(--color-text-muted)]">{placeholder}</span>
          )}
          <ChevronDown className={`h-4 w-4 shrink-0 text-[var(--color-text-muted)] transition-transform`} />
        </button>

        {isOpen && typeof window !== 'undefined' && dropdownPosition &&
          createPortal(
            <div
              className="fixed z-[60] rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-dropdown)] backdrop-blur-sm p-2 shadow-xl overflow-y-auto overscroll-contain"
              style={{
                top: dropdownPosition.top,
                left: dropdownPosition.left,
                width: dropdownPosition.width,
                maxHeight: '320px',
              }}
            >
              <div className="space-y-1">
                {companies.map((company) => (
                  <button
                    key={company.id}
                    type="button"
                    onClick={() => handleSelectStandard(company)}
                    disabled={disabled}
                    className={`w-full px-3 py-2 text-sm text-left rounded transition-colors ${
                      selectedId === company.id
                        ? 'bg-[var(--color-primary)/15] text-[var(--color-primary)]'
                        : 'text-[var(--color-text-main)] hover:bg-[var(--color-bg-hover)]'
                    } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
                  >
                    <span className="flex items-center gap-2">
                      <Building2 className="h-4 w-4 text-[var(--color-text-muted)]" />
                      <span className="truncate">{company.name}</span>
                    </span>
                    {selectedId === company.id && <span className="ml-2">✓</span>}
                  </button>
                ))}
                <hr className="border-[var(--color-border)] my-1" />
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  disabled={disabled}
                  className="w-full px-3 py-2 text-sm text-left rounded transition-colors text-[var(--color-warning)] hover:bg-[var(--color-warning-bg)] flex items-center gap-2"
                >
                  <Plus className="h-4 w-4" />
                  <span>+ Add New Company</span>
                </button>
              </div>
            </div>,
            document.body
          )}

        {isOpen && dropdownPosition &&
          createPortal(
            <div
              className="fixed z-[70] rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-dropdown)] backdrop-blur-sm p-2 shadow-xl"
              style={{
                top: dropdownPosition.top,
                left: dropdownPosition.left,
                width: dropdownPosition.width,
              }}
            >
              <div className="flex gap-2">
                <input
                  type="text"
                  value={otherInputValue}
                  onChange={(e) => setOtherInputValue(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      const trimmed = otherInputValue.trim()
                      if (trimmed) {
                        setSelectedValue(trimmed)
                        setSelectedId('')
                        setOtherInputValue('')
                        setIsOpen(false)
                        onChange?.('')
                      }
                    }
                  }}
                  placeholder="Enter company name..."
                  maxLength={120}
                  autoFocus
                  disabled={disabled}
                  className="flex-1 h-9 text-sm bg-[var(--color-bg-input)] border-[var(--color-border)]"
                />
                <button
                  type="button"
                  onClick={() => {
                    const trimmed = otherInputValue.trim()
                    if (trimmed) {
                      setSelectedValue(trimmed)
                      setSelectedId('')
                      setOtherInputValue('')
                      setIsOpen(false)
                      onChange?.('')
                    }
                  }}
                  disabled={disabled}
                  className="h-9 px-3 text-sm text-[var(--color-text-on-primary)] bg-[var(--color-primary)] rounded hover:bg-[var(--color-primary-hover)] transition-colors"
                >
                  Add
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOtherInputValue('')
                    setIsOpen(false)
                  }}
                  disabled={disabled}
                  className="h-9 px-3 text-sm text-[var(--color-text-muted)] bg-[var(--color-bg-hover)] border border-[var(--color-border)] rounded hover:bg-[var(--color-bg-active)] transition-colors"
                >
                  Cancel
                </button>
              </div>
            </div>,
            document.body
          )}
      </div>

      <input type="hidden" name="company" value={selectedValue} />
      <input type="hidden" name="companyId" value={selectedId} />
    </>
  )
}