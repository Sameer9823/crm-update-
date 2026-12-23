import { NextRequest, NextResponse } from 'next/server'
import { requireApiSession } from '@/lib/session'
import { PERMISSIONS } from '@/lib/permissions-data'
import { ownerScopeWhere } from '@/lib/record-scope-helpers'
import { getDealDocumentCounts } from '@/services/deal-document.service'
import { prisma } from '@/lib/db'

export async function GET(request: NextRequest) {
  try {
    const session = await requireApiSession()

    if (!(session.user.permissions as string[]).includes(PERMISSIONS['deals.view'].name)) {
      return NextResponse.json({ error: 'Insufficient permissions' }, { status: 403 })
    }

    const { searchParams } = new URL(request.url)
    const dealIdsParam = searchParams.get('dealIds')
    if (!dealIdsParam) {
      return NextResponse.json({ error: 'dealIds parameter required' }, { status: 400 })
    }

    const dealIds = dealIdsParam.split(',').filter(Boolean)
    if (dealIds.length === 0) {
      return NextResponse.json({ counts: {} })
    }

    const scopeWhere = ownerScopeWhere<Record<string, unknown>>(session.user)
    const visibleDeals = await prisma.deal.findMany({
      where: {
        id: { in: dealIds },
        organizationId: session.user.organizationId,
        ...scopeWhere,
      },
      select: { id: true },
    })

    const visibleDealIds = visibleDeals.map((d) => d.id)
    const counts = await getDealDocumentCounts(visibleDealIds)

    const result: Record<string, { documents: number; specifications: number }> = {}
    for (const [dealId, count] of counts.entries()) {
      result[dealId] = count
    }

    return NextResponse.json({ counts: result })
  } catch (error) {
    return NextResponse.json({ error: 'Failed to get counts' }, { status: 500 })
  }
}