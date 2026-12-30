import 'server-only'
import dns from 'dns/promises'
import { prisma } from '@/lib/db'
import { requireApiSession } from '@/lib/session'
import dns from 'dns/promises'

function isPrivateOrLocalhostIp(ip: string): boolean {
  // IPv4 loopback
  if (ip === '127.0.0.1' || ip.startsWith('127.')) return true
  // IPv6 loopback
  if (ip === '::1' || ip === '0:0:0:0:0:0:0:1') return true
  // IPv4 link-local 169.254.0.0/16
  if (ip.startsWith('169.254.')) return true
  // IPv4 private 10.0.0.0/8
  if (ip.startsWith('10.')) return true
  // IPv4 private 172.16.0.0/12
  if (ip.startsWith('172.')) {
    const parts = ip.split('.')
    if (parts.length === 4) {
      const second = Number(parts[1])
      if (!isNaN(second) && second >= 16 && second <= 31) return true
    }
  }
  // IPv4 private 192.168.0.0/16
  if (ip.startsWith('192.168.')) return true
  return false
}

async function resolveHostname(hostname: string): Promise<string[]> {
  try {
    const result = await dns.lookup(hostname, { all: true })
    return result.map((entry) => entry.address)
  } catch {
    return []
  }
}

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

async function validateWebhookUrl(url: string): Promise<{ valid: boolean; error?: string; urlObj?: URL }> {
  let urlObj: URL
  try {
    urlObj = new URL(url)
  } catch {
    return { valid: false, error: 'Invalid webhook URL' }
  }

  // HTTPS only
  if (urlObj.protocol !== 'https:') {
    return { valid: false, error: 'Webhook URL must use HTTPS' }
  }

  // Resolve IP and refuse localhost, private, and link-local addresses
  const ips = await resolveHostname(urlObj.hostname)
  for (const ip of ips) {
    if (isPrivateOrLocalhostIp(ip)) {
      return { valid: false, error: `Webhook URL resolves to a restricted address (${ip})` }
    }
  }

  return { valid: true, urlObj }
}

async function deliverWebhook(input: { url: string; event: string; payload: unknown }): Promise<WebhookDeliveryResult> {
  const validation = await validateWebhookUrl(input.url)
  if (!validation.valid) {
    return {
      success: false,
      responseStatus: null,
      responseBody: null,
      error: validation.error ?? null,
    }
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 5_000)
  try {
    const response = await fetch(validation.urlObj!.href, {
      method: 'POST',
      redirect: 'manual',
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
