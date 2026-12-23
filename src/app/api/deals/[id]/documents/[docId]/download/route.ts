import { NextResponse } from 'next/server'
import { requireApiSession } from '@/lib/session'
import { PERMISSIONS } from '@/lib/permissions-data'
import { ownerScopeWhere } from '@/lib/record-scope-helpers'
import { getDealDocumentForDownload } from '@/services/deal-document.service'

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string; docId: string }> }
) {
  try {
    const { id, docId } = await params
    const session = await requireApiSession()

    if (!(session.user.permissions as string[]).includes(PERMISSIONS['deals.view'].name)) {
      return NextResponse.json({ error: 'Insufficient permissions' }, { status: 403 })
    }

    const result = await getDealDocumentForDownload(id, docId)

    if (!result) {
      return NextResponse.json({ error: 'Document not found' }, { status: 404 })
    }

    return NextResponse.redirect(result.fileUrl, 302)
  } catch (error) {
    if (error instanceof Error && error.message.includes('not found')) {
      return NextResponse.json({ error: 'Deal not found' }, { status: 404 })
    }
    return NextResponse.json({ error: 'Download failed' }, { status: 500 })
  }
}