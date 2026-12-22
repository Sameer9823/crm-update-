import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/session'
import { prisma } from '@/lib/db'
import { PERMISSIONS } from '@/lib/permissions-data'

export async function GET() {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

    const permissionList = (session.user.permissions as string[] | undefined) ?? []
    if (!permissionList.includes(PERMISSIONS['organizations.update'].name)) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 })
    }

    const templates = await prisma.termsTemplate.findMany({
      where: { organizationId: session.user.organizationId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
    })

    return NextResponse.json({ success: true, templates })
  } catch (err) {
    console.error('[API/TERMS_TEMPLATES] GET error:', err)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

    const permissionList = (session.user.permissions as string[] | undefined) ?? []
    if (!permissionList.includes(PERMISSIONS['organizations.update'].name)) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 })
    }

    const body = await request.json()
    const { name, lines, isActive, isDefault } = body

    if (!name) {
      return NextResponse.json({ success: false, error: 'Name is required' }, { status: 400 })
    }

    if (!lines || !Array.isArray(lines) || lines.length === 0) {
      return NextResponse.json({ success: false, error: 'At least one line is required' }, { status: 400 })
    }

    // If setting as default, unset other defaults
    if (isDefault) {
      await prisma.termsTemplate.updateMany({
        where: { organizationId: session.user.organizationId, isDefault: true },
        data: { isDefault: false },
      })
    }

    const template = await prisma.termsTemplate.create({
      data: {
        organizationId: session.user.organizationId,
        name,
        lines,
        isActive: isActive ?? true,
        isDefault: isDefault ?? false,
      },
    })

    return NextResponse.json({ success: true, template })
  } catch (err) {
    console.error('[API/TERMS_TEMPLATES] POST error:', err)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}