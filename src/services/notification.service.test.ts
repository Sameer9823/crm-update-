import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  notificationCreate: vi.fn(),
  userFindUnique: vi.fn(),
  sendEmail: vi.fn(),
  after: vi.fn(),
  queueEmail: vi.fn(),
}))

vi.mock('next/server', () => ({ after: mocks.after }))
vi.mock('@/lib/db', () => ({
  prisma: {
    notification: { create: mocks.notificationCreate },
    user: { findUnique: mocks.userFindUnique },
  },
}))
vi.mock('@/lib/email', () => ({ sendEmail: mocks.sendEmail }))
vi.mock('@/lib/email/templates', () => ({
  LeadAssignedTemplate: () => ({ html: '<p>lead</p>', text: 'lead' }),
  DealStageChangedTemplate: () => ({ html: '<p>deal</p>', text: 'deal' }),
  DailyReportReminderTemplate: () => ({ html: '<p>report</p>', text: 'report' }),
  FieldVisitAssignedTemplate: () => ({ html: '<p>visit</p>', text: 'visit' }),
  AIReportReadyTemplate: () => ({ html: '<p>report</p>', text: 'report' }),
  FileSharedTemplate: () => ({ html: '<p>file</p>', text: 'file' }),
  MentionNotificationTemplate: () => ({ html: '<p>mention</p>', text: 'mention' }),
}))
vi.mock('@/services/queue.service', () => ({ queueEmail: mocks.queueEmail }))

import { createNotification } from './notification.service'

let afterTask: (() => Promise<void>) | null = null

beforeEach(() => {
  vi.clearAllMocks()
  afterTask = null
  mocks.notificationCreate.mockResolvedValue({ id: 'notif-1' })
  mocks.userFindUnique.mockResolvedValue({ email: 'user@example.com', name: 'User' })
  mocks.sendEmail.mockResolvedValue({ delivered: true })
  mocks.after.mockImplementation((task: () => Promise<void>) => {
    afterTask = task
  })
})

describe('notification email delivery', () => {
  it('sends the email after the response instead of queueing it', async () => {
    await createNotification({
      organizationId: 'org-1',
      userId: 'user-1',
      type: 'MENTION',
      title: 'Mentioned',
      message: 'You were mentioned',
      sendEmail: true,
      emailTemplate: 'mention',
      emailData: { contextType: 'deal' },
    })

    expect(mocks.notificationCreate).toHaveBeenCalled()
    expect(mocks.after).toHaveBeenCalledTimes(1)
    expect(mocks.queueEmail).not.toHaveBeenCalled()
    expect(mocks.sendEmail).not.toHaveBeenCalled()

    await afterTask!()

    expect(mocks.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'user@example.com',
        subject: 'You Were Mentioned in deal',
        html: '<p>mention</p>',
      })
    )
  })

  it('does not send an email when the notification does not request one', async () => {
    await createNotification({
      organizationId: 'org-1',
      userId: 'user-1',
      type: 'MENTION',
      title: 'Mentioned',
      message: 'You were mentioned',
    })

    expect(mocks.notificationCreate).toHaveBeenCalled()
    expect(mocks.after).not.toHaveBeenCalled()
    expect(mocks.sendEmail).not.toHaveBeenCalled()
  })
})