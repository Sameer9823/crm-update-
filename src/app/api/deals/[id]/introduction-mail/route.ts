import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { requireApiSession } from '@/lib/session'
import { PERMISSIONS } from '@/lib/permissions-data'
import { sendIntroductionMail } from '@/lib/email'
import { logAudit } from '@/lib/audit-log'
import { canAccessFile } from '@/services/file.service'

const MAX_RECIPIENTS = 10
const MAX_ATTACHMENTS = 20

const schema = z.object({
  to: z.array(z.email()).min(1, 'At least one recipient is required').max(MAX_RECIPIENTS),
  cc: z.array(z.email()).max(MAX_RECIPIENTS).optional().default([]),
  comments: z.string().optional(),
  // Only file IDs are accepted — client-supplied paths/URLs are never
  // passed to nodemailer (no local-file or internal-URL reads).
  attachmentIds: z.array(z.string().min(1)).max(MAX_ATTACHMENTS).optional().default([]),
}).strict()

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

    // Parse request body — `attachments` (path/url) is rejected by .strict()
    const body = await request.json()
    const parsed = schema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid request', issues: parsed.error.flatten().fieldErrors }, { status: 400 })
    }

    const { to, cc, comments, attachmentIds } = parsed.data

    // Resolve each attachment through access control and attach the stored
    // secureUrl only — never a client-supplied path or URL.
    const attachments = []
    for (const fileId of attachmentIds) {
      const file = await canAccessFile(fileId, session.user.id, session.user.organizationId)
      if (!file) {
        return NextResponse.json({ error: `Attachment not found or not accessible: ${fileId}` }, { status: 400 })
      }
      attachments.push({ filename: file.fileName, path: file.secureUrl })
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

    // Sender stays EMAIL_FROM (sendEmail defaults to it when `from` is
    // omitted); replies go to the logged-in user, never from a user address.
    const result = await sendIntroductionMail({
      to: to.join(','),
      cc,
      attachments,
      customerName: deal.company?.name ?? 'Customer',
      contactName: deal.contact?.name ?? 'Customer Contact',
      opportunityName: deal.name,
      productName: products.join(', ') || 'Products to be discussed',
      salespersonName,
      salespersonEmail,
      organizationName,
      customMessage,
      dealUrl: `${process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'}/deals/${deal.id}`,
      replyTo: session.user.email,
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
        attachmentIds: attachmentIds,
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
          probability: 10,
          lastActivityAt: new Date(),
        },
      })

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
