'use client'

import { useState, useRef, useTransition } from 'react'
import { X, Loader2, FileSpreadsheet, AlertCircle, CheckCircle, AlertTriangle, ChevronDown, ChevronUp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { toast } from 'sonner'
import { importProductsPreviewAction, confirmProductsImportAction, downloadTemplateAction } from './actions'
import { Table, TableHeader, TableBody, TableRow, TableCell, TableHead } from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'

function formatCurrency(value: number): string {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(value)
}

interface ImportDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSuccess: () => void
}

interface PreviewRow {
  row: number
  name: string
  sku?: string
  category?: string
  grade?: string
  variant?: string
  unit?: string
  defaultUnitPrice?: number
  unitCost?: number
  unitPrice?: number
  description?: string
  isActive: boolean
  status: 'new' | 'duplicate' | 'invalid'
  reason?: string
}

export function ImportDialog({ open, onOpenChange, onSuccess }: ImportDialogProps) {
  const [step, setStep] = useState<'upload' | 'preview' | 'confirming'>('upload')
  const [previewRows, setPreviewRows] = useState<Array<{
    row: number
    name: string
    sku?: string
    category?: string
    grade?: string
    variant?: string
    unit?: string
    defaultUnitPrice?: number
    unitCost?: number
    unitPrice?: number
    description?: string
    isActive: boolean
    status: 'new' | 'duplicate' | 'invalid'
    reason?: string
  }>>([])
  const [counts, setCounts] = useState({ new: 0, duplicate: 0, invalid: 0 })
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [, startTransition] = useTransition()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (!file.name.endsWith('.csv') && !file.name.endsWith('.xlsx')) {
      toast.error('Please select a CSV or XLSX file')
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('File size must be less than 5MB')
      return
    }

    setPreviewError(null)
    setPreviewRows([])
    setCounts({ new: 0, duplicate: 0, invalid: 0 })
    const { importProductsPreviewAction } = await import('@/app/products/actions')
    const result = await importProductsPreviewAction(file)
    if (result.error) {
      setPreviewError(result.error)
      return
    }
    setPreviewRows(result.rows)
    setCounts(result.counts)
    setStep('preview')
  }

  const handleConfirm = async () => {
    const newRows = previewRows.filter(r => r.status === 'new')
    if (newRows.length === 0) {
      toast.error('No valid rows to import')
      return
    }
    setConfirming(true)
    const { confirmProductsImportAction } = await import('@/app/products/actions')
    const result = await confirmProductsImportAction(newRows.map(r => ({
      name: r.name,
      sku: r.sku,
      category: r.category,
      grade: r.grade,
      variant: r.variant,
      unit: r.unit,
      defaultUnitPrice: r.defaultUnitPrice,
      unitCost: r.unitCost,
      unitPrice: r.unitPrice,
      description: r.description,
      isActive: r.isActive,
    })))
    if (result.errors.length > 0) {
      toast.error(`Import completed with ${result.errors.length} errors`)
    }
    toast.success(`${result.created} products created${result.skipped ? `, ${result.skipped} skipped` : ''}`)
    onOpenChange(false)
  }

  const handleDownloadTemplate = async () => {
    const result = await downloadTemplateAction()
    const blob = new Blob([result.csv], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'products-template.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'new': return <Badge variant="default" className="text-green-700 bg-green-100 dark:bg-green-900/30 dark:text-green-400">New</Badge>
      case 'duplicate': return <Badge variant="secondary" className="text-yellow-700 bg-yellow-100 dark:bg-yellow-900/30 dark:text-yellow-400">Duplicate</Badge>
      case 'invalid': return <Badge variant="danger" className="text-red-700 bg-red-100 dark:bg-red-900/30 dark:text-red-400">Invalid</Badge>
      default: return null
    }
  }

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="bg-[var(--color-bg-card)] text-[var(--color-text-main)] rounded-xl shadow-xl w-full max-w-4xl max-h-[90vh] overflow-y-auto">
        <div className="p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-semibold">{step === 'upload' ? 'Import Products' : step === 'preview' ? 'Preview Import' : 'Confirm Import'}</h2>
            <button onClick={() => { onOpenChange(false); setStep('upload'); }} className="text-[var(--color-text-muted)] hover:text-[var(--color-text-main)]">
              <X className="h-5 w-5" />
            </button>
          </div>

          {step === 'upload' && (
            <div className="space-y-4">
              <p className="text-sm text-[var(--color-text-muted)]">
                Upload a CSV or XLSX file with product data. Maximum 5MB.
              </p>
              <div className="border-2 border-dashed border-gray-300 dark:border-gray-600 rounded-lg p-8 text-center">
                <input
                  type="file"
                  ref={e => { if (e) e.style.display = 'none' }}
                  accept=".csv,.xlsx"
                  onChange={handleFileChange}
                  id="import-file"
                />
                <label htmlFor="file-upload" className="cursor-pointer">
                  <FileSpreadsheet className="h-12 w-12 mx-auto text-[var(--color-text-muted)] mb-2" />
                  <p className="text-[var(--color-text-muted)]">Click or drag to upload CSV/XLSX</p>
                  <p className="text-xs text-[var(--color-text-muted)] mt-1">CSV or XLSX, max 5MB</p>
                </label>
                <input type="file" id="file-upload" accept=".csv,.xlsx" onChange={handleFileChange} className="hidden" />
              </div>
              <div className="flex gap-2">
                <Button variant="outline" onClick={handleDownloadTemplate}>
                  Download CSV Template
                </Button>
              </div>
            </div>
          )}

          {step === 'preview' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-medium">Preview ({previewRows.length} rows)</h3>
                <div className="flex items-center gap-4 text-sm">
                  <span className="text-green-600"><CheckCircle className="h-4 w-4 inline mr-1" /> New: {counts.new}</span>
                  <span className="text-yellow-600"><AlertTriangle className="h-4 w-4 inline mr-1" /> Duplicate: {counts.duplicate}</span>
                  <span className="text-red-600"><AlertCircle className="h-4 w-4 inline mr-1" /> Invalid: {counts.invalid}</span>
                </div>
              </div>
              <div className="overflow-x-auto max-h-[400px]">
                <table className="w-full text-sm">
                  <thead className="bg-[var(--color-bg-hover)]">
                    <tr>
                      <th className="px-3 py-2 text-left">Row</th>
                      <th className="px-3 py-2 text-left">Name</th>
                      <th className="px-3 py-2 text-left">SKU</th>
                      <th className="px-3 py-2 text-left">Category</th>
                      <th className="px-3 py-2 text-left">Grade</th>
                      <th className="px-3 py-2 text-left">Variant</th>
                      <th className="px-3 py-2 text-left">Unit</th>
                      <th className="px-3 py-2 text-right">Default Price</th>
                      <th className="px-3 py-2 text-right">Cost</th>
                      <th className="px-3 py-2 text-right">Price</th>
                      <th className="px-3 py-2 text-left">Status</th>
                    </tr>
                  </thead>
                    <tbody>
                      {previewRows.map((row, idx) => (
                        <tr key={idx} className={`border-t ${row.status === 'invalid' ? 'bg-red-50 dark:bg-red-900/20' : row.status === 'duplicate' ? 'bg-yellow-50 dark:bg-yellow-900/20' : ''}`}>
                          <td className="px-3 py-2">{row.row}</td>
                          <td className="font-medium">{row.name}</td>
                          <td>{row.sku ?? '—'}</td>
                          <td>{row.category ?? '—'}</td>
                          <td>{row.grade ?? '—'}</td>
                          <td>{row.variant ?? '—'}</td>
                          <td>{row.unit ?? 'kg'}</td>
                          <td className="text-right">{row.defaultUnitPrice !== undefined ? `$${row.defaultUnitPrice.toFixed(2)}` : '—'}</td>
                          <td className="text-right">{row.unitCost !== undefined ? `$${row.unitCost.toFixed(2)}` : '—'}</td>
                          <td className="text-right">{row.unitPrice !== undefined ? `$${row.unitPrice.toFixed(2)}` : '—'}</td>
                          <td>{getStatusBadge(row.status)} {row.reason && <span className="text-xs text-[var(--color-text-muted)] ml-1">({row.reason})</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="flex justify-end gap-2 pt-4 border-t">
                  <Button variant="outline" onClick={() => setStep('upload')}>Back</Button>
                  <Button onClick={() => setStep('confirming')} disabled={counts.new === 0}>
                    Confirm Import ({counts.new} new)
                  </Button>
                </div>
              </div>
            )}

          {step === 'confirming' && (
            <div className="space-y-4 text-center">
              <div className="mx-auto h-16 w-16 text-blue-500">
                <svg className="animate-spin h-full w-full" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" /></svg>
              </div>
              <p className="text-lg font-medium">Importing products…</p>
              <p className="text-sm text-[var(--color-text-muted)]">Please wait while we create the products.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}