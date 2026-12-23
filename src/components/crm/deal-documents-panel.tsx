'use client'

import { useState, useCallback, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  Upload,
  Download,
  Trash2,
  X,
  FileText,
  FileCode,
  FileImage,
  FileSpreadsheet,
  FileVideo,
  FileAudio,
  AlertCircle,
  Loader2,
  ChevronDown,
  ChevronUp,
  Paperclip,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { uploadDealDocuments, listDealDocuments, deleteDealDocument, getDealDocumentForDownload, type DealDocumentItem } from '@/services/deal-document.service'
import type { DealDocumentKind } from '@/generated/prisma'

interface DealDocumentsPanelProps {
  dealId: string
  kind: DealDocumentKind
  title: string
  triggerLabel?: string
}

function FileIcon({ mimeType }: { mimeType: string }) {
  if (mimeType.startsWith('image/')) return <FileImage className="h-5 w-5 text-[var(--color-text-muted)]" />
  if (mimeType.startsWith('video/')) return <FileVideo className="h-5 w-5 text-[var(--color-text-muted)]" />
  if (mimeType.startsWith('audio/')) return <FileAudio className="h-5 w-5 text-[var(--color-text-muted)]" />
  if (mimeType.includes('spreadsheet') || mimeType.includes('excel') || mimeType === 'text/csv') return <FileSpreadsheet className="h-5 w-5 text-[var(--color-text-muted)]" />
  if (mimeType.includes('word') || mimeType.includes('document')) return <FileText className="h-5 w-5 text-[var(--color-text-muted)]" />
  if (mimeType.includes('pdf')) return <FileText className="h-5 w-5 text-[var(--color-text-muted)]" />
  if (mimeType.includes('powerpoint') || mimeType.includes('presentation')) return <FileCode className="h-5 w-5 text-[var(--color-text-muted)]" />
  if (mimeType.includes('zip') || mimeType.includes('rar') || mimeType.includes('7z') || mimeType.includes('gzip')) return <FileCode className="h-5 w-5 text-[var(--color-text-muted)]" />
  return <FileText className="h-5 w-5 text-[var(--color-text-muted)]" />
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

export function DealDocumentsPanel({ dealId, kind, title, triggerLabel }: DealDocumentsPanelProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [documents, setDocuments] = useState<DealDocumentItem[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [isUploading, setIsUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState<Record<string, { progress: number; error?: string }>>({})
  const [expandedId, setExpandedId] = useState<string | null>(null)

  const loadDocuments = useCallback(async () => {
    setIsLoading(true)
    try {
      const docs = await listDealDocuments(dealId, kind)
      setDocuments(docs)
    } catch (err) {
      toast.error('Failed to load documents')
    } finally {
      setIsLoading(false)
    }
  }, [dealId, kind])

  useEffect(() => {
    if (isOpen) {
      loadDocuments()
    }
  }, [isOpen, loadDocuments])

  const handleFilesSelected = async (files: FileList) => {
    const fileArray = Array.from(files)
    setIsUploading(true)
    const initialProgress: Record<string, { progress: number; error?: string }> = {}
    for (const file of fileArray) {
      initialProgress[file.name] = { progress: 0 }
    }
    setUploadProgress(initialProgress)

    try {
      const result = await uploadDealDocuments(dealId, kind, fileArray)

      for (const success of result.success) {
        toast.success(`Uploaded ${success.name}`)
      }
      for (const error of result.errors) {
        toast.error(`${error.file}: ${error.error}`)
        uploadProgress[error.file] = { progress: 100, error: error.error }
      }

      await loadDocuments()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Upload failed')
    } finally {
      setIsUploading(false)
      setUploadProgress({})
    }
  }

  const handleDownload = async (doc: DealDocumentItem) => {
    try {
      const result = await getDealDocumentForDownload(dealId, doc.id)
      if (result) {
        window.open(result.fileUrl, '_blank')
      } else {
        toast.error('Document not found')
      }
    } catch {
      toast.error('Download failed')
    }
  }

  const handleDelete = async (doc: DealDocumentItem) => {
    if (!confirm(`Delete "${doc.name}"? This cannot be undone.`)) return

    try {
      await deleteDealDocument(dealId, doc.id)
      toast.success('Document deleted')
      await loadDocuments()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Delete failed')
    }
  }

  const kindLabel = kind === 'DOCUMENT' ? 'Documents' : 'Specifications'

  return (
    <Sheet open={isOpen} onOpenChange={setIsOpen}>
      <SheetTrigger asChild>
        <Button variant="outline" size="sm" className="gap-1.5" disabled={!isOpen && isLoading}>
          <Paperclip className="h-4 w-4" />
          {triggerLabel ?? kindLabel}
          {isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
        </Button>
      </SheetTrigger>
      <SheetContent side="right" className="w-full max-w-md">
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
        </SheetHeader>
        <div className="flex flex-col h-[calc(100%-60px)]">
          <div className="border-b border-[var(--color-border)] p-4">
            <label className="flex items-center justify-center gap-2 w-full h-32 border-2 border-dashed border-[var(--color-border)] rounded-lg cursor-pointer bg-[var(--color-bg-hover)] transition-colors hover:border-[var(--color-primary)]" role="button" tabIndex={0} aria-label={`Upload ${kindLabel.toLowerCase()}`}>
              <input
                type="file"
                multiple
                accept={Array.from([
                  'application/pdf',
                  'application/msword',
                  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                  'application/vnd.ms-excel',
                  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                  'application/vnd.ms-powerpoint',
                  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
                  'text/plain',
                  'text/csv',
                  'text/markdown',
                  'application/zip',
                  'application/x-zip-compressed',
                  'application/x-rar-compressed',
                  'application/x-7z-compressed',
                  'application/gzip',
                  'image/jpeg',
                  'image/png',
                  'image/gif',
                  'image/webp',
                  'image/bmp',
                  'image/tiff',
                ]).join(',')}
                onChange={(e) => e.target.files && handleFilesSelected(e.target.files)}
                className="sr-only"
                aria-label={`Upload ${kindLabel.toLowerCase()}`}
                disabled={isUploading}
              />
              <div className="flex flex-col items-center gap-2 text-center p-4">
                <Upload className="h-8 w-8 text-[var(--color-text-muted)]" />
                <span className="text-sm font-medium text-[var(--color-text-main)]">Drag & drop or click to upload</span>
                <span className="text-xs text-[var(--color-text-muted)]">Max 10 files, 25MB each</span>
              </div>
            </label>
            {Object.keys(uploadProgress).length > 0 && (
              <div className="mt-4 space-y-2" role="status" aria-live="polite">
                {Object.entries(uploadProgress).map(([name, { progress, error }]) => (
                  <div key={name} className="flex items-center gap-2 text-sm">
                    <div className="flex-1 h-2 bg-[var(--color-bg-input)] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[var(--color-primary)] transition-all duration-300"
                        style={{ width: error ? '100%' : `${progress}%` }}
                      />
                    </div>
                    <span className="text-xs text-[var(--color-text-muted)] truncate max-w-[120px]">{name}</span>
                    {error && <AlertCircle className="h-4 w-4 text-[var(--color-danger)]" />}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex-1 overflow-hidden">
            {isLoading ? (
              <div className="flex items-center justify-center h-full">
                <Loader2 className="h-8 w-8 animate-spin text-[var(--color-primary)]" />
              </div>
            ) : documents.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-center p-8">
                <Paperclip className="h-12 w-12 text-[var(--color-text-muted)]/30 mb-3" />
                <p className="text-[var(--color-text-muted)]">No {kindLabel.toLowerCase()} uploaded yet</p>
                <p className="text-xs text-[var(--color-text-muted)]/70 mt-1">Drag & drop files above to get started</p>
              </div>
            ) : (
              <ScrollArea className="h-full p-4 space-y-2">
                {documents.map((doc) => (
                  <Card key={doc.id} className="flex items-center gap-3 p-3 hover:bg-[var(--color-bg-hover)] transition-colors">
                    <div className="flex items-center justify-center w-10 h-10 bg-[var(--color-bg-input)] rounded-lg shrink-0">
                      <FileIcon mimeType={doc.mimeType} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-[var(--color-text-main)] truncate">{doc.name}</p>
                      <div className="flex items-center gap-3 text-xs text-[var(--color-text-muted)] mt-0.5">
                        <span>{formatFileSize(doc.sizeBytes)}</span>
                        <span>{formatDate(doc.createdAt)}</span>
                        <span>{doc.uploadedByName}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        onClick={() => handleDownload(doc)}
                        aria-label={`Download ${doc.name}`}
                      >
                        <Download className="h-4 w-4" />
                      </Button>
                      {doc.canDelete && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-[var(--color-danger)] hover:bg-[var(--color-danger-bg)]/10"
                          onClick={() => handleDelete(doc)}
                          aria-label={`Delete ${doc.name}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  </Card>
                ))}
              </ScrollArea>
            )}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  )
}