import 'server-only'
import { after } from 'next/server'
import { prisma } from '@/lib/db'
import { getStartOfDayInKolkata } from '@/lib/date'
import type { Prisma } from '@/generated/prisma'
import {
  LeadAssignedTemplate,
  DealStageChangedTemplate,
  DailyReportReminderTemplate,
  FieldVisitAssignedTemplate,
  AIReportReadyTemplate,
  FileSharedTemplate,
  MentionNotificationTemplate,
} from '@/lib/email/templates'
import type {
  LeadAssignedTemplateProps,
  DealStageChangedTemplateProps,
  DailyReportReminderTemplateProps,
  FieldVisitAssignedTemplateProps,
  AIReportReadyTemplateProps,
  FileSharedTemplateProps,
  MentionNotificationTemplateProps,
} from '@/lib/email/templates'
import { sendEmail } from '@/lib/email'
import { getStartOfDayInKolkata } from '@/lib/date'

/**
 * Notification Service
 * 
 * Centralized notification dispatch supporting:
 * - In-app notifications (written directly to the database)
 * - Email notifications (sent after the response via next `after()`, with a
 *   direct-send fallback when there is no request scope)
 * - Template-based emails
 * - User preferences (future)
 */

export interface NotificationInput {
  organizationId: string
  userId: string
  type: Prisma.NotificationCreateInput['type']
  title: string
  message: string
  data?: Prisma.InputJsonValue
  sendEmail?: boolean
  emailTemplate?: 'lead-assigned' | 'deal-stage-changed' | 'daily-report-reminder' | 'field-visit-assigned' | 'ai-report-ready' | 'file-shared' | 'mention'
  emailData?: Record<string, unknown>
}

/**
 * Create an in-app notification
 *
 * Writes directly to the database so notifications are immediately visible
 * without depending on a running Redis worker. Email dispatch is still
 * queued (and falls back gracefully when Redis is unavailable).
 */
export async function createNotification(args: NotificationInput): Promise<string | null> {
  const { organizationId, userId, type, title, message, data, sendEmail, emailTemplate, emailData } = args

  // Create in-app notification directly in the database
  const notification = await prisma.notification.create({
    data: {
      organizationId,
      userId,
      type,
      title,
      message,
      data: data as Prisma.InputJsonValue,
    },
  })

  // Send email after the response has been delivered (falls back to a
  // direct send when there is no request scope, e.g. cron/worker contexts).
  if (sendEmail && emailTemplate && emailData) {
    try {
      after(() => sendNotificationEmail(userId, emailTemplate, emailData))
    } catch {
      void sendNotificationEmail(userId, emailTemplate, emailData)
    }
  }

  return notification.id
}

/**
 * Create multiple notifications at once (bulk)
 */
export async function createBulkNotifications(notifications: NotificationInput[]): Promise<(string | null)[]> {
  return Promise.all(notifications.map((n) => createNotification(n)))
}

/**
 * Send an email notification using templates (after the response).
 */
