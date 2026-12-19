import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { requireApiSession } from '@/lib/session'
import { PERMISSIONS } from '@/lib/permissions-data'
import { sendIntroductionMail } from '@/lib/email'
import { logAudit } from '@/lib/audit-log'

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const session = await requireApiSession()

    // Check permission
    if (!session.user.permissions?.includes(PERMISSIONS['deals.update'].name)) {
      return NextResponse.json({ error: 'Insufficient permissions' }, { status: 403 })
    }

    // Get the deal with related data
    const deal = await prisma.deal.findFirst({
      where: { id, organizationId: session.user.organizationId },
      include: {
        company: { select: { name: true } },
        contact: { select: { name: true, email: true } },
        owner: { select: { name: true, email: true } },
        items: {
          include: {
            product: { select: { name: true, variant: true } }
          }
        },
      },
    })

    if (!deal) {
      return NextResponse.json({ error: 'Deal not found' }, { status: 404 })
    }

    // Check if deal has a contact
    if (!deal.contact?.email) {
      return NextResponse.json({ error: 'No contact email found for this deal' }, { status: 400 })
    }

    // Parse request body
    const body = await request.json()
    const { to, cc, comments, attachmentIds } = body

    // Validate required fields
    if (!to || !Array.isArray(to) || to.length === 0) {
      return NextResponse.json({ error: 'At least one recipient is required' }, { status: 400 })
    }

    // Build product list from deal items
    const products = deal.items.map(item => {
      const productName = item.product?.name ?? 'Unknown Product'
      const variant = item.product?.variant
      return variant ? `${productName} (${variant})` : productName
    })

    const organization = await prisma.organization.findUnique({
      where: { id: session.user.organizationId },
      select: { name: true }
    })
    const organizationName = organization?.name ?? 'Kawman ExAct'

    const salesperson = deal.owner
    const salespersonName = salesperson?.name ?? 'Sales Team'
    const salespersonEmail = salesperson?.email ?? 'sales@kawmanexact.com'

    const companyName = deal.company?.name ?? 'Our Company'

    // Build custom message from comments
    const customMessage = comments?.trim()

    const dealUrl = `${process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'}/deals/${deal.id}`

    // Send the introduction email
    const result = await sendIntroductionMail({
      to: to.join(','),
      cc,
      customerName: deal.company?.name ?? 'Customer',
      contactName: deal.contact.name ?? 'Customer Contact',
      opportunityName: deal.name,
      productName: products.join(', ') || 'Products to be discussed',
      salespersonName: salespersonName ?? 'Sales Team',
      salespersonEmail: salespersonEmail ?? 'sales@kawmanexact.com',
      organizationName,
      customMessage,
      dealUrl: `${process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'}/deals/${deal.id}`,
    })

    // Save the email record to DealEmail
    await prisma.dealEmail.create({
      data: {
        id: crypto.randomUUID(),
        dealId: deal.id,
        type: 'INTRODUCTION',
        to: to.join(','),
        cc: cc?.join(',') ?? '',
        subject: `Introduction: ${deal.name} - ${products.join(', ') || 'Products'}`,
        content: comments ?? '',
        attachmentIds: attachmentIds ?? [],
        sentById: session.user.id,
        sentByName: session.user.name ?? 'Unknown',
      },
    })

    // Log audit
    await logAudit({
      organizationId: session.user.organizationId,
      actorId: session.user.id,
      action: 'SEND',
      resource: 'DealEmail',
      resourceId: deal.id,
      metadata: {
        type: 'INTRODUCTION',
        to: to.join(','),
        cc: cc?.join(',') ?? '',
        subject: `Introduction: ${deal.name}`,
      },
    })

    return NextResponse.json({ success: true, delivered: result.delivered })
  } catch (error) {
    console.error('[IntroductionMail] Error:', error)
    return NextResponse.json({ error: 'Failed to send introduction mail' }, { status: 500 })
  }
}