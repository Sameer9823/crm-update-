import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { requireApiSession } from '@/lib/session'
import { PERMISSIONS } from '@/lib/permissions-data'
import { sendEmail } from '@/lib/email'
import { logAudit } from '@/lib/audit-log'
import { IntroductionMailTemplate, type IntroductionMailTemplateProps } from '@/lib/email/templates/introduction-mail'

const MAX_RECIPIENTS = 5
const MAX_ATTACHMENTS = 10
const MAX_TOTAL_ATTACHMENT_SIZE = 20 * 1024 * 1024

const schema = z.object({
  to: z.array(z.email()).min(1, 'At least one recipient is required').max(MAX_RECIPIENTS),
  cc: z.array(z.email()).max(MAX_RECIPIENTS).optional().default([]),
  comments: z.string().optional(),
  body: z.string().optional(),
  documentIds: z.array(z.string().min(1)).max(MAX_ATTACHMENTS).optional().default([]),
  genericNames: z.record(z.string(), z.string()).optional().default({}),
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

    const { to, cc, comments, documentIds, genericNames, body: editedBody } = parsed.data

    const documents = await prisma.dealDocument.findMany({
      where: {
        id: { in: documentIds },
        dealId: id,
        organizationId: session.user.organizationId,
        kind: 'DOCUMENT',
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
      return NextResponse.json({ error: 'One or more documents not found, not accessible, or not of type DOCUMENT' }, { status: 400 })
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

    const allProducts = [
      ...(Array.isArray(deal.productsDiscussed) ? deal.productsDiscussed : []),
      ...(Array.isArray(deal.customProductNames) ? deal.customProductNames : []),
    ].filter((p: string) => p && p.trim() && p.trim().toLowerCase() !== 'other')

    const savedGenericNames = (deal.genericNames as Record<string, string>) ?? {}
    const BRAND_GENERIC_MAP: Record<string, string> = {
      'CafRelExAct™': 'Caffeine',
      'AsparExAct™': 'Aspartame',
      'NacExAct™ 85%': 'N-Acetyl L-Cystine',
      'AlphaExAct™ 75%': 'Alpha-Lipoic Acid',
    }

    const products = allProducts.map((p: string) => {
      const productName = p.trim()
      const genericName = genericNames?.[productName] || savedGenericNames?.[productName] || BRAND_GENERIC_MAP[productName] || ''
      return genericName ? `${productName} (${genericName})` : productName
    })

    // Save generic names to deal
    const mergedGenericNames = { ...savedGenericNames, ...genericNames }
    if (Object.keys(genericNames).length > 0) {
      await prisma.deal.update({
        where: { id: deal.id },
        data: { genericNames: mergedGenericNames },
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

    const companyName = deal.company?.name ?? 'Our Company'
    const contactName = deal.contact?.name ?? 'Customer Contact'

    const customMessage = comments?.trim()

    // Sanitise and use edited body if provided
    let bodyHtml: string | undefined
    if (editedBody?.trim()) {
      let sanitized = editedBody
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/on\w+\s*=\s*"[^"]*"/gi, '')
        .replace(/on\w+\s*=\s*'[^']*'/gi, '')
        .replace(/javascript:/gi, '')
      // Replace placeholders
      sanitized = sanitized
        .replace(/\{\{ContactName\}\}/g, escapeHtml(contactName))
        .replace(/\{\{ProductName\}\}/g, escapeHtml(products.join(', ') || 'Products to be discussed'))
        .replace(/\{\{CustomerName\}\}/g, escapeHtml(companyName))
        .replace(/\{\{OpportunityName\}\}/g, escapeHtml(deal.name))
        .replace(/\{\{SalespersonName\}\}/g, escapeHtml(salespersonName))
        .replace(/\{\{OrganizationName\}\}/g, escapeHtml(organizationName))
      bodyHtml = sanitized
    }

    const dealUrl = `${process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'}/deals/${deal.id}`

    const templateProps: IntroductionMailTemplateProps = {
      customerName: escapeHtml(companyName),
      contactName: escapeHtml(contactName),
      opportunityName: escapeHtml(deal.name),
      productName: escapeHtml(products.join(', ') || 'Products to be discussed'),
      salespersonName: escapeHtml(salespersonName),
      salespersonEmail: escapeHtml(salespersonEmail),
      organizationName: escapeHtml(organizationName),
      customMessage: customMessage ? escapeHtml(customMessage) : undefined,
      dealUrl,
      bodyHtml,
    }

    const { html, text } = IntroductionMailTemplate(templateProps)

    const result = await sendEmail({
      to: to.join(','),
      cc: cc.join(','),
      replyTo: session.user.email,
      attachments,
      subject: `Introduction: ${deal.name} - ${products.join(', ') || 'Products'}`,
      html,
      text,
    })

    if (!result.delivered) {
      return NextResponse.json({ error: 'Failed to send email. Check SMTP configuration.' }, { status: 500 })
    }

    await prisma.dealEmail.create({
      data: {
        id: crypto.randomUUID(),
        dealId: deal.id,
        type: 'INTRODUCTION',
        to: to.join(','),
        cc: cc.join(','),
        subject: `Introduction: ${deal.name} - ${products.join(', ') || 'Products'}`,
        content: comments ?? '',
        attachmentIds: documentIds,
        sentById: session.user.id,
        sentByName: session.user.name ?? 'Unknown',
      },
    })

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

    await logAudit({
      organizationId: session.user.organizationId,
      actorId: session.user.id,
      action: 'CREATE',
      resource: 'DealEmail',
      resourceId: deal.id,
      metadata: {
        type: 'INTRODUCTION',
        to: to.join(','),
        cc: cc.join(','),
        subject: `Introduction: ${deal.name}`,
      },
    })

    return NextResponse.json({ success: true, delivered: result.delivered })
  } catch (error) {
    if (error instanceof Error && (error.message.includes('Not authenticated') || error.message.includes('session') || error.message.includes('No session'))) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
    }
    console.error('[IntroductionMail] Error:', error)
    return NextResponse.json({ error: 'Failed to send introduction mail' }, { status: 500 })
  }
}