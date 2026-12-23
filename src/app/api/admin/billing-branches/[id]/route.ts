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
    const { name, address, state, gstin, bankAccountName, bankName, bankBranch, bankAccountNo, bankIfsc, isActive } = body

    if (!name) {
      return NextResponse.json({ success: false, error: 'Name is required' }, { status: 400 })
    }

    const branch = await prisma.billingBranch.findFirst({
      where: { id, organizationId: session.user.organizationId },
    })

    if (!branch) {
      return NextResponse.json({ success: false, error: 'Not found' }, { status: 404 })
    }

    const updated = await prisma.billingBranch.update({
      where: { id },
      data: {
        name,
        address,
        state,
        gstin,
        bankAccountName,
        bankName,
        bankBranch,
        bankAccountNo,
        bankIfsc,
        isActive: isActive ?? branch.isActive,
      },
    })

    return NextResponse.json({ success: true, branch: updated })
  } catch (err) {
    console.error('[API/BILLING_BRANCHES/[id]] PATCH error:', err)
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

    const branch = await prisma.billingBranch.findFirst({
      where: { id, organizationId: session.user.organizationId },
    })

    if (!branch) {
      return NextResponse.json({ success: false, error: 'Not found' }, { status: 404 })
    }

    await prisma.billingBranch.delete({ where: { id } })

    return NextResponse.json({ success: true })
  } catch (err) {
    console.error('[API/BILLING_BRANCHES/[id]] DELETE error:', err)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}