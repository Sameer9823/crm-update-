import 'server-only'
import { prisma } from '@/lib/db'
import { requireApiSession } from '@/lib/session'

export interface IntegrationItem {
  id: string
  name: string
  type: string
  isActive: boolean
  configSummary: string
  createdAt: string
}

export interface WebhookDeliveryItem {
  id: string
  event: string
  url: string
  success: boolean
  responseStatus: number | null
  error: string | null
  attempt: number
  deliveredAt: string
}

const CONFIG_TYPES = [
  { type: 'webhook', label: 'Webhook', description: 'Send events to an external URL on lead/deal/meeting changes.' },
  { type: 'slack', label: 'Slack', description: 'Post notifications to a Slack channel via an incoming webhook.' },
  { type: 'calendar', label: 'Calendar sync', description: 'Sync meetings and field visits to an external calendar feed.' },
  { type: 'email', label: 'Email forwarding', description: 'Forward specific notification types to an external inbox.' },
] as const

export function getIntegrationTypes() {
  return CONFIG_TYPES
}

/** Summarizes config for display without dumping the full (potentially sensitive) JSON blob into the list view. */
function summarize(config: unknown): string {
  if (config && typeof config === 'object') {
    const obj = config as Record<string, unknown>
    if (typeof obj.url === 'string') return obj.url
    if (typeof obj.channel === 'string') return `#${obj.channel}`
    if (typeof obj.email === 'string') return obj.email
  }
  return 'Configured'
}

async function assertIntegrationAccess() {
  const session = await requireApiSession()
  if (!(session.user.permissions as string[]).includes('organizations.update')) {
    throw new Error('You do not have permission to do this.')
  }
  return session
}

export async function getIntegrations(): Promise<IntegrationItem[]> {
  const session = await assertIntegrationAccess()
  const rows = await prisma.integration.findMany({
    where: { organizationId: session.user.organizationId },
    orderBy: { createdAt: 'desc' },
  })
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    type: r.type,
    isActive: r.isActive,
    configSummary: summarize(r.config),
    createdAt: r.createdAt.toISOString(),
  }))
}

/**
 * Get webhook delivery history for an integration
 */
export async function getWebhookDeliveries(
  integrationId: string,
  limit = 50,
  offset = 0
): Promise<{ deliveries: WebhookDeliveryItem[]; total: number; hasMore: boolean }> {
  const session = await assertIntegrationAccess()

  // Verify integration belongs to organization
  const integration = await prisma.integration.findFirst({
    where: {
      id: integrationId,
      organizationId: session.user.organizationId,
    },
  })

  if (!integration) {
    throw new Error('Integration not found')
  }

  const [deliveries, total] = await Promise.all([
    prisma.webhookDelivery.findMany({
      where: { integrationId },
      orderBy: { deliveredAt: 'desc' },
      take: limit,
      skip: offset,
    }),
    prisma.webhookDelivery.count({ where: { integrationId } }),
  ])

  return {
    deliveries: deliveries.map((d) => ({
      id: d.id,
      event: d.event,
      url: d.url,
      success: d.success,
      responseStatus: d.responseStatus,
      error: d.error,
      attempt: d.attempt,
      deliveredAt: d.deliveredAt.toISOString(),
    })),
    total,
    hasMore: offset + deliveries.length < total,
  }
}

interface WebhookDeliveryResult {
  success: boolean
  responseStatus: number | null
  responseBody: string | null
  error: string | null
}

async function deliverWebhook(input: { url: string; event: string; payload: unknown }): Promise<WebhookDeliveryResult> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 10_000)
  try {
    const response = await fetch(input.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Kawman-Event': input.event,
      },
      body: JSON.stringify(input.payload),
      signal: controller.signal,
    })
    const responseBody = await response.text().catch(() => '')
    return {
      success: response.ok,
      responseStatus: response.status,
      responseBody: responseBody.slice(0, 1000) || null,
      error: response.ok ? null : `Webhook responded with ${response.status}`,
    }
  } catch (err) {
    return {
      success: false,
      responseStatus: null,
      responseBody: null,
      error: err instanceof Error ? err.message : 'Webhook request failed',
    }
  } finally {
    clearTimeout(timeout)
  }
}

/**
 * Test a webhook integration by sending a test payload
 */
export async function testWebhookIntegration(integrationId: string): Promise<{ success: boolean; message: string }> {
  const session = await assertIntegrationAccess()

  const integration = await prisma.integration.findFirst({
    where: {
      id: integrationId,
      organizationId: session.user.organizationId,
      type: 'webhook',
    },
  })

  if (!integration) {
    throw new Error('Webhook integration not found')
  }

  const config = integration.config as Record<string, unknown>
  const url = config.url as string

  if (!url) {
    throw new Error('Webhook URL not configured')
  }

  const payload = {
    message: 'This is a test webhook from Kawman ExAct',
    timestamp: new Date().toISOString(),
    integrationName: integration.name,
  }

  const result = await deliverWebhook({ url, event: 'test', payload })

  await prisma.webhookDelivery.create({
    data: {
      integrationId: integration.id,
      event: 'test',
      url,
      payload,
      success: result.success,
      responseStatus: result.responseStatus,
      responseBody: result.responseBody,
      error: result.error,
      attempt: 1,
    },
  })

  return {
    success: result.success,
    message: result.success ? 'Test webhook sent successfully' : `Test webhook failed: ${result.error}`,
  }
}

/**
 * Retry a failed webhook delivery
 */
export async function retryWebhookDelivery(deliveryId: string): Promise<{ success: boolean; message: string }> {
  const session = await assertIntegrationAccess()

  const delivery = await prisma.webhookDelivery.findFirst({
    where: {
      id: deliveryId,
      integration: {
        organizationId: session.user.organizationId,
      },
    },
    include: {
      integration: true,
    },
  })

  if (!delivery) {
    throw new Error('Webhook delivery not found')
  }

  if (delivery.success) {
    return { success: false, message: 'Delivery was already successful' }
  }

  const result = await deliverWebhook({
    url: delivery.url,
    event: delivery.event,
    payload: delivery.payload,
  })

  await prisma.webhookDelivery.update({
    where: { id: delivery.id },
    data: {
      success: result.success,
      responseStatus: result.responseStatus,
      responseBody: result.responseBody,
      error: result.error,
      attempt: delivery.attempt + 1,
      deliveredAt: new Date(),
    },
  })

  return {
    success: result.success,
    message: result.success ? 'Retry sent successfully' : `Retry failed: ${result.error}`,
  }
}
