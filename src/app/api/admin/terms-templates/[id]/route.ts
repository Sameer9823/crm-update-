import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/session'
import { prisma } from '@/lib/db'
import { PERMISSIONS } from '@/lib/permissions-data'

export async function PATCH(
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
    const body = await request.json()
    const { name, lines, isActive, isDefault } = body

    if (!name) {
      return NextResponse.json({ success: false, error: 'Name is required' }, { status: 400 })
    }

    if (lines !== undefined && (!Array.isArray(lines) || lines.length === 0)) {
      return NextResponse.json({ success: false, error: 'At least one line is required' }, { status: 400 })
    }

    const template = await prisma.termsTemplate.findFirst({
      where: { id, organizationId: session.user.organizationId },
    })

    if (!template) {
      return NextResponse.json({ success: false, error: 'Not found' }, { status: 404 })
    }

    // If setting as default, unset other defaults
    if (isDefault && !template.isDefault) {
      await prisma.termsTemplate.updateMany({
        where: { organizationId: session.user.organizationId, isDefault: true },
        data: { isDefault: false },
      })
    }

    const updated = await prisma.termsTemplate.update({
      where: { id },
      data: {
        name,
        lines: lines ?? template.lines,
        isActive: isActive ?? template.isActive,
        isDefault: isDefault ?? template.isDefault,
      },
    })

    return NextResponse.json({ success: true, template: updated })
  } catch (err) {
    console.error('[API/TERMS_TEMPLATES/[id]] PATCH error:', err)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}

export async function DELETE(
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

    if (template.isDefault) {
      return NextResponse.json({ success: false, error: 'Cannot delete default template' }, { status: 400 })
    }

    await prisma.termsTemplate.delete({ where: { id } })

    return NextResponse.json({ success: true })
  } catch (err) {
    console.error('[API/TERMS_TEMPLATES/[id]] DELETE error:', err)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}