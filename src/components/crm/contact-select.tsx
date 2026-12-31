'use client'

import { useState, useRef, useEffect } from 'react'
import { ChevronDown, Plus, User, X } from 'lucide-react'
import { createPortal } from 'react-dom'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'

/**
 * Dropdown of existing contacts with an "Other" option to type a new email.
 * Other is shown as a separate button that opens a text input when clicked.
 * Uses contact ID as the value (not email) since email can be null or shared.
 */
export function ContactSelect({
  contacts,
  companyId,
  defaultValue = '',
  placeholder = 'Select a contact or type an email',
  onChange,
  onContactSelect,
}: {
  contacts: { id: string; name: string; email?: string | null; phone?: string | null; companyId?: string | null }[]
  companyId?: string
  defaultValue?: string
  placeholder?: string
  onChange?: (value: string) => void
  onContactSelect?: (contact: { id: string; name: string; email?: string | null; phone?: string | null }) => void
}) {
  const [isOpen, setIsOpen] = useState(false)
  const [showOtherInput, setShowOtherInput] = useState(false)
  const [otherInputValue, setOtherInputValue] = useState('')
  const [selectedValue, setSelectedValue] = useState<string>(() => {
    if (defaultValue) {
      const found = contacts.find((c) => c.id === defaultValue)
      return found ? found.id : defaultValue
    }
    return ''
  })
  const buttonRef = useRef<HTMLButtonElement>(null)
  const [dropdownPosition, setDropdownPosition] = useState<{ top: number; left: number; width: number } | null>(null)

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

  // Update selectedValue when defaultValue prop changes
  useEffect(() => {
    if (defaultValue) {
      const found = contacts.find((c) => c.id === defaultValue)
      setSelectedValue(found ? found.id : defaultValue)
    } else {
      setSelectedValue('')
    }
  }, [defaultValue, contacts])

  // Clear selection if selected contact is no longer in filtered list (e.g., companyId changed)
  useEffect(() => {
    if (selectedValue && companyId) {
      const found = contacts.find((c) => c.id === selectedValue && c.companyId === companyId)
      if (!found) {
        setSelectedValue('')
      }
    }
  }, [companyId, contacts, selectedValue])

  const dropdownRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!isOpen && !showOtherInput) return
    function handleScroll(event: Event) {
      const target = event.target as Node | null
      if (target && dropdownRef.current && dropdownRef.current.contains(target)) return
      if (target && buttonRef.current && buttonRef.current.contains(target)) return
      setIsOpen(false)
      setShowOtherInput(false)
    }
    document.addEventListener('scroll', handleScroll, { capture: true })
    window.addEventListener('resize', handleScroll)
    return () => {
      document.removeEventListener('scroll', handleScroll, { capture: true })
      window.removeEventListener('resize', handleScroll)
    }
  }, [isOpen, showOtherInput])

  const handleToggle = () => {
    setIsOpen((prev) => !prev)
    setShowOtherInput(false)
  }

  const handleSelectStandard = (contact: { id: string; name: string; email?: string | null; phone?: string | null }) => {
    setSelectedValue(contact.id)
    setIsOpen(false)
    onChange?.(contact.id)
    onContactSelect?.(contact)
  }

  const handleOpenOther = () => {
    setIsOpen(false)
    setShowOtherInput(true)
  }

  const handleAddCustom = () => {
    const trimmed = otherInputValue.trim()
    if (!trimmed) return
    // For custom email, generate a synthetic ID
    const customId = `custom:${trimmed}`
    setSelectedValue(customId)
    setOtherInputValue('')
    setShowOtherInput(false)
    onChange?.(customId)
  }

  const handleOtherKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      handleAddCustom()
    }
  }

  const handleCloseOther = () => {
    setShowOtherInput(false)
    setOtherInputValue('')
  }

  // Filter contacts by company if companyId is provided
  const filteredContacts = companyId
    ? contacts.filter(c => c.companyId === companyId)
    : contacts

  const displayValue = selectedValue
    ? (() => {
        const found = contacts.find(c => c.id === selectedValue)
        if (found) return found.name
        if (selectedValue.startsWith('custom:')) return selectedValue.slice(7)
        return selectedValue
      })()
    : ''

  return (
    <>
      <div className="relative">
        <button
          ref={buttonRef}
          type="button"
          onClick={handleToggle}
          className={`w-full min-h-9 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-input)] px-3 py-1.5 text-sm text-left text-[var(--color-text-main)] placeholder:[var(--color-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--color-ring)] transition-colors flex items-center justify-between gap-2 hover:border-[var(--color-border-strong)] hover:bg-[var(--color-bg-hover)]`}
        >
          {selectedValue ? (
            <div className="flex items-center gap-1.5 flex-wrap flex-1">
              <Badge variant="neutral" className="gap-1 h-5 px-2 py-0.5 text-xs">
                <User className="h-3 w-3" />
                <span className="truncate max-w-[180px]">{displayValue}</span>
                <X className="h-3 w-3 cursor-pointer hover:text-[var(--color-danger)]" onClick={(e) => { e.stopPropagation(); setSelectedValue(''); setIsOpen(false); onChange?.('') }} />
              </Badge>
            </div>
          ) : (
            <span className="text-[var(--color-text-muted)]">{placeholder}</span>
          )}
          <ChevronDown className={`h-4 w-4 shrink-0 text-[var(--color-text-muted)] transition-transform ${isOpen ? 'rotate-180' : ''}`} />
        </button>

        {isOpen && !showOtherInput && typeof window !== 'undefined' && dropdownPosition &&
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
                {filteredContacts.map((contact) => (
                  <button
                    key={contact.id}
                    type="button"
                    onClick={() => handleSelectStandard(contact)}
                    className={`w-full px-3 py-2 text-sm text-left rounded transition-colors ${
                      selectedValue === contact.id
                        ? 'bg-[var(--color-primary)/15] text-[var(--color-primary)]'
                        : 'text-[var(--color-text-main)] hover:bg-[var(--color-bg-hover)]'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <User className="h-4 w-4 text-[var(--color-text-muted)]" />
                      <span className="truncate">{contact.name} {contact.email ? `(${contact.email})` : ''}</span>
                    </span>
                    {selectedValue === contact.id && <span className="ml-2">✓</span>}
                  </button>
                ))}
                <hr className="border-[var(--color-border)] my-1" />
                <button
                  type="button"
                  onClick={handleOpenOther}
                  className="w-full px-3 py-2 text-sm text-left rounded transition-colors text-[var(--color-warning)] hover:bg-[var(--color-warning-bg)] flex items-center gap-2"
                >
                  <Plus className="h-4 w-4" />
                  <span>+ Add Custom Email</span>
                </button>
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
                  type="email"
                  value={otherInputValue}
                  onChange={(e) => setOtherInputValue(e.target.value)}
                  onKeyDown={handleOtherKeyDown}
                  placeholder="Enter email address..."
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

      <input type="hidden" name="contact" value={selectedValue} />
    </>
  )
}