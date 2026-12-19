'use client'

import { useState, useCallback } from 'react'
import { useDropzone } from 'react-dropzone'
import { Upload, X, FileText, Image, File, Loader2 } from 'lucide-react'
import { Button } from './button'
import { Card } from './card'

interface FileUploadProps {
  onFilesChange: (files: File[]) => void
  onRemove?: (index: number) => void
  acceptedTypes?: string[]
  maxFiles?: number
  maxSizeMB?: number
  files?: File[]
  disabled?: boolean
  className?: string
}

export function FileUpload({
  onFilesChange,
  onRemove,
  acceptedTypes = ['application/pdf', 'image/*', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  maxFiles = 10,
  maxSizeMB = 25,
  files = [],
  disabled = false,
  className = '',
}: FileUploadProps) {
  const [uploading, setUploading] = useState(false)
  const [errors, setErrors] = useState<string[]>([])

  const validateFile = (file: File): string | null => {
    if (file.size > maxSizeMB * 1024 * 1024) {
      return `File "${file.name}" exceeds maximum size of ${maxSizeMB}MB`
    }
    const isAccepted = acceptedTypes.some(type => {
      if (type.endsWith('/*')) {
        return file.type.startsWith(type.replace('/*', ''))
      }
      return file.type === type
    })
    if (!isAccepted) {
      return `File "${file.name}" has an unsupported file type`
    }
    return null
  }

  const onDrop = useCallback((acceptedFiles: File[]) => {
    setErrors([])
    const validFiles: File[] = []
    const newErrors: string[] = []

    for (const file of acceptedFiles) {
      const error = validateFile(file)
      if (error) {
        newErrors.push(error)
      } else {
        validFiles.push(file)
      }
    }

    if (newErrors.length > 0) {
      setErrors(newErrors)
    }

    if (validFiles.length > 0) {
      onFilesChange(validFiles)
    }
  }, [])

  const { getRootProps, getInputProps, isDragActive, isDragReject } = useDropzone({
    onDrop,
    accept: acceptedTypes.reduce((acc, type) => {
      if (type.endsWith('/*')) {
        acc[type] = []
      } else {
        acc[type] = []
      }
      return acc
    }, {} as Record<string, string[]>),
    maxFiles,
    maxSize: maxSizeMB * 1024 * 1024,
    disabled,
  })

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      onFilesChange(Array.from(e.target.files))
    }
  }

  const getFileIcon = (file: File) => {
    if (file.type.startsWith('image/')) return <Image className="h-5 w-5 text-blue-500" />
    if (file.type === 'application/pdf') return <FileText className="h-5 w-5 text-red-500" />
    if (file.type.includes('word') || file.type.includes('document')) return <FileText className="h-5 w-5 text-blue-500" />
    return <File className="h-5 w-5 text-gray-500" />
  }

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
  }

  return (
    <div className={className}>
      <div
        {...getRootProps()}
        className={`
          relative border-2 border-dashed rounded-xl p-6 transition-colors
          ${isDragActive ? 'border-[var(--color-primary)] bg-[var(--color-primary)/5]' : 'border-[var(--color-border)]'}
          ${isDragReject ? 'border-red-500 bg-red-50' : ''}
          ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}
        `}
      >
        <input {...getInputProps()} />
        <div className="flex flex-col items-center justify-center gap-4 text-center">
          <Upload className="h-10 w-10 text-[var(--color-text-muted)]" />
          <div className="text-center">
            <p className="text-sm font-medium text-[var(--color-text-main)]">
              {isDragActive ? 'Drop files here...' : 'Drag & drop files here, or click to browse'}
            </p>
            <p className="text-xs text-[var(--color-text-muted)]">
              {acceptedTypes.map(t => t.replace('/*', '')).join(', ')} · Max {maxSizeMB}MB · Max {maxFiles} files
            </p>
          </div>
          <input
            type="file"
            multiple
            accept={acceptedTypes.join(',')}
            onChange={handleFileSelect}
            className="hidden"
            id="file-upload-input"
          />
          <label htmlFor="file-upload-input" className="mt-2">
            <Button variant="outline" size="sm" disabled={disabled}>
              <Upload className="h-3.5 w-3.5 mr-1.5" /> Browse Files
            </Button>
          </label>
        </div>
      </div>

      {errors.length > 0 && (
        <div className="mt-3 p-3 bg-red-50 border border-red-200 rounded-lg">
          <ul className="text-sm text-red-700 space-y-1">
            {errors.map((error, i) => (
              <li key={i} className="flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
                {error}
              </li>
            ))}
          </ul>
        </div>
      )}

      {(files.length > 0) && (
        <div className="mt-4 space-y-2">
          <p className="text-sm font-medium text-[var(--color-text-main)]">Selected Files ({files.length})</p>
          <div className="space-y-2">
            {files.map((file, index) => (
              <div key={`${file.name}-${index}-${file.size}`} className="flex items-center justify-between p-3 bg-[var(--color-bg-card)] border border-[var(--color-border)] rounded-lg">
                <div className="flex items-center gap-3">
                  {getFileIcon(files[index])}
                  <div>
                    <p className="text-sm font-medium text-[var(--color-text-main)] truncate max-w-[200px]">{file.name}</p>
                    <p className="text-xs text-[var(--color-text-muted)]">{formatFileSize(file.size)}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onRemove?.(index)}
                  className="text-[var(--color-text-muted)] hover:text-red-500 p-1 rounded transition-colors"
                  disabled={disabled}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}