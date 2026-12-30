import 'server-only'
import { addJob, QUEUE_NAMES } from '@/lib/queue'
import type {
  NotificationJobData,
  AIReportJobData,
  FileProcessingJobData,
} from '@/workers/types'

/**
 * Queue Service
 *
 * High-level API for adding jobs to queues.
 * Provides type-safe methods for each queue type.
 * Email and webhook dispatch are handled directly via Next `after()` and
 * fetch (see notification.service.ts and integration.service.ts), so the
 * queue helpers below are no longer used for email/webhook traffic.
 */

// ============================================================
// Notification Queue
// ============================================================

export async function queueNotification(data: NotificationJobData): Promise<string | null> {
  return addJob(QUEUE_NAMES.NOTIFICATION, 'create-notification', data, {
    priority: 2, // Medium priority
  })
}

export async function queueBulkNotifications(
  notifications: NotificationJobData[]
): Promise<(string | null)[]> {
  return Promise.all(notifications.map((notification) => queueNotification(notification)))
}

// ============================================================
// AI Report Queue
// ============================================================

export async function queueAIReport(data: AIReportJobData): Promise<string | null> {
  return addJob(QUEUE_NAMES.AI_REPORT, 'generate-report', data, {
    priority: 2,
    attempts: 2, // Fewer retries for expensive AI operations
  })
}

// ============================================================
// File Processing Queue
// ============================================================

export async function queueFileProcessing(data: FileProcessingJobData): Promise<string | null> {
  return addJob(QUEUE_NAMES.FILE_PROCESSING, `process-${data.operation}`, data, {
    priority: 3,
  })
}

export async function queueVirusScan(fileId: string, organizationId: string): Promise<string | null> {
  return queueFileProcessing({
    fileId,
    organizationId,
    operation: 'virus-scan',
  })
}

export async function queueOCR(fileId: string, organizationId: string): Promise<string | null> {
  return queueFileProcessing({
    fileId,
    organizationId,
    operation: 'ocr',
  })
}

export async function queueThumbnail(fileId: string, organizationId: string): Promise<string | null> {
  return queueFileProcessing({
    fileId,
    organizationId,
    operation: 'thumbnail',
  })
}

// ============================================================
// Utility Functions
// ============================================================

/**
 * Check if queues are available (Redis is connected)
 */
export function areQueuesAvailable(): boolean {
  // This will be true if Redis is configured
  return !!process.env.REDIS_URL
}

/**
 * Get queue health status
 */
export async function getQueueHealth() {
  const { getAllQueueStats } = await import('@/lib/queue')
  return getAllQueueStats()
}
