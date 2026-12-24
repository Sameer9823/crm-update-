import 'server-only'
import { prisma } from '@/lib/db'
import { requireApiSession } from '@/lib/session'
import { uploadToCloudinary, deleteFromCloudinary, isCloudinaryConfigured } from '@/lib/cloudinary'
import { checkRateLimit } from '@/lib/rate-limit'
import { ownerScopeWhere } from '@/lib/record-scope-helpers'
import { validateMimeType, validateFileSize, validateFileCount, MAX_FILE_SIZE, MAX_FILES_PER_REQUEST, DEAL_DOCUMENT_ALLOWED_MIME_TYPES } from '@/lib/upload-rules'
import type { DealDocumentKind, Prisma } from '@/generated/prisma'

export interface DealDocumentItem {
  id: string
  name: string
  description: string | null
  kind: DealDocumentKind
  fileUrl: string
  mimeType: string
  sizeBytes: number
  uploadedByName: string
  createdAt: string
  canDelete: boolean
}

export interface UploadResult {
  id: string
  name: string
  kind: DealDocumentKind
  mimeType: string
  sizeBytes: number
  fileUrl: string
}

export async function uploadDealDocuments(
  dealId: string,
  kind: DealDocumentKind,
  files: File[]
): Promise<{ success: UploadResult[]; errors: Array<{ file: string; error: string }> }> {
  const session = await requireApiSession()
  const organizationId = session.user.organizationId

  const limit = await checkRateLimit(`deal-document-upload:${session.user.id}`, 20, 60)
  if (!limit.allowed) {
    throw new Error('Too many uploads. Please slow down.')
  }

  if (!isCloudinaryConfigured()) {
    throw new Error('Cloudinary is not configured.')
  }

  const deal = await prisma.deal.findFirst({
    where: {
      id: dealId,
      organizationId,
      ...ownerScopeWhere<Prisma.DealWhereInput>(session.user),
    },
    select: { id: true },
  })

  if (!deal) {
    throw new Error('Deal not found or access denied.')
  }

  const countValidation = validateFileCount(files.length)
  if (!countValidation.ok) {
    throw new Error(countValidation.error)
  }

  const success: UploadResult[] = []
  const errors: Array<{ file: string; error: string }> = []

  for (const file of files) {
    const mimeType = file.type || 'application/octet-stream'

    const mimeValidation = validateMimeType(mimeType, file.name)
    if (!mimeValidation.ok) {
      errors.push({ file: file.name, error: mimeValidation.error! })
      continue
    }

    const sizeValidation = validateFileSize(file.size)
    if (!sizeValidation.ok) {
      errors.push({ file: file.name, error: sizeValidation.error! })
      continue
    }

    try {
      const buffer = Buffer.from(await file.arrayBuffer())
      const safeName = file.name.replace(/[\r\n]/g, '')

      const upload = await uploadToCloudinary(buffer, {
        organizationId,
        fileName: safeName,
        mimeType,
      })

      const document = await prisma.dealDocument.create({
        data: {
          organizationId,
          dealId,
          kind,
          name: safeName,
          fileUrl: upload.secureUrl,
          publicId: upload.publicId,
          resourceType: upload.resourceType,
          mimeType,
          sizeBytes: upload.fileSize,
          uploadedById: session.user.id,
          uploadedByName: session.user.name ?? 'Unknown',
        },
      })

      success.push({
        id: document.id,
        name: document.name,
        kind: document.kind,
        mimeType: document.mimeType,
        sizeBytes: document.sizeBytes,
        fileUrl: document.fileUrl,
      })
    } catch (err) {
      errors.push({ file: file.name, error: err instanceof Error ? err.message : 'Upload failed' })
    }
  }

  return { success, errors }
}

export async function listDealDocuments(
  dealId: string,
  kind?: DealDocumentKind
): Promise<DealDocumentItem[]> {
  const session = await requireApiSession()
  const organizationId = session.user.organizationId

  const deal = await prisma.deal.findFirst({
    where: {
      id: dealId,
      organizationId,
      ...ownerScopeWhere<Prisma.DealWhereInput>(session.user),
    },
    select: { id: true },
  })

  if (!deal) {
    return []
  }

  const documents = await prisma.dealDocument.findMany({
    where: {
      dealId,
      organizationId,
      deletedAt: null,
      ...(kind ? { kind } : {}),
    },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      name: true,
      description: true,
      kind: true,
      fileUrl: true,
      mimeType: true,
      sizeBytes: true,
      uploadedByName: true,
      createdAt: true,
      uploadedById: true,
    },
  })

  const userRoles = session.user.roles ?? []
  const isAdmin = userRoles.some((r) => ['SUPER_ADMIN', 'ADMIN'].includes(r))

  return documents.map((doc) => ({
    id: doc.id,
    name: doc.name,
    description: doc.description,
    kind: doc.kind,
    fileUrl: doc.fileUrl,
    mimeType: doc.mimeType,
    sizeBytes: doc.sizeBytes,
    uploadedByName: doc.uploadedByName,
    createdAt: doc.createdAt.toISOString(),
    canDelete: isAdmin || doc.uploadedById === session.user.id,
  }))
}

export async function getDealDocumentCounts(dealIds: string[]): Promise<Map<string, { documents: number; specifications: number }>> {
  const session = await requireApiSession()
  const organizationId = session.user.organizationId

  const results = await prisma.dealDocument.groupBy({
    by: ['dealId', 'kind'],
    where: {
      dealId: { in: dealIds },
      organizationId,
      deletedAt: null,
    },
    _count: { id: true },
  })

  const map = new Map<string, { documents: number; specifications: number }>()
  for (const dealId of dealIds) {
    map.set(dealId, { documents: 0, specifications: 0 })
  }

  for (const row of results) {
    const entry = map.get(row.dealId) ?? { documents: 0, specifications: 0 }
    if (row.kind === 'DOCUMENT') {
      entry.documents = row._count.id
    } else {
      entry.specifications = row._count.id
    }
    map.set(row.dealId, entry)
  }

  return map
}

export async function getDealDocumentForDownload(
  dealId: string,
  documentId: string
): Promise<{ fileUrl: string; fileName: string; mimeType: string } | null> {
  const session = await requireApiSession()
  const organizationId = session.user.organizationId

  const deal = await prisma.deal.findFirst({
    where: {
      id: dealId,
      organizationId,
      ...ownerScopeWhere<Prisma.DealWhereInput>(session.user),
    },
    select: { id: true },
  })

  if (!deal) {
    return null
  }

  const document = await prisma.dealDocument.findFirst({
    where: {
      id: documentId,
      dealId,
      organizationId,
      deletedAt: null,
    },
    select: {
      fileUrl: true,
      name: true,
      mimeType: true,
      publicId: true,
      resourceType: true,
    },
  })

  if (!document) {
    return null
  }

  let downloadUrl = document.fileUrl
  if (isCloudinaryConfigured()) {
    const { v2: cloudinary } = await import('cloudinary')
    cloudinary.config({
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
      api_key: process.env.CLOUDINARY_API_KEY,
      api_secret: process.env.CLOUDINARY_API_SECRET,
      secure: true,
    })
    downloadUrl = cloudinary.utils.private_download_url(document.publicId, document.resourceType as 'raw' | 'image' | 'video', {
      attachment: true,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
    })
  }

  return {
    fileUrl: downloadUrl,
    fileName: document.name,
    mimeType: document.mimeType,
  }
}

export async function deleteDealDocument(dealId: string, documentId: string): Promise<void> {
  const session = await requireApiSession()
  const organizationId = session.user.organizationId

  const deal = await prisma.deal.findFirst({
    where: {
      id: dealId,
      organizationId,
      ...ownerScopeWhere<Prisma.DealWhereInput>(session.user),
    },
    select: { id: true },
  })

  if (!deal) {
    throw new Error('Deal not found or access denied.')
  }

  const document = await prisma.dealDocument.findFirst({
    where: {
      id: documentId,
      dealId,
      organizationId,
      deletedAt: null,
    },
    select: { uploadedById: true, publicId: true, resourceType: true },
  })

  if (!document) {
    throw new Error('Document not found.')
  }

  const userRoles = session.user.roles ?? []
  const isAdmin = userRoles.some((r) => ['SUPER_ADMIN', 'ADMIN'].includes(r))
  if (!isAdmin && document.uploadedById !== session.user.id) {
    throw new Error('You can only delete your own uploads.')
  }

  await prisma.dealDocument.update({
    where: { id: documentId },
    data: { deletedAt: new Date() },
  })

  try {
    await deleteFromCloudinary(document.publicId, document.resourceType)
  } catch {
  }
}