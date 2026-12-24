import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { requireApiSession } from '@/lib/session'
import { PERMISSIONS } from '@/lib/permissions-data'
import { ownerScopeWhere } from '@/lib/record-scope-helpers'
import { uploadDealDocuments, listDealDocuments, getDealDocumentCounts } from '@/services/deal-document.service'
import type { DealDocumentKind } from '@/generated/prisma'
import { validateFileCount, validateMimeType, validateFileSize, DEAL_DOCUMENT_ALLOWED_MIME_TYPES } from '@/lib/upload-rules'

const MAX_FILES = 10
const MAX_SIZE = 25 * 1024 * 1024

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const session = await requireApiSession()

    if (!(session.user.permissions as string[]).includes(PERMISSIONS['deals.view'].name)) {
      return NextResponse.json({ error: 'Insufficient permissions' }, { status: 403 })
    }

    const { searchParams } = new URL(request.url)
    const kind = searchParams.get('kind') as DealDocumentKind | null

    if (kind && !['DOCUMENT', 'SPECIFICATION'].includes(kind)) {
      return NextResponse.json({ error: 'Invalid kind' }, { status: 400 })
    }

    const documents = await listDealDocuments(id, kind ?? undefined)
    return NextResponse.json({ documents })
  } catch (error) {
    if (error instanceof Error && error.message.includes('not found')) {
      return NextResponse.json({ error: 'Deal not found' }, { status: 404 })
    }
    return NextResponse.json({ error: 'Failed to list documents' }, { status: 500 })
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const session = await requireApiSession()

    if (!(session.user.permissions as string[]).includes(PERMISSIONS['deals.update'].name)) {
      return NextResponse.json({ error: 'Insufficient permissions' }, { status: 403 })
    }

    const formData = await request.formData()
    const kind = formData.get('kind') as string

    if (!kind || !['DOCUMENT', 'SPECIFICATION'].includes(kind)) {
      return NextResponse.json({ error: 'Invalid or missing kind (DOCUMENT|SPECIFICATION)' }, { status: 400 })
    }

    const files: File[] = []
    for (const [key, value] of formData.entries()) {
      if (key === 'files' && value instanceof File) {
        files.push(value)
      }
    }

    if (files.length === 0) {
      return NextResponse.json({ error: 'No files provided' }, { status: 400 })
    }

    const countValidation = validateFileCount(files.length)
    if (!countValidation.ok) {
      return NextResponse.json({ error: countValidation.error }, { status: 400 })
    }

    for (const file of files) {
      const mimeType = file.type || 'application/octet-stream'
      const mimeValidation = validateMimeType(mimeType, file.name)
      if (!mimeValidation.ok) {
        return NextResponse.json({ error: mimeValidation.error }, { status: 400 })
      }
      const sizeValidation = validateFileSize(file.size)
      if (!sizeValidation.ok) {
        return NextResponse.json({ error: sizeValidation.error }, { status: 400 })
      }
    }

    const result = await uploadDealDocuments(id, kind as DealDocumentKind, files)

    if (result.success.length === 0) {
      return NextResponse.json({ error: 'All uploads failed', details: result.errors }, { status: 400 })
    }

    return NextResponse.json({ documents: result.success, errors: result.errors })
  } catch (error) {
    if (error instanceof Error) {
      if (error.message.includes('Not authenticated') || error.message.includes('session') || error.message.includes('No session')) {
        return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
      }
      if (error.message.includes('not found') || error.message.includes('access denied')) {
        return NextResponse.json({ error: 'Deal not found' }, { status: 404 })
      }
      if (error.message.includes('Too many')) {
        return NextResponse.json({ error: error.message }, { status: 429 })
      }
    }
    return NextResponse.json({ error: 'Upload failed' }, { status: 500 })
  }
}