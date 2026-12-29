'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Input } from '@/components/ui/input'
import { Check, ChevronDown, X } from 'lucide-react'

interface Option {
  value: string
  label: string
}

interface Props {
  options: Option[]
  value: string
  onChange: (value: string) => void
  placeholder?: string
  disabled?: boolean
  loading?: boolean
  allowCustom?: boolean
  customLabel?: (text: string) => string
  maxResults?: number
  className?: string
}

function normalize(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

function filterOptions(options: Option[], query: string, max: number): Option[] {
  const q = normalize(query.trim())
  if (!q) return options.slice(0, max)
  const starts: Option[] = []
  const contains: Option[] = []
  for (const o of options) {
    const n = normalize(o.label)
    if (n.startsWith(q)) starts.push(o)
    else if (n.includes(q)) contains.push(o)
  }
  return [...starts, ...contains].slice(0, max)
}

export function SearchableSelect({
  options,
  value,
  onChange,
  placeholder = 'Select...',
  disabled = false,
  loading = false,
  allowCustom = false,
  customLabel,
  maxResults = 100,
  className = '',
}: Props) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [highlight, setHighlight] = useState(0)
  const [pos, setPos] = useState({ top: 0, left: 0, width: 0, up: false })
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const filtered = useMemo(() => filterOptions(options, query, maxResults), [options, query, maxResults])

  const selectedLabel = useMemo(() => options.find(o => o.value === value)?.label ?? value, [options, value])

  const computePos = useCallback(() => {
    const el = triggerRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const spaceBelow = window.innerHeight - rect.bottom
    const up = spaceBelow < 300 && rect.top > 300
    setPos({
      top: up ? rect.top - 8 : rect.bottom + 4,
      left: rect.left,
      width: rect.width,
      up,
    })
  }, [])

  const openPanel = useCallback(() => {
    if (disabled) return
    computePos()
    setOpen(true)
    setQuery('')
    setHighlight(0)
  }, [disabled, computePos])

  const closePanel = useCallback(() => {
    setOpen(false)
    setQuery('')
  }, [])

  useEffect(() => {
    if (!open) return
    const onDocClick = (e: MouseEvent) => {
      if (panelRef.current?.contains(e.target as Node)) return
      if (triggerRef.current?.contains(e.target as Node)) return
      closePanel()
    }
    const onScroll = () => computePos()
    const onResize = () => computePos()
    document.addEventListener('mousedown', onDocClick)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onResize)
    setTimeout(() => inputRef.current?.focus(), 0)
    return () => {
      document.removeEventListener('mousedown', onDocClick)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onResize)
    }
  }, [open, closePanel, computePos])

  const select = useCallback((v: string) => {
    onChange(v)
    closePanel()
  }, [onChange, closePanel])

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setHighlight(h => Math.min(h + 1, filtered.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setHighlight(h => Math.max(h - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const opt = filtered[highlight]
      if (opt) select(opt.value)
      else if (allowCustom && query.trim()) select(query.trim())
    } else if (e.key === 'Escape') {
      closePanel()
    }
  }

  const showCustom = allowCustom && query.trim() && !filtered.some(o => normalize(o.label) === normalize(query.trim()))

  const panel = open ? (
    <div
      ref={panelRef}
      style={{
        position: 'fixed',
        top: pos.up ? undefined : pos.top,
        bottom: pos.up ? window.innerHeight - pos.top : undefined,
        left: pos.left,
        width: pos.width,
        zIndex: 100,
        backgroundColor: 'var(--color-bg-dropdown)',
        color: 'var(--color-text-main)',
        border: '1px solid var(--color-border)',
        boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
      }}
    >
      <div className="p-2 border-b border-[var(--color-border)]">
        <Input
          ref={inputRef}
          value={query}
          onChange={(e) => { setQuery(e.target.value); setHighlight(0) }}
          onKeyDown={onKeyDown}
          placeholder="Search..."
          className="h-8"
        />
      </div>
      <div className="max-h-[260px] overflow-y-auto py-1">
        {loading && <div className="px-3 py-2 text-sm text-[var(--color-text-muted)]">Loading...</div>}
        {!loading && filtered.length === 0 && !showCustom && (
          <div className="px-3 py-2 text-sm text-[var(--color-text-muted)]">No results</div>
        )}
        {filtered.map((o, i) => (
          <button
            key={o.value}
            type="button"
            onClick={() => select(o.value)}
            onMouseEnter={() => setHighlight(i)}
            className={`w-full text-left px-3 py-1.5 text-sm flex items-center justify-between ${i === highlight ? 'bg-[var(--color-bg-hover)]' : ''} ${o.value === value ? 'bg-[var(--color-bg-hover)] font-medium' : ''}`}
          >
            <span className="truncate">{o.label}</span>
            {o.value === value && <Check className="h-4 w-4 shrink-0" />}
          </button>
        ))}
        {showCustom && (
          <button
            type="button"
            onClick={() => select(query.trim())}
            className="w-full text-left px-3 py-1.5 text-sm italic text-[var(--color-primary)]"
          >
            {customLabel ? customLabel(query.trim()) : `Use "${query.trim()}"`}
          </button>
        )}
      </div>
    </div>
  ) : null

  return (
    <div className={`relative ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={() => (open ? closePanel() : openPanel())}
        className="h-9 w-full rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm text-left flex items-center justify-between disabled:opacity-50"
      >
        <span className={`truncate ${value ? '' : 'text-[var(--color-text-muted)]'}`}>
          {value ? selectedLabel : placeholder}
        </span>
        <div className="flex items-center gap-1">
          {value && !disabled && (
            <span
              onClick={(e) => { e.stopPropagation(); onChange('') }}
              className="p-0.5 rounded hover:bg-[var(--color-surface-hover)]"
            >
              <X className="h-3.5 w-3.5" />
            </span>
          )}
          <ChevronDown className="h-4 w-4 opacity-60" />
        </div>
      </button>
      {typeof document !== 'undefined' && createPortal(panel, document.body)}
    </div>
  )
}
