import { NextResponse } from 'next/server'
import { requireApiSession } from '@/lib/session'
import { PERMISSIONS } from '@/lib/permissions-data'
import { ownerScopeWhere } from '@/lib/record-scope-helpers'
import { deleteDealDocument } from '@/services/deal-document.service'

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string; docId: string }> }
) {
  try {
    const { id, docId } = await params
    const session = await requireApiSession()

    if (!(session.user.permissions as string[]).includes(PERMISSIONS['deals.update'].name)) {
      return NextResponse.json({ error: 'Insufficient permissions' }, { status: 403 })
    }

    await deleteDealDocument(id, docId)

    return NextResponse.json({ success: true })
  } catch (error) {
    if (error instanceof Error) {
      if (error.message.includes('not found') || error.message.includes('access denied')) {
        return NextResponse.json({ error: 'Deal not found' }, { status: 404 })
      }
      if (error.message.includes('only delete your own')) {
        return NextResponse.json({ error: error.message }, { status: 403 })
      }
    }
    return NextResponse.json({ error: 'Delete failed' }, { status: 500 })
  }
}