import 'server-only'
import { prisma } from '@/lib/db'
import { requireApiSession } from '@/lib/session'

export type CalendarEventType = 'visit'

export interface CalendarEvent {
  type: CalendarEventType
  id: string
  title: string
  /** ISO date-time. */
  at: string
  subtitle: string
  href: string
  isOverdue?: boolean
}

/**
 * Calendar (audit: "Calendar View — meetings/visits only in
 * table/list"). Pulls FieldVisit.scheduledAt rather than introducing
 * a new "event" concept the rest of the app doesn't have.
 */
export async function getCalendarEvents(year: number, month: number): Promise<CalendarEvent[]> {
  const session = await requireApiSession()
  const organizationId = session.user.organizationId

  const rangeStart = new Date(year, month - 1, 1)
  rangeStart.setDate(rangeStart.getDate() - 7)
  const rangeEnd = new Date(year, month, 1)
  rangeEnd.setDate(rangeEnd.getDate() + 7)

  const visits = await prisma.fieldVisit.findMany({
    where: { organizationId, scheduledAt: { gte: rangeStart, lt: rangeEnd } },
    select: { id: true, title: true, scheduledAt: true, company: { select: { name: true } } },
  })

  const now = new Date()

  const events: CalendarEvent[] = visits.map((v) => ({
    type: 'visit',
    id: v.id,
    title: v.title,
    at: v.scheduledAt.toISOString(),
    subtitle: v.company?.name ?? 'Field visit',
    href: '/field-sales',
    isOverdue: v.scheduledAt < now,
  }))

  return events.sort((a, b) => a.at.localeCompare(b.at))
}