async function sendNotificationEmail(
  userId: string,
  template: NotificationInput['emailTemplate'],
  data: Record<string, unknown>
): Promise<void> {
  // Get user email
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, name: true },
  })

  if (!user?.email) {
    console.warn(`[NOTIFICATION] User ${userId} has no email, skipping email notification`)
    return
  }

  let emailHtml = ''
  let emailText = ''
  let subject = ''

  switch (template) {
    case 'lead-assigned': {
      const { html, text } = LeadAssignedTemplate(data as unknown as LeadAssignedTemplateProps)
      emailHtml = html
      emailText = text
      subject = `New Project Lead Assigned: ${data.leadName}`
      break
    }
    case 'deal-stage-changed': {
      const { html, text } = DealStageChangedTemplate(data as unknown as DealStageChangedTemplateProps)
      emailHtml = html
      emailText = text
      subject = `Project Updated: ${data.dealName}`
      break
    }
    case 'daily-report-reminder': {
      const { html, text } = DailyReportReminderTemplate(data as unknown as DailyReportReminderTemplateProps)
      emailHtml = html
      emailText = text
      subject = data.isDraft ? 'Complete Your Daily Report' : 'Daily Report Reminder'
      break
    }
    case 'field-visit-assigned': {
      const { html, text } = FieldVisitAssignedTemplate(data as unknown as FieldVisitAssignedTemplateProps)
      emailHtml = html
      emailText = text
      subject = `Field Visit Assigned: ${data.visitTitle}`
      break
    }
    case 'ai-report-ready': {
      const { html, text } = AIReportReadyTemplate(data as unknown as AIReportReadyTemplateProps)
      emailHtml = html
      emailText = text
      subject = `AI Report Ready: ${data.reportTitle}`
      break
    }
    case 'file-shared': {
      const { html, text } = FileSharedTemplate(data as unknown as FileSharedTemplateProps)
      emailHtml = html
      emailText = text
      subject = `File Shared: ${data.fileName}`
      break
    }
    case 'mention': {
      const { html, text } = MentionNotificationTemplate(data as unknown as MentionNotificationTemplateProps)
      emailHtml = html
      emailText = text
      subject = `You Were Mentioned in ${data.contextType}`
      break
    }
    default:
      console.warn(`[NOTIFICATION] Unknown email template: ${template}`)
      return
  }

  // Send the email directly (after the response)
  await sendEmail({
    to: user.email,
    subject,
    html: emailHtml,
    text: emailText,
  })
}

/**
 * Send email directly (bypassing queue) - for critical emails like password reset
 */
export async function sendDirectEmail(
  to: string,
  subject: string,
  html: string,
  text?: string
): Promise<{ delivered: boolean }> {
  return sendEmail({ to, subject, html, text })
}

/**
 * Get user notifications with pagination
 */
export async function getUserNotifications(args: {
  userId: string
  organizationId: string
  limit?: number
  offset?: number
  unreadOnly?: boolean
}) {
  const { userId, organizationId, limit = 20, offset = 0, unreadOnly = false } = args

  const where: Prisma.NotificationWhereInput = {
    userId,
    organizationId,
    ...(unreadOnly && { isRead: false }),
  }

  const [notifications, total, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: limit,
      skip: offset,
    }),
    prisma.notification.count({ where }),
    prisma.notification.count({
      where: { userId, organizationId, isRead: false },
    }),
  ])

  return {
    notifications,
    total,
    unreadCount,
    hasMore: offset + notifications.length < total,
  }
}

/**
 * Mark notifications as read
 */
export async function markNotificationsRead(args: {
  userId: string
  organizationId: string
  notificationIds?: string[]
  markAll?: boolean
}) {
  const { userId, organizationId, notificationIds, markAll } = args

  if (markAll) {
    return prisma.notification.updateMany({
      where: { userId, organizationId, isRead: false },
      data: { isRead: true, readAt: new Date() },
    })
  }

  if (notificationIds?.length) {
    return prisma.notification.updateMany({
      where: { id: { in: notificationIds }, userId, organizationId },
      data: { isRead: true, readAt: new Date() },
    })
  }

  return { count: 0 }
}

/**
 * Delete a notification
 */
export async function deleteNotification(notificationId: string, userId: string, organizationId: string) {
  return prisma.notification.delete({
    where: { id: notificationId, userId, organizationId },
  })
}

export async function deleteAllNotifications(userId: string, organizationId: string) {
  return prisma.notification.deleteMany({
    where: { userId, organizationId },
  })
}

/**
 * Get unread notification count for a user
 */
export async function getUnreadCount(userId: string, organizationId: string): Promise<number> {
  return prisma.notification.count({
    where: { userId, organizationId, isRead: false },
  })
}

/**
 * Notification triggers - call these from services when events occur
 */

