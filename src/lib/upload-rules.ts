import { z } from 'zod'

export const MAX_FILE_SIZE = 25 * 1024 * 1024
export const MAX_FILES_PER_REQUEST = 10

export const DEAL_DOCUMENT_ALLOWED_MIME_TYPES = new Set<string>([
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
])

export const DEAL_DOCUMENT_EXTENSION_TO_MIME: Record<string, string[]> = {
  '.pdf': ['application/pdf'],
  '.doc': ['application/msword'],
  '.docx': ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  '.xls': ['application/vnd.ms-excel'],
  '.xlsx': ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  '.ppt': ['application/vnd.ms-powerpoint'],
  '.pptx': ['application/vnd.openxmlformats-officedocument.presentationml.presentation'],
  '.txt': ['text/plain'],
  '.csv': ['text/csv'],
  '.md': ['text/markdown', 'text/plain'],
  '.zip': ['application/zip', 'application/x-zip-compressed'],
  '.rar': ['application/x-rar-compressed'],
  '.7z': ['application/x-7z-compressed'],
  '.gz': ['application/gzip'],
  '.jpg': ['image/jpeg'],
  '.jpeg': ['image/jpeg'],
  '.png': ['image/png'],
  '.gif': ['image/gif'],
  '.webp': ['image/webp'],
  '.bmp': ['image/bmp'],
  '.tiff': ['image/tiff'],
  '.tif': ['image/tiff'],
}

export function getExtension(filename: string): string {
  const idx = filename.lastIndexOf('.')
  if (idx === -1) return ''
  return filename.slice(idx).toLowerCase()
}

export function validateMimeType(mimeType: string, filename: string): { ok: boolean; error?: string } {
  if (!DEAL_DOCUMENT_ALLOWED_MIME_TYPES.has(mimeType)) {
    return { ok: false, error: `File type "${mimeType}" is not allowed. Allowed types: PDF, Word, Excel, PowerPoint, text, CSV, Markdown, archives, and images.` }
  }

  const ext = getExtension(filename)
  if (ext) {
    const allowedMimes = DEAL_DOCUMENT_EXTENSION_TO_MIME[ext]
    if (allowedMimes && !allowedMimes.includes(mimeType)) {
      return { ok: false, error: `File extension "${ext}" does not match declared MIME type "${mimeType}".` }
    }
  }

  return { ok: true }
}

export function validateFileSize(size: number): { ok: boolean; error?: string } {
  if (size > MAX_FILE_SIZE) {
    return { ok: false, error: `File exceeds the ${MAX_FILE_SIZE / 1024 / 1024}MB limit.` }
  }
  return { ok: true }
}

export function validateFileCount(count: number): { ok: boolean; error?: string } {
  if (count > MAX_FILES_PER_REQUEST) {
    return { ok: false, error: `Too many files. Maximum ${MAX_FILES_PER_REQUEST} files per request.` }
  }
  return { ok: true }
}

export const uploadFileSchema = z.object({
  file: z.instanceof(File),
  kind: z.enum(['DOCUMENT', 'SPECIFICATION']),
})

export type UploadFileInput = z.infer<typeof uploadFileSchema>