import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/session'
import { prisma } from '@/lib/db'
import { PERMISSIONS } from '@/lib/permissions-data'

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

    const permissionList = (session.user.permissions as string[] | undefined) ?? []
    if (!permissionList.includes(PERMISSIONS['organizations.update'].name)) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 })
    }

    const { id } = await params

    const template = await prisma.termsTemplate.findFirst({
      where: { id, organizationId: session.user.organizationId },
    })

    if (!template) {
      return NextResponse.json({ success: false, error: 'Not found' }, { status: 404 })
    }

    // Unset other defaults and set this one as default
    await prisma.$transaction([
      prisma.termsTemplate.updateMany({
        where: { organizationId: session.user.organizationId, isDefault: true },
        data: { isDefault: false },
      }),
      prisma.termsTemplate.update({
        where: { id },
        data: { isDefault: true },
      }),
    ])

    return NextResponse.json({ success: true })
  } catch (err) {
    console.error('[API/TERMS_TEMPLATES/[id]/default] POST error:', err)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}