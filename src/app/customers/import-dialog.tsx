'use client'

import { useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { X, Loader2, FileSpreadsheet, AlertCircle, CheckCircle, AlertTriangle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { toast } from 'sonner'
import {
  confirmCustomerImportAction,
  downloadCustomerTemplateAction,
  previewCustomerImportAction,
  type PreviewResult,
} from './import/actions'
import type { CustomerImportRow } from '@/lib/customer-import'

type Step = 'upload' | 'preview' | 'confirming' | 'result'

function getStatusBadge(status: string) {
  switch (status) {
    case 'new':
      return <Badge variant="default" className="text-green-700 bg-green-100 dark:bg-green-900/30 dark:text-green-400">New</Badge>
    case 'duplicate':
      return <Badge variant="secondary" className="text-yellow-700 bg-yellow-100 dark:bg-yellow-900/30 dark:text-yellow-400">Duplicate</Badge>
    case 'invalid':
      return <Badge variant="danger" className="text-red-700 bg-red-100 dark:bg-red-900/30 dark:text-red-400">Invalid</Badge>
    default:
      return null
  }
}

export function CustomerImportDialog({ open, onOpenChange, onSuccess }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSuccess?: () => void
}) {
  const router = useRouter()
  const [step, setStep] = useState<Step>('upload')
  const [previewRows, setPreviewRows] = useState<CustomerImportRow[]>([])
  const [counts, setCounts] = useState({ new: 0, duplicate: 0, invalid: 0 })
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [resultSummary, setResultSummary] = useState<{ companiesCreated: number; contactsCreated: number; skipped: number; errors: string[] } | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const reset = () => {
    setStep('upload')
    setPreviewRows([])
    setCounts({ new: 0, duplicate: 0, invalid: 0 })
    setPreviewError(null)
    setConfirming(false)
    setResultSummary(null)
  }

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
    const result: PreviewResult = await previewCustomerImportAction(file)
    if (result.error) {
      setPreviewError(result.error)
      return
    }
    setPreviewRows(result.rows)
    setCounts(result.counts)
    setStep('preview')
  }

  const handleConfirm = async () => {
    const newRows = previewRows.filter((r) => r.status === 'new')
    if (newRows.length === 0) {
      toast.error('No valid rows to import')
      return
    }
    setConfirming(true)
    const result = await confirmCustomerImportAction(newRows)
    setConfirming(false)
    if (result.error) {
      toast.error(result.error)
      return
    }
    setResultSummary(result)
    setStep('result')
    onSuccess?.()
    router.refresh()
  }

  const handleDownloadTemplate = async () => {
    const result = await downloadCustomerTemplateAction()
    if (result.error) {
      toast.error(result.error)
      return
    }
    const blob = new Blob([result.csv], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'customers-template.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="bg-white dark:bg-gray-900 rounded-xl shadow-xl w-full max-w-4xl max-h-[90vh] overflow-y-auto">
        <div className="p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-semibold">
              {step === 'upload' ? 'Import Customers' : step === 'preview' ? 'Preview Import' : 'Confirm Import'}
            </h2>
            <button onClick={() => { onOpenChange(false); reset() }} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200">
              <X className="h-5 w-5" />
            </button>
          </div>

          {step === 'upload' && (
            <div className="space-y-4">
              <p className="text-sm text-gray-500 dark:text-gray-400">
                Upload a CSV or XLSX file with company and contact data. Maximum 5MB. Existing companies and contacts will be matched and skipped.
              </p>
              <div className="border-2 border-dashed border-gray-300 dark:border-gray-600 rounded-lg p-8 text-center">
                <input
                  type="file"
                  ref={fileInputRef}
                  accept=".csv,.xlsx"
                  onChange={handleFileChange}
                  className="hidden"
                  id="customer-import-file"
                />
                <label htmlFor="customer-import-file" className="cursor-pointer">
                  <FileSpreadsheet className="h-12 w-12 mx-auto text-gray-400 mb-2" />
                  <p className="text-gray-600 dark:text-gray-400">Click or drag to upload CSV/XLSX</p>
                  <p className="text-xs text-gray-500 mt-1">CSV or XLSX, max 5MB</p>
                </label>
              </div>
              <div>
                <Button variant="outline" onClick={handleDownloadTemplate}>
                  Download CSV Template
                </Button>
              </div>
            </div>
          )}

          {step === 'preview' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h3 className="font-medium">Preview ({previewRows.length} rows)</h3>
                <div className="flex items-center gap-4 text-sm">
                  <span className="text-green-600"><CheckCircle className="h-4 w-4 inline mr-1" /> New: {counts.new}</span>
                  <span className="text-yellow-600"><AlertTriangle className="h-4 w-4 inline mr-1" /> Duplicate: {counts.duplicate}</span>
                  <span className="text-red-600"><AlertCircle className="h-4 w-4 inline mr-1" /> Invalid: {counts.invalid}</span>
                </div>
              </div>
              <div className="overflow-x-auto max-h-[400px]">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Row</TableHead>
                      <TableHead>Company</TableHead>
                      <TableHead>Contact</TableHead>
                      <TableHead>GST No</TableHead>
                      <TableHead>Phone</TableHead>
                      <TableHead>Email</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {previewRows.map((row, idx) => (
                      <TableRow key={idx} className={row.status === 'invalid' ? 'bg-red-50 dark:bg-red-900/20' : row.status === 'duplicate' ? 'bg-yellow-50 dark:bg-yellow-900/20' : ''}>
                        <TableCell>{row.row}</TableCell>
                        <TableCell className="font-medium">{row.companyName}</TableCell>
                        <TableCell>{row.contactPerson || '—'}</TableCell>
                        <TableCell>{row.gstin || '—'}</TableCell>
                        <TableCell>{row.phone || '—'}</TableCell>
                        <TableCell>{row.email || '—'}</TableCell>
                        <TableCell>
                          {getStatusBadge(row.status)}
                          {row.reason && <span className="text-xs text-gray-500 ml-1">({row.reason})</span>}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <div className="flex justify-end gap-2 pt-4 border-t">
                <Button variant="outline" onClick={() => setStep('upload')}>Back</Button>
                <Button onClick={() => setStep('confirming')} disabled={counts.new === 0}>
                  Confirm Import ({counts.new} new)
                </Button>
              </div>
            </div>
          )}

          {step === 'result' && resultSummary && (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-4 text-center">
                <div>
                  <div className="text-2xl font-bold text-green-600">{resultSummary.companiesCreated}</div>
                  <div className="text-sm text-gray-500">Companies created</div>
                </div>
                <div>
                  <div className="text-2xl font-bold text-green-600">{resultSummary.contactsCreated}</div>
                  <div className="text-sm text-gray-500">Contacts created</div>
                </div>
                <div>
                  <div className="text-2xl font-bold text-yellow-600">{resultSummary.skipped}</div>
                  <div className="text-sm text-gray-500">Skipped</div>
                </div>
              </div>
              {resultSummary.errors.length > 0 && (
                <div className="max-h-48 overflow-y-auto rounded border p-3 text-sm">
                  <ul className="space-y-1">
                    {resultSummary.errors.map((e, i) => (
                      <li key={i} className="text-gray-700 dark:text-gray-300">{e}</li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="flex justify-end gap-2 pt-4 border-t">
                <Button variant="outline" onClick={() => { reset(); setStep('upload') }}>Import another</Button>
                <Button onClick={() => { onOpenChange(false); reset() }}>Close</Button>
              </div>
            </div>
          )}
            {step === 'confirming' && (
            <div className="space-y-4 text-center py-8">
              <div className="mx-auto h-16 w-16 text-blue-500">
                <svg className="animate-spin h-full w-full" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
              </div>
              <p className="text-lg font-medium">Importing customers…</p>
              <p className="text-sm text-gray-500">Please wait while we create the customers.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export function CustomerImportTrigger() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button onClick={() => setOpen(true)}>Import</Button>
      <CustomerImportDialog open={open} onOpenChange={setOpen} />
    </>
  )
}