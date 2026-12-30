import 'server-only'
import dns from 'dns/promises'
import { prisma } from '@/lib/db'
import { requireApiSession } from '@/lib/session'
import { queueWebhook } from '@/services/queue.service'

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

function isIpv4Loopback(ip: string): boolean {
  return ip === '127.0.0.1' || ip.startsWith('127.')
}

function isIpv6Loopback(ip: string): boolean {
  return ip === '::1' || ip === '0:0:0:0:0:0:0:1'
}

function isIpv4LinkLocal(ip: string): boolean {
  return ip.startsWith('169.254.')
}

function isIpv4Private(ip: string): boolean {
  if (ip.startsWith('10.')) return true
  if (ip.startsWith('172.')) {
    const parts = ip.split('.')
    if (parts.length === 4) {
      const second = Number(parts[1])
      if (!isNaN(second) && second >= 16 && second <= 31) return true
    }
  }
  if (ip.startsWith('192.168.')) return true
  return false
}

function isIpv6UniqueLocal(ip: string): boolean {
  return ip.startsWith('fc00:') || ip.startsWith('fd')
}

function isIpv6LinkLocal(ip: string): boolean {
  return ip.startsWith('fe80:')
}

function isIpUnspecified(ip: string): boolean {
  return ip === '0.0.0.0' || ip === '::'
}

function stripIpv6Brackets(hostname: string): string {
  return hostname.replace(/^[\[\]]|[\[\]]$/g, '')
}

function isRestrictedIp(ip: string): boolean {
  return (
    isIpv4Loopback(ip) ||
    isIpv6Loopback(ip) ||
    isIpv4LinkLocal(ip) ||
    isIpv4Private(ip) ||
    isIpv6UniqueLocal(ip) ||
    isIpv6LinkLocal(ip) ||
    isIpUnspecified(ip)
  )
}

/** Validates a webhook URL: HTTPS only, resolves via DNS, rejects
 *  loopback/private/link-local/unique-local/unspecified addresses (IPv4 + IPv6).
 *  Strips IPv6 brackets from the hostname. Refuses if DNS lookup fails. */
async function validateWebhookUrl(url: string): Promise<{ valid: boolean; error?: string; hostname: string }> {
  let urlObj: URL
  try {
    urlObj = new URL(url)
  } catch {
    return { valid: false, error: 'Invalid webhook URL', hostname: '' }
  }

  if (urlObj.protocol !== 'https:') {
    return { valid: false, error: 'Webhook URL must use HTTPS', hostname: urlObj.hostname }
  }

  // Strip IPv6 brackets
  const hostname = stripIpv6Brackets(urlObj.hostname)

  let ips: string[]
  try {
    const result = await dns.lookup(hostname, { all: true, family: 0 })
    const records = Array.isArray(result) ? result : [result]
    ips = records.map((r: { address: string }) => r.address)
  } catch {
    return { valid: false, error: 'DNS lookup failed for webhook URL', hostname }
  }

  if (ips.length === 0) {
    return { valid: false, error: 'DNS lookup returned no addresses', hostname }
  }

  for (const ip of ips) {
    if (isRestrictedIp(ip)) {
      return { valid: false, error: `Webhook URL resolves to a restricted address (${ip})`, hostname }
    }
  }

  return { valid: true, hostname }
}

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

export async function getIntegrations(): Promise<IntegrationItem[]> {
  const session = await requireApiSession()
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
  const session = await requireApiSession()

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

/**
 * Test a webhook integration by sending a test payload
 */
export async function testWebhookIntegration(integrationId: string): Promise<{ success: boolean; message: string }> {
  const session = await requireApiSession()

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
  const secret = config.secret as string | undefined

  if (!url) {
    throw new Error('Webhook URL not configured')
  }

  const validation = await validateWebhookUrl(url)
  if (!validation.valid) {
    throw new Error(validation.error)
  }

  // Queue a test webhook
  const jobId = await queueWebhook({
    url,
    event: 'test',
    payload: {
      message: 'This is a test webhook from Kawman ExAct',
      timestamp: new Date().toISOString(),
      integrationName: integration.name,
    },
    secret,
    organizationId: session.user.organizationId,
    integrationId: integration.id,
  })

  if (!jobId) {
    return { success: false, message: 'Failed to queue test webhook (Redis not available)' }
  }

  return { success: true, message: 'Test webhook queued successfully' }
}

/**
 * Retry a failed webhook delivery
 */
export async function retryWebhookDelivery(deliveryId: string): Promise<{ success: boolean; message: string }> {
  const session = await requireApiSession()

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

  const config = delivery.integration.config as Record<string, unknown>
  const secret = config.secret as string | undefined

  // Queue a retry
  const jobId = await queueWebhook({
    url: delivery.url,
    event: delivery.event,
    payload: delivery.payload as Record<string, unknown>,
    secret,
    organizationId: session.user.organizationId,
    integrationId: delivery.integrationId,
  })

  if (!jobId) {
    return { success: false, message: 'Failed to queue retry (Redis not available)' }
  }

  return { success: true, message: 'Retry queued successfully' }
}
