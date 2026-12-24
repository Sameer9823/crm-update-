import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { requireApiSession } from '@/lib/session'
import { PERMISSIONS } from '@/lib/permissions-data'
import { sendEmail } from '@/lib/email'
import { logAudit } from '@/lib/audit-log'
import { sanitizeHtml } from '@/lib/sanitize-html'

const MAX_RECIPIENTS = 10
const MAX_ATTACHMENTS = 10
const MAX_TOTAL_ATTACHMENT_SIZE = 20 * 1024 * 1024

const schema = z.object({
  to: z.array(z.email()).min(1, 'At least one recipient is required').max(MAX_RECIPIENTS),
  cc: z.array(z.email()).max(MAX_RECIPIENTS).optional().default([]),
  comments: z.string().optional(),
  subject: z.string().min(1, 'Subject is required'),
  html: z.string().min(1, 'Content is required'),
  text: z.string().optional(),
  documentIds: z.array(z.string().min(1)).max(MAX_ATTACHMENTS).optional().default([]),
  historyId: z.string().min(1).optional(),
}).strict()

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const session = await requireApiSession()

    if (!(session.user.permissions as string[]).includes(PERMISSIONS['deals.update'].name)) {
      return NextResponse.json({ error: 'Insufficient permissions' }, { status: 403 })
    }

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

    const body = await request.json()
    const parsed = schema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid request', issues: parsed.error.flatten().fieldErrors }, { status: 400 })
    }

    const { to, cc, comments, subject, html, text, documentIds, historyId } = parsed.data

    const history = historyId
      ? await prisma.dealSubStatusHistory.findFirst({
          where: { id: historyId, dealId: id, organizationId: session.user.organizationId },
          select: { id: true },
        })
      : null

    if (historyId && !history) {
      return NextResponse.json({ error: 'Remark history not found' }, { status: 400 })
    }

    const documents = await prisma.dealDocument.findMany({
      where: {
        id: { in: documentIds },
        dealId: id,
        organizationId: session.user.organizationId,
        deletedAt: null,
      },
      select: {
        id: true,
        name: true,
        mimeType: true,
        fileUrl: true,
        sizeBytes: true,
      },
    })

    if (documents.length !== documentIds.length) {
      return NextResponse.json({ error: 'One or more documents not found or not accessible' }, { status: 400 })
    }

    let totalSize = 0
    const attachments: Array<{ filename: string; content: Buffer; contentType: string }> = []

    for (const doc of documents) {
      if (totalSize + doc.sizeBytes > MAX_TOTAL_ATTACHMENT_SIZE) {
        return NextResponse.json({ error: `Total attachment size exceeds ${MAX_TOTAL_ATTACHMENT_SIZE / 1024 / 1024}MB limit` }, { status: 400 })
      }

      const response = await fetch(doc.fileUrl)
      if (!response.ok) {
        return NextResponse.json({ error: `Failed to download document: ${doc.name}` }, { status: 500 })
      }
      const buffer = Buffer.from(await response.arrayBuffer())
      totalSize += buffer.length

      attachments.push({
        filename: doc.name,
        content: buffer,
        contentType: doc.mimeType,
      })
    }

    const organization = await prisma.organization.findUnique({
      where: { id: session.user.organizationId },
      select: { name: true }
    })
    const organizationName = organization?.name ?? 'Kawman ExAct'

    const salesperson = deal.owner
    const salespersonName = salesperson?.name ?? 'Sales Team'
    const salespersonEmail = salesperson?.email ?? 'sales@kawmanexact.com'

    const safeHtml = sanitizeHtml(html)
    const safeText = text ?? html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()

    const result = await sendEmail({
      to: to.join(','),
      cc: cc.join(','),
      replyTo: session.user.email,
      attachments,
      subject,
      html: safeHtml,
      text: safeText,
    })

    if (!result.delivered) {
      return NextResponse.json({ error: 'Failed to send email. Check SMTP configuration.' }, { status: 500 })
    }

    await prisma.$transaction(async (tx) => {
      await tx.dealEmail.create({
        data: {
          id: crypto.randomUUID(),
          dealId: deal.id,
          type: 'GENERAL',
          to: to.join(','),
          cc: cc.join(','),
          subject: escapeHtml(subject),
          content: escapeHtml(comments ?? ''),
          attachmentIds: documentIds,
          sentById: session.user.id,
          sentByName: session.user.name ?? 'Unknown',
        },
      })

      if (historyId) {
        await tx.dealSubStatusHistory.update({
          where: { id: historyId },
          data: {
            mailSentAt: new Date(),
            mailTo: to.join(','),
            mailCc: cc.join(',') || null,
          },
        })
      }
    })

    await logAudit({
      organizationId: session.user.organizationId,
      actorId: session.user.id,
      action: 'CREATE',
      resource: 'DealEmail',
      resourceId: deal.id,
      metadata: {
        type: 'GENERAL',
        to: to.join(','),
        cc: cc.join(','),
        subject: escapeHtml(subject),
      },
    })

    return NextResponse.json({ success: true, delivered: result.delivered })
  } catch (error) {
    console.error('[GeneralMail] Error:', error)
    return NextResponse.json({ error: 'Failed to send mail' }, { status: 500 })
  }
}