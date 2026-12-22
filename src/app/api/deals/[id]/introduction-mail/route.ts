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

    // Parse request body
    const body = await request.json()
    const { to, cc, comments, attachmentIds, attachments } = body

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
    const fromEmail = session.user.email ?? salespersonEmail

    const companyName = deal.company?.name ?? 'Our Company'

    // Build custom message from comments
    const customMessage = comments?.trim()

    const dealUrl = `${process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'}/deals/${deal.id}`

    // Send the introduction email
    const result = await sendIntroductionMail({
      to: to.join(','),
      cc,
      from: fromEmail,
      attachments: attachments?.map((a: { filename: string; url?: string; path?: string }) => ({
        filename: a.filename ?? a.name ?? 'attachment',
        path: a.path ?? a.url ?? undefined,
      })),
      customerName: deal.company?.name ?? 'Customer',
      contactName: deal.contact?.name ?? 'Customer Contact',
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

    // Move deal to INTRODUCTION stage if it's in NEW stage
    if (deal.stage === 'NEW') {
      await prisma.deal.update({
        where: { id: deal.id },
        data: {
          stage: 'INTRODUCTION',
          probability: 10, // INTRODUCTION stage probability
          lastActivityAt: new Date(),
        },
      })

      // Create stage history record
      await prisma.dealStageHistory.create({
        data: {
          dealId: deal.id,
          stage: 'INTRODUCTION',
          previousStage: 'NEW',
          probability: 10,
          movedById: session.user.id,
          movedByName: session.user.name ?? 'Unknown',
          organizationId: session.user.organizationId,
        },
      })

      // Log activity
      await prisma.activity.create({
        data: {
          type: 'DEAL_UPDATED',
          description: `${session.user.name} moved "${deal.name}" to Introduction via introduction mail`,
          organizationId: session.user.organizationId,
          actorId: session.user.id,
          dealId: deal.id,
        },
      })
    }

    // Log audit
    await logAudit({
      organizationId: session.user.organizationId,
      actorId: session.user.id,
      action: 'CREATE',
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