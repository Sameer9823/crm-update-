import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { requireApiSession } from '@/lib/session'

export async function POST() {
  try {
    const session = await requireApiSession()
    const orgId = session.user.organizationId

    // Delete in order of dependencies
    await prisma.dealEmail.deleteMany({ where: { deal: { organizationId: orgId } } })
    await prisma.dealItem.deleteMany({ where: { deal: { organizationId: orgId } } })
    await prisma.dealStageHistory.deleteMany({ where: { deal: { organizationId: orgId } } })
    await prisma.deal.deleteMany({ where: { organizationId: orgId } })
    await prisma.contact.deleteMany({ where: { organizationId: orgId } })
    await prisma.company.deleteMany({ where: { organizationId: orgId } })
    await prisma.lead.deleteMany({ where: { organizationId: orgId } })
    await prisma.followUp.deleteMany({ where: { organizationId: orgId } })
    await prisma.activity.deleteMany({ where: { organizationId: orgId } })
    // Clean test products (AlphaExact and any test products)
    await prisma.product.deleteMany({ where: { organizationId: orgId, name: { contains: 'Test', mode: 'insensitive' } } })
    await prisma.product.deleteMany({ where: { organizationId: orgId, name: 'AlphaExact' } })

    return NextResponse.json({ success: true, message: 'Database cleaned successfully' })
  } catch (error) {
    console.error('Error cleaning database:', error)
    return NextResponse.json({ error: 'Failed to clean database' }, { status: 500 })
  }
}