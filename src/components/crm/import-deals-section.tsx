'use client'

import { Upload, AlertTriangle, CheckCircle2, FileSpreadsheet, Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { SHEET_ACCEPTED_EXTENSIONS } from '@/lib/sheet-import'
import {
  downloadDealsCsvTemplate,
  downloadDealsXlsxTemplate,
  useDealsImport,
} from './use-deals-import'

export function ImportDealsSection() {
  const { inputRef, pending, result, fileName, handleFile } = useDealsImport()

  return (
    <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-hover)] p-6 space-y-4">
      <p className="text-sm text-[var(--color-text-muted)]">
        Upload an <span className="text-[var(--color-text-main)]">.xlsx</span> or{' '}
        <span className="text-[var(--color-text-main)]">.csv</span> file. Only{' '}
        <code className="text-[var(--color-text-main)]">Name</code> is required; every other column is matched by
        name, so <code className="text-[var(--color-text-main)]">Customer Name</code>,{' '}
        <code className="text-[var(--color-text-main)]">Contact Person</code>,{' '}
        <code className="text-[var(--color-text-main)]">Products Discussed</code>,{' '}
        <code className="text-[var(--color-text-main)]">CDA Status / date</code> and{' '}
        <code className="text-[var(--color-text-main)]">Next Follow-up</code> are all recognised. Rows land at{' '}
        <code className="text-[var(--color-text-main)]">NEW</code> unless a Status column maps them to a later
        stage. Up to 1,000 rows per file.
      </p>

      <div className="flex gap-2">
        <Button
          variant="ghost"
          size="sm"
          className="flex-1 gap-1.5"
          onClick={() => void downloadDealsXlsxTemplate()}
        >
          <FileSpreadsheet className="h-3.5 w-3.5" />
          .xlsx template
        </Button>
        <Button variant="ghost" size="sm" className="flex-1 gap-1.5" onClick={downloadDealsCsvTemplate}>
          <Download className="h-3.5 w-3.5" />
          .csv template
        </Button>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept={SHEET_ACCEPTED_EXTENSIONS.join(',')}
        className="hidden"
        onChange={(e) => {
          handleFile(e.target.files)
          e.target.value = ''
        }}
      />
      <Button className="w-full gap-1.5" disabled={pending} onClick={() => inputRef.current?.click()}>
        <Upload className="h-3.5 w-3.5" />
        {pending ? 'Importing…' : fileName ? `Re-select file (${fileName})` : 'Choose .xlsx or .csv file'}
      </Button>
      <p className="text-[11px] text-[var(--color-text-muted)]">
        The legacy .xls format is not supported — save as .xlsx or .csv.
      </p>

      {result && (
        <Card className="bg-[var(--color-bg-hover)] border-[var(--color-border)] p-3 space-y-2">
          {result.error ? (
            <p className="text-sm text-[var(--color-danger)] flex items-start gap-1.5">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              {result.error}
            </p>
          ) : (
            <>
              <p className="text-sm text-[var(--color-success)] flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4" />
                Imported {result.created} project{result.created === 1 ? '' : 's'}
                {result.skipped > 0 ? `, skipped ${result.skipped}` : ''}.
              </p>
              {result.warnings.length > 0 && (
                <ul className="text-xs text-[var(--color-warning)]/80 space-y-1">
                  {result.warnings.map((w, i) => (
                    <li key={i}>Row {w.row}: {w.message}</li>
                  ))}
                </ul>
              )}
              {result.notes.length > 0 && (
                <ul className="text-xs text-[var(--color-text-muted)] space-y-1">
                  {result.notes.map((note, i) => (
                    <li key={i}>{note}</li>
                  ))}
                </ul>
              )}
              {result.rowErrors.length > 0 && (
                <ul className="text-xs text-[var(--color-text-muted)] space-y-1 max-h-32 overflow-y-auto">
                  {result.rowErrors.map((e, i) => (
                    <li key={i}>
                      Row {e.row}: {e.message}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </Card>
      )}
    </div>
  )
}