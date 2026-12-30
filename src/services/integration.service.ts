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

export async function getWebhookDeliveries(
  integrationId: string,
  limit = 50,
  offset = 0
): Promise<{ deliveries: WebhookDeliveryItem[]; total: number; hasMore: boolean }> {
  const session = await requireApiSession()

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

function parseHost(url: string): { host: string; port: number | null; isIPv6: boolean } | null {
  try {
    const u = new URL(url)
    let host = u.hostname
    let isIPv6 = false
    if (host.startsWith('[')) {
      const end = host.indexOf(']')
      if (end === -1) return null
      host = host.slice(1, end)
      isIPv6 = true
    }
    let port: number | null = null
    if (u.port) port = Number(u.port)
    return { host, port, isIPv6 }
  } catch {
    return null
  }
}

function isRestrictedIP(host: string, isIPv6: boolean): boolean {
  if (isIPv6) {
    const v6 = host.toLowerCase()
    if (v6 === '::1' || v6 === '::ffff:127.0.0.1') return true
    if (v6.startsWith('fc00:') || v6.startsWith('fd00:')) return true
    if (v6.startsWith('fe80:')) return true
    if (v6 === '::' || v6.startsWith('::ffff:')) return true
    return false
  }
  const parts = host.split('.').map(Number)
  if (parts.some((p) => Number.isNaN(p))) return false
  const [a, b] = parts
  if (a === 0) return true
  if (a === 10) return true
  if (a === 127) return true
  if (a === 169 && b === 254) return true
  if (a === 172 && b >= 16 && b <= 31) return true
  if (a === 192 && b === 168) return true
  if (a === 100 && b >= 64 && b <= 127) return true
  return false
}

export function validateWebhookUrl(url: string): { ok: true } | { ok: false; error: string } {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return { ok: false, error: 'Invalid webhook URL.' }
  }

  if (u.protocol !== 'https:') {
    return { ok: false, error: 'Webhook URL must use HTTPS.' }
  }

  const parsed = parseHost(url)
  if (!parsed) {
    return { ok: false, error: 'Invalid webhook URL host.' }
  }

  if (isRestrictedIP(parsed.host, parsed.isIPv6)) {
    return { ok: false, error: 'Webhook URL cannot point to a restricted IP address.' }
  }

  return { ok: true }
}

async function resolveHost(host: string): Promise<boolean> {
  try {
    const { lookup } = await import('dns')
    const result = await new Promise<{ address: string } | null>((resolve, reject) => {
      lookup(host, (err, address) => {
        if (err) reject(err)
        else resolve({ address })
      })
    })
    return !!result
  } catch {
    return false
  }
}

export async function deliverWebhook(
  url: string,
  event: string,
  payload: unknown,
  secret?: string
): Promise<{ success: boolean; status: number | null; error: string | null }> {
  const validation = validateWebhookUrl(url)
  if (!validation.ok) {
    return { success: false, status: null, error: validation.error }
  }

  try {
    const body = JSON.stringify(payload)
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Webhook-Event': event,
    }
    if (secret) {
      const encoder = new TextEncoder()
      const data = encoder.encode(body)
      const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
      const sig = await crypto.subtle.sign('HMAC', key, data)
      const hash = Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, '0')).join('')
      headers['X-Webhook-Signature'] = `sha256=${hash}`
    }

    const res = await fetch(url, {
      method: 'POST',
      headers,
      body,
      signal: AbortSignal.timeout(10000),
    })

    return { success: res.ok, status: res.status, error: null }
  } catch (err) {
    return { success: false, status: null, error: err instanceof Error ? err.message : 'Webhook delivery failed.' }
  }
}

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

  const validation = validateWebhookUrl(url)
  if (!validation.ok) {
    return { success: false, message: validation.error }
  }

  const host = parseHost(url)
  if (host && !host.isIPv6) {
    const resolved = await resolveHost(host.host)
    if (!resolved) {
      return { success: false, message: `Could not resolve host: ${host.host}` }
    }
  }

  const result = await deliverWebhook(url, 'test', {
    message: 'This is a test webhook from Kawman ExAct',
    timestamp: new Date().toISOString(),
    integrationName: integration.name,
  }, secret)

  if (!result.success) {
    return { success: false, message: result.error ?? 'Test webhook delivery failed.' }
  }

  return { success: true, message: 'Test webhook delivered successfully.' }
}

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

  const validation = validateWebhookUrl(delivery.url)
  if (!validation.ok) {
    return { success: false, message: validation.error }
  }

  const result = await deliverWebhook(delivery.url, delivery.event, delivery.payload as unknown, secret)

  if (!result.success) {
    return { success: false, message: result.error ?? 'Webhook retry failed.' }
  }

  await prisma.webhookDelivery.update({
    where: { id: deliveryId },
    data: { success: true, responseStatus: result.status, deliveredAt: new Date(), error: null },
  })

  return { success: true, message: 'Webhook retry delivered successfully.' }
}