export async function notifyLeadAssigned(args: {
  organizationId: string
  userId: string
  leadId: string
  leadName: string
  leadCompany?: string
  assignedByName: string
  leadUrl: string
}) {
  const { organizationId, userId, leadId, leadName, leadCompany, assignedByName, leadUrl } = args

  await createNotification({
    organizationId,
    userId,
    type: 'NEW_LEAD',
    title: 'New Project Lead Assigned',
    message: `${assignedByName} assigned you "${leadName}"${leadCompany ? ` at ${leadCompany}` : ''}`,
    data: { leadId, leadName, leadCompany, assignedByName, leadUrl },
    sendEmail: true,
    emailTemplate: 'lead-assigned',
    emailData: { leadName, leadCompany, assignedByName, leadUrl, organizationName: '' },
  })
}

export async function notifyDealStageChanged(args: {
  organizationId: string
  userId: string
  dealId: string
  dealName: string
  dealValue?: number
  currency?: string
  fromStage: string
  toStage: string
  changedByName: string
  dealUrl: string
}) {
  const { organizationId, userId, dealId, dealName, dealValue, currency, fromStage, toStage, changedByName, dealUrl } = args

  const stageLabels: Record<string, string> = {
    NEW: 'NEW',
    INTRODUCTION: 'INTRODUCTION',
    PROJECT_OPPORTUNITY: 'PROJECT OPPORTUNITY',
    REQUESTED: 'REQUESTED',
    IN_PROCESS: 'IN PROCESS',
    APPROVED: 'APPROVED',
    WON: 'WON',
    LOST: 'LOST',
    REJECTED: 'REJECTED',
  }

  await createNotification({
    organizationId,
    userId,
    type: 'DEAL_UPDATED',
    title: 'Project Stage Updated',
    message: `${changedByName} moved "${dealName}" from ${stageLabels[fromStage] || fromStage} to ${stageLabels[toStage] || toStage}`,
    data: { dealId, dealName, dealValue, currency, fromStage, toStage, changedByName, dealUrl },
    sendEmail: true,
    emailTemplate: 'deal-stage-changed',
    emailData: { dealName, dealValue, currency, fromStage, toStage, changedByName, dealUrl, organizationName: '' },
  })
}

/**
 * Sample Request Notifications
 */
export async function notifySampleRequested(args: {
  organizationId: string
  sampleRequestId: string
  sampleRequestNumber: string
  dealName: string
  requestedByName: string
  sampleRequestUrl: string
}) {
  const { organizationId, sampleRequestId, sampleRequestNumber, dealName, requestedByName, sampleRequestUrl } = args

  // Notify sample team (users with samples.manage permission)
  const sampleTeamUsers = await prisma.user.findMany({
    where: {
      organizationId,
      roles: { some: { role: { name: { in: ['SAMPLE_TEAM'] } } } },
    },
    select: { id: true },
  })

  await Promise.all(
    sampleTeamUsers.map((user) =>
      createNotification({
        organizationId,
        userId: user.id,
        type: 'SAMPLE_UPDATE',
        title: 'New Sample Request',
        message: `${requestedByName} requested samples for "${dealName}" (${sampleRequestNumber})`,
        data: { sampleRequestId, sampleRequestNumber, dealName, requestedByName, sampleRequestUrl },
        sendEmail: true,
        emailTemplate: 'deal-stage-changed',
        emailData: { dealName, sampleRequestNumber, requestedByName, sampleRequestUrl, organizationName: '' },
      })
    )
  )
}

export async function notifySampleDispatched(args: {
  organizationId: string
  sampleRequestId: string
  sampleRequestNumber: string
  dealName: string
  dispatchedByName: string
  sampleRequestUrl: string
  createdById: string
}) {
  const { organizationId, sampleRequestId, sampleRequestNumber, dealName, dispatchedByName, sampleRequestUrl, createdById } = args

  // Notify the requester
  await createNotification({
    organizationId,
    userId: createdById,
    type: 'SAMPLE_UPDATE',
    title: 'Sample Dispatched',
    message: `Your sample request ${sampleRequestNumber} for "${dealName}" has been dispatched`,
    data: { sampleRequestId, sampleRequestNumber, dealName, dispatchedByName, sampleRequestUrl },
    sendEmail: true,
    emailTemplate: 'deal-stage-changed',
    emailData: { dealName, sampleRequestNumber, dispatchedByName, sampleRequestUrl, organizationName: '' },
  })
}

export async function notifySampleReached(args: {
  organizationId: string
  sampleRequestId: string
  sampleRequestNumber: string
  dealName: string
  reachedByName: string
  sampleRequestUrl: string
  createdById: string
}) {
  const { organizationId, sampleRequestId, sampleRequestNumber, dealName, reachedByName, sampleRequestUrl, createdById } = args

  // Notify the requester
  await createNotification({
    organizationId,
    userId: createdById,
    type: 'SAMPLE_UPDATE',
    title: 'Sample Reached',
    message: `Your sample request ${sampleRequestNumber} for "${dealName}" has been received`,
    data: { sampleRequestId, sampleRequestNumber, dealName, reachedByName, sampleRequestUrl },
    sendEmail: true,
    emailTemplate: 'deal-stage-changed',
    emailData: { dealName, sampleRequestNumber, reachedByName, sampleRequestUrl, organizationName: '' },
  })
}

export async function notifyDailyReportReminder(args: {
  organizationId: string
  userId: string
  date: Date
  reportUrl: string
  isDraft?: boolean
}) {
  const { organizationId, userId, date, reportUrl, isDraft } = args

  await createNotification({
    organizationId,
    userId,
    type: 'DAILY_REPORT_SUBMITTED',
    title: isDraft ? 'Complete Your Daily Report' : 'Daily Report Reminder',
    message: isDraft
      ? `You have a draft report for ${date.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' })}`
      : `Don't forget to submit your daily report for ${date.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' })}`,
    data: { date, reportUrl, isDraft },
    sendEmail: true,
    emailTemplate: 'daily-report-reminder',
    emailData: { userName: '', date, reportUrl, organizationName: '', isDraft },
  })
}

export async function notifyFieldVisitAssigned(args: {
  organizationId: string
  userId: string
  visitId: string
  visitTitle: string
  companyName: string
  address: string
  scheduledAt: Date
  assignedByName: string
  visitUrl: string
}) {
  const { organizationId, userId, visitId, visitTitle, companyName, address, scheduledAt, assignedByName, visitUrl } = args

  await createNotification({
    organizationId,
    userId,
    type: 'VISIT_ASSIGNED',
    title: 'Field Visit Assigned',
    message: `${assignedByName} assigned you a visit to ${companyName}`,
    data: { visitId, visitTitle, companyName, address, scheduledAt, assignedByName, visitUrl },
    sendEmail: true,
    emailTemplate: 'field-visit-assigned',
    emailData: { visitTitle, companyName, address, scheduledAt, assignedByName, visitUrl, organizationName: '' },
  })
}

export async function notifyAIReportReady(args: {
  organizationId: string
  userId: string
  reportId: string
  reportTitle: string
  reportType: string
  generatedByName: string
  reportUrl: string
  summary?: string
}) {
  const { organizationId, userId, reportId, reportTitle, reportType, generatedByName, reportUrl, summary } = args

  await createNotification({
    organizationId,
    userId,
    type: 'AI_REPORT_READY',
    title: 'AI Report Ready',
    message: `Your ${reportType} report "${reportTitle}" has been generated`,
    data: { reportId, reportTitle, reportType, generatedByName, reportUrl, summary },
    sendEmail: true,
    emailTemplate: 'ai-report-ready',
    emailData: { reportTitle, reportType, generatedByName, reportUrl, organizationName: '', summary },
  })
}

export async function notifyFileShared(args: {
  organizationId: string
  userId: string
  fileId: string
  fileName: string
  fileType: string
  fileSize: number
  sharedByName: string
  permission: 'VIEWER' | 'EDITOR' | 'MANAGER'
  fileUrl: string
  message?: string
}) {
  const { organizationId, userId, fileId, fileName, fileType, fileSize, sharedByName, permission, fileUrl, message } = args

  await createNotification({
    organizationId,
    userId,
    type: 'FILE_SHARED',
    title: 'File Shared with You',
    message: `${sharedByName} shared "${fileName}" with ${permission === 'VIEWER' ? 'view' : permission === 'EDITOR' ? 'edit' : 'full'} access`,
    data: { fileId, fileName, fileType, fileSize, sharedByName, permission, fileUrl, message },
    sendEmail: true,
    emailTemplate: 'file-shared',
    emailData: { fileName, fileType, fileSize, sharedByName, permission, fileUrl, organizationName: '', message },
  })
}

export async function notifyMention(args: {
  organizationId: string
  userId: string
  mentionedByName: string
  contextType: 'comment' | 'task' | 'note' | 'report'
  contextTitle: string
  contextPreview: string
  contextUrl: string
}) {
  const { organizationId, userId, mentionedByName, contextType, contextTitle, contextPreview, contextUrl } = args

  await createNotification({
    organizationId,
    userId,
    type: 'FILE_SHARED',
    title: 'You Were Mentioned',
    message: `${mentionedByName} mentioned you in a ${contextType}`,
    data: { mentionedByName, contextType, contextTitle, contextPreview, contextUrl },
    sendEmail: true,
    emailTemplate: 'mention',
    emailData: { mentionedByName, contextType, contextTitle, contextPreview, contextUrl, organizationName: '' },
  })
}

/**
 * Quotation Notifications
 */
export async function notifyQuoteCreated(args: {
  organizationId: string
  quotationId: string
  quotationNumber: string
  dealName: string
  createdByName: string
  quotationUrl: string
}) {
  const { organizationId, quotationId, quotationNumber, dealName, createdByName, quotationUrl } = args

  // Notify approvers (users with quotes.approve permission)
  const approverUsers = await prisma.user.findMany({
    where: {
      organizationId,
      roles: { some: { role: { name: { in: ['MANAGER', 'SALES_MANAGER', 'ADMIN', 'SUPER_ADMIN'] } } } },
    },
    select: { id: true },
  })

  await Promise.all(
    approverUsers.map((user) =>
      createNotification({
        organizationId,
        userId: user.id,
        type: 'QUOTE_UPDATE',
        title: 'New Quotation Pending Approval',
        message: `${createdByName} created quotation ${quotationNumber} for "${dealName}"`,
        data: { quotationId, quotationNumber, dealName, createdByName, quotationUrl },
        sendEmail: true,
        emailTemplate: 'deal-stage-changed',
        emailData: { dealName, quotationNumber, createdByName, quotationUrl, organizationName: '' },
      })
    )
  )
}

export async function notifyQuoteApproved(args: {
  organizationId: string
  quotationId: string
  quotationNumber: string
  dealName: string
  approvedByName: string
  quotationUrl: string
  createdById: string
}) {
  const { organizationId, quotationId, quotationNumber, dealName, approvedByName, quotationUrl, createdById } = args

  // Notify the creator
  await createNotification({
    organizationId,
    userId: createdById,
    type: 'QUOTE_UPDATE',
    title: 'Quotation Approved',
    message: `Your quotation ${quotationNumber} for "${dealName}" has been approved by ${approvedByName}`,
    data: { quotationId, quotationNumber, dealName, approvedByName, quotationUrl },
    sendEmail: true,
    emailTemplate: 'deal-stage-changed',
    emailData: { dealName, quotationNumber, approvedByName, quotationUrl, organizationName: '' },
  })
}

