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

    const branches = await prisma.billingBranch.findMany({
      where: { organizationId: session.user.organizationId },
      orderBy: { createdAt: 'desc' },
    })

    return NextResponse.json({ success: true, branches })
  } catch (err) {
    console.error('[API/BILLING_BRANCHES] GET error:', err)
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
    const { name, address, state, gstin, bankAccountName, bankName, bankBranch, bankAccountNo, bankIfsc, isActive } = body

    if (!name) {
      return NextResponse.json({ success: false, error: 'Name is required' }, { status: 400 })
    }

    const branch = await prisma.billingBranch.create({
      data: {
        organizationId: session.user.organizationId,
        name,
        address,
        state,
        gstin,
        bankAccountName,
        bankName,
        bankBranch,
        bankAccountNo,
        bankIfsc,
        isActive: isActive ?? true,
      },
    })

    return NextResponse.json({ success: true, branch })
  } catch (err) {
    console.error('[API/BILLING_BRANCHES] POST error:', err)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}