export async function notifyQuoteRejected(args: {
  organizationId: string
  quotationId: string
  quotationNumber: string
  dealName: string
  rejectedByName: string
  reason: string
  quotationUrl: string
  createdById: string
}) {
  const { organizationId, quotationId, quotationNumber, dealName, rejectedByName, reason, quotationUrl, createdById } = args

  // Notify the creator
  await createNotification({
    organizationId,
    userId: createdById,
    type: 'QUOTE_UPDATE',
    title: 'Quotation Rejected',
    message: `Your quotation ${quotationNumber} for "${dealName}" was rejected by ${rejectedByName}: ${reason}`,
    data: { quotationId, quotationNumber, dealName, rejectedByName, reason, quotationUrl },
    sendEmail: true,
    emailTemplate: 'deal-stage-changed',
    emailData: { dealName, quotationNumber, rejectedByName, reason, quotationUrl, organizationName: '' },
  })
}

/**
 * Sales Document (SO/PI) Notifications
 */
export async function notifySalesDocumentCreated(args: {
  organizationId: string
  documentId: string
  documentNumber: string
  documentType: 'SALES_ORDER' | 'PROFORMA_INVOICE'
  dealName: string
  createdByName: string
  documentUrl: string
  dealOwnerId: string
  createdById: string
}) {
  const { organizationId, documentId, documentNumber, documentType, dealName, createdByName, documentUrl, dealOwnerId, createdById } = args

  // Notify deal owner if someone else created it
  if (dealOwnerId !== createdById) {
    await createNotification({
      organizationId,
      userId: dealOwnerId,
      type: 'ORDER_UPDATE',
      title: `${documentType === 'SALES_ORDER' ? 'Sales Order' : 'Proforma Invoice'} Created`,
      message: `${createdByName} created ${documentType === 'SALES_ORDER' ? 'Sales Order' : 'Proforma Invoice'} ${documentNumber} for "${dealName}"`,
      data: { documentId, documentNumber, documentType, dealName, createdByName, documentUrl },
      sendEmail: true,
      emailTemplate: 'deal-stage-changed',
      emailData: { dealName, documentNumber, documentType, createdByName, documentUrl, organizationName: '' },
    })
  }
}

export async function notifySalesDocumentCancelled(args: {
  organizationId: string
  documentId: string
  documentNumber: string
  documentType: 'SALES_ORDER' | 'PROFORMA_INVOICE'
  dealName: string
  cancelledByName: string
  reason: string
  documentUrl: string
  createdById: string
}) {
  const { organizationId, documentId, documentNumber, documentType, dealName, cancelledByName, reason, documentUrl, createdById } = args

  // Notify the creator
  await createNotification({
    organizationId,
    userId: createdById,
    type: 'ORDER_UPDATE',
    title: `${documentType === 'SALES_ORDER' ? 'Sales Order' : 'Proforma Invoice'} Cancelled`,
    message: `${cancelledByName} cancelled ${documentType === 'SALES_ORDER' ? 'Sales Order' : 'Proforma Invoice'} ${documentNumber} for "${dealName}": ${reason}`,
    data: { documentId, documentNumber, documentType, dealName, cancelledByName, reason, documentUrl },
    sendEmail: true,
    emailTemplate: 'deal-stage-changed',
    emailData: { dealName, documentNumber, documentType, cancelledByName, reason, documentUrl, organizationName: '' },
  })
}

/**
 * Daily reminder cron job
 * Checks for:
 * - Quotes expiring in 3 days
 * - Samples dispatched >7 days ago and not reached
 * - Approved quotes with no SO/PI after 7 days
 */
export async function runDailyReminders(): Promise<void> {
  const organizations = await prisma.organization.findMany({
    select: { id: true },
  })

  const today = new Date()
  const threeDaysLater = new Date(today.getTime() + 3 * 24 * 60 * 60 * 1000)
  const sevenDaysAgo = new Date(today.getTime() - 7 * 24 * 60 * 60 * 1000)

  for (const org of organizations) {
    // 1. Quotes expiring in 3 days
    const expiringQuotes = await prisma.quotation.findMany({
      where: {
        organizationId: org.id,
        status: { in: ['REQUESTED', 'APPROVED'] },
        validityDate: { gte: today, lte: threeDaysLater },
      },
      select: { id: true, quotationNumber: true, dealId: true, validityDate: true, deal: { select: { name: true, ownerId: true } } },
    })

    for (const quote of expiringQuotes) {
      if (quote.deal?.ownerId) {
        // Check if we already sent a reminder for this quote today
        const existingReminder = await prisma.notification.findFirst({
          where: {
            organizationId: org.id,
            userId: quote.deal.ownerId,
            type: 'QUOTE_UPDATE',
            data: { path: ['quotationId'], equals: quote.id },
            createdAt: { gte: getStartOfDayInKolkata(today) },
          },
        })

        if (!existingReminder) {
          await createNotification({
            organizationId: org.id,
            userId: quote.deal.ownerId,
            type: 'QUOTE_UPDATE',
            title: 'Quotation Expiring Soon',
            message: `Quotation ${quote.quotationNumber} for "${quote.deal?.name}" expires in 3 days`,
            data: { quotationId: quote.id, quotationNumber: quote.quotationNumber, dealName: quote.deal?.name, reminderType: 'EXPIRING_SOON' },
          })
        }
      }
    }

    // 2. Samples dispatched >7 days ago and not reached
    const staleSamples = await prisma.sampleRequest.findMany({
      where: {
        organizationId: org.id,
        status: 'DISPATCHED',
        dispatchedAt: { lt: sevenDaysAgo },
        reachedAt: null,
      },
      select: { id: true, number: true, dealId: true, requestedById: true, deal: { select: { name: true } } },
    })

    for (const sample of staleSamples) {
      if (sample.requestedById) {
        const existingReminder = await prisma.notification.findFirst({
          where: {
            organizationId: org.id,
            userId: sample.requestedById,
            type: 'SAMPLE_UPDATE',
            data: { path: ['sampleRequestId'], equals: sample.id },
            createdAt: { gte: getStartOfDayInKolkata(today) },
          },
        })

        if (!existingReminder) {
          await createNotification({
            organizationId: org.id,
            userId: sample.requestedById,
            type: 'SAMPLE_UPDATE',
            title: 'Sample Not Reached',
            message: `Sample request ${sample.number} for "${sample.deal?.name}" dispatched over 7 days ago but not marked as reached`,
            data: { sampleRequestId: sample.id, sampleRequestNumber: sample.number, dealName: sample.deal?.name, reminderType: 'NOT_REACHED_7D' },
          })
        }
      }
    }

    // 3. Approved quotes with no SO/PI after 7 days
    const approvedQuotesNoSOPI = await prisma.quotation.findMany({
      where: {
        organizationId: org.id,
        status: 'APPROVED',
        approvedAt: { lt: sevenDaysAgo },
        salesDocuments: { none: { status: 'ISSUED' } },
      },
      select: { id: true, quotationNumber: true, dealId: true, deal: { select: { name: true, ownerId: true } } },
    })

    for (const quote of approvedQuotesNoSOPI) {
      if (quote.deal?.ownerId) {
        const existingReminder = await prisma.notification.findFirst({
          where: {
            organizationId: org.id,
            userId: quote.deal.ownerId,
            type: 'QUOTE_UPDATE',
            data: { path: ['quotationId'], equals: quote.id },
            createdAt: { gte: getStartOfDayInKolkata(today) },
          },
        })

        if (!existingReminder) {
          await createNotification({
            organizationId: org.id,
            userId: quote.deal.ownerId,
            type: 'QUOTE_UPDATE',
            title: 'Approved Quote - No SO/PI Created',
            message: `Approved quotation ${quote.quotationNumber} for "${quote.deal?.name}" has no Sales Order or Proforma Invoice after 7 days`,
            data: { quotationId: quote.id, quotationNumber: quote.quotationNumber, dealName: quote.deal?.name, reminderType: 'NO_SOPI_7D' },
          })
        }
      }
    }
  }
}
