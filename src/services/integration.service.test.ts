import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireApiSession: vi.fn(),
  integrationFindMany: vi.fn(),
  integrationFindFirst: vi.fn(),
  webhookDeliveryFindFirst: vi.fn(),
  webhookDeliveryFindMany: vi.fn(),
  webhookDeliveryCount: vi.fn(),
  webhookDeliveryCreate: vi.fn(),
  webhookDeliveryUpdate: vi.fn(),
  fetch: vi.fn(),
  dnsLookup: vi.fn(),
}))

vi.mock('@/lib/session', () => ({ requireApiSession: mocks.requireApiSession }))
vi.mock('dns/promises', () => ({
  __esModule: true,
  default: { lookup: mocks.dnsLookup },
}))
vi.mock('@/lib/db', () => ({
  prisma: {
    integration: {
      findMany: mocks.integrationFindMany,
      findFirst: mocks.integrationFindFirst,
    },
    webhookDelivery: {
      findFirst: mocks.webhookDeliveryFindFirst,
      findMany: mocks.webhookDeliveryFindMany,
      count: mocks.webhookDeliveryCount,
      create: mocks.webhookDeliveryCreate,
      update: mocks.webhookDeliveryUpdate,
    },
  },
}))

import {
  getIntegrations,
  getWebhookDeliveries,
  retryWebhookDelivery,
  testWebhookIntegration,
} from './integration.service'

function sessionWith(permissions: string[]) {
  return {
    user: {
      id: 'user-1',
      organizationId: 'org-1',
      permissions,
    },
  }
}

const allowed = sessionWith(['organizations.update'])
const denied = sessionWith(['dashboard.view'])

beforeEach(() => {
  vi.clearAllMocks()
  globalThis.fetch = mocks.fetch
  mocks.requireApiSession.mockResolvedValue(allowed)
  mocks.integrationFindMany.mockResolvedValue([])
  mocks.integrationFindFirst.mockResolvedValue(null)
  mocks.webhookDeliveryFindFirst.mockResolvedValue(null)
  mocks.webhookDeliveryFindMany.mockResolvedValue([])
  mocks.webhookDeliveryCount.mockResolvedValue(0)
  mocks.webhookDeliveryCreate.mockResolvedValue({})
  mocks.webhookDeliveryUpdate.mockResolvedValue({})
  mocks.fetch.mockResolvedValue({
    ok: true,
    status: 200,
    text: vi.fn().mockResolvedValue('ok'),
  })
  mocks.dnsLookup.mockResolvedValue([{ address: '93.184.216.34', family: 4 }])
})

afterEach(() => {
  globalThis.fetch = undefined
})

describe('integration access', () => {
  it('denies listing integrations without organizations.update', async () => {
    mocks.requireApiSession.mockResolvedValue(denied)

    await expect(getIntegrations()).rejects.toThrow('You do not have permission to do this.')
    expect(mocks.integrationFindMany).not.toHaveBeenCalled()
  })

  it('lists integrations for an organization member with organizations.update', async () => {
    mocks.integrationFindMany.mockResolvedValue([
      {
        id: 'int-1',
        name: 'Ops webhook',
        type: 'webhook',
        isActive: true,
        config: { url: 'https://example.com/hook' },
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
      },
    ])

    await expect(getIntegrations()).resolves.toEqual([
      {
        id: 'int-1',
        name: 'Ops webhook',
        type: 'webhook',
        isActive: true,
        configSummary: 'https://example.com/hook',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    ])
  })

  it('denies testing a webhook without organizations.update', async () => {
    mocks.requireApiSession.mockResolvedValue(denied)

    await expect(testWebhookIntegration('int-1')).rejects.toThrow('You do not have permission to do this.')
    expect(mocks.integrationFindFirst).not.toHaveBeenCalled()
    expect(mocks.fetch).not.toHaveBeenCalled()
  })

  it('sends a real test webhook and records the delivery for an allowed member', async () => {
    mocks.integrationFindFirst.mockResolvedValue({
      id: 'int-1',
      name: 'Ops webhook',
      config: { url: 'https://example.com/hook' },
    })
    mocks.fetch.mockResolvedValue({
      ok: true,
      status: 200,
      text: vi.fn().mockResolvedValue('delivered'),
    })

      await expect(testWebhookIntegration('int-1')).resolves.toEqual({
        success: true,
        message: 'Test webhook delivered successfully.',
      })
    expect(mocks.fetch).toHaveBeenCalledWith(
      'https://example.com/hook',
      expect.objectContaining({ method: 'POST' })
    )
  })

  it('records a failed test webhook with the response status', async () => {
    mocks.integrationFindFirst.mockResolvedValue({
      id: 'int-1',
      name: 'Ops webhook',
      config: { url: 'https://example.com/hook' },
    })
    mocks.fetch.mockResolvedValue({
      ok: false,
      status: 500,
      text: vi.fn().mockResolvedValue('boom'),
    })

    await expect(testWebhookIntegration('int-1')).resolves.toEqual({
      success: false,
      message: expect.stringContaining('500'),
    })
  })

  it('denies retrying a delivery without organizations.update', async () => {
    mocks.requireApiSession.mockResolvedValue(denied)

    await expect(retryWebhookDelivery('delivery-1')).rejects.toThrow('You do not have permission to do this.')
    expect(mocks.webhookDeliveryFindFirst).not.toHaveBeenCalled()
    expect(mocks.fetch).not.toHaveBeenCalled()
  })

  it('sends a real retry and updates the delivery for an allowed member', async () => {
    mocks.webhookDeliveryFindFirst.mockResolvedValue({
      id: 'delivery-1',
      integrationId: 'int-1',
      success: false,
      attempt: 2,
      url: 'https://example.com/hook',
      event: 'deal.updated',
      payload: { dealId: 'deal-1' },
      integration: { id: 'int-1', config: { secret: 's3cret' } },
    })
    mocks.fetch.mockResolvedValue({
      ok: true,
      status: 204,
      text: vi.fn().mockResolvedValue(''),
    })

    await expect(retryWebhookDelivery('delivery-1')).resolves.toEqual({
      success: true,
      message: 'Retry sent successfully',
    })
    expect(mocks.fetch).toHaveBeenCalledWith(
      'https://example.com/hook',
      expect.objectContaining({ method: 'POST' })
    )
    expect(mocks.webhookDeliveryUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'delivery-1' },
        data: expect.objectContaining({
          success: true,
          responseStatus: 204,
          attempt: 3,
        }),
      })
    )
  })

  it('denies reading webhook deliveries without organizations.update', async () => {
    mocks.requireApiSession.mockResolvedValue(denied)

    await expect(getWebhookDeliveries('int-1')).rejects.toThrow('You do not have permission to do this.')
    expect(mocks.integrationFindFirst).not.toHaveBeenCalled()
  })

  describe('webhook security', () => {
    const setupIntegration = () => {
      mocks.integrationFindFirst.mockResolvedValue({
        id: 'int-1',
        name: 'Ops webhook',
        config: { url: 'https://example.com/hook' },
      })
    }

    it('rejects non-HTTPS URLs', async () => {
      mocks.integrationFindFirst.mockResolvedValue({
        id: 'int-1',
        name: 'Ops webhook',
        config: { url: 'http://example.com/hook' },
      })

      await expect(testWebhookIntegration('int-1')).rejects.toThrow('must use HTTPS')
      expect(mocks.fetch).not.toHaveBeenCalled()
    })

    it('does not follow redirects', async () => {
      setupIntegration()
      mocks.fetch.mockResolvedValue({
        ok: true,
        status: 200,
        text: vi.fn().mockResolvedValue('ok'),
      })

      await expect(testWebhookIntegration('int-1')).resolves.toEqual({
        success: true,
        message: 'Test webhook delivered successfully.',
      })
      expect(mocks.fetch).toHaveBeenCalledWith(
        'https://example.com/hook',
        expect.objectContaining({ redirect: 'manual' })
      )
    })

    it('refuses localhost addresses', async () => {
      mocks.dnsLookup.mockResolvedValue([{ address: '127.0.0.1', family: 4 }])
      setupIntegration()

      await expect(testWebhookIntegration('int-1')).rejects.toThrow('restricted address')
      expect(mocks.fetch).not.toHaveBeenCalled()
    })

    it('refuses IPv6 loopback', async () => {
      mocks.dnsLookup.mockResolvedValue([{ address: '::1', family: 6 }])
      setupIntegration()

      await expect(testWebhookIntegration('int-1')).rejects.toThrow('restricted address')
      expect(mocks.fetch).not.toHaveBeenCalled()
    })

    it('refuses private 10.x addresses', async () => {
      mocks.dnsLookup.mockResolvedValue([{ address: '10.0.0.1', family: 4 }])
      setupIntegration()

      await expect(testWebhookIntegration('int-1')).rejects.toThrow('restricted address')
      expect(mocks.fetch).not.toHaveBeenCalled()
    })

    it('refuses private 172.16.x addresses', async () => {
      mocks.dnsLookup.mockResolvedValue([{ address: '172.16.0.1', family: 4 }])
      setupIntegration()

      await expect(testWebhookIntegration('int-1')).rejects.toThrow('restricted address')
      expect(mocks.fetch).not.toHaveBeenCalled()
    })

    it('refuses private 192.168.x addresses', async () => {
      mocks.dnsLookup.mockResolvedValue([{ address: '192.168.1.1', family: 4 }])
      setupIntegration()

      await expect(testWebhookIntegration('int-1')).rejects.toThrow('restricted address')
      expect(mocks.fetch).not.toHaveBeenCalled()
    })

    it('refuses link-local 169.254.x addresses', async () => {
      mocks.dnsLookup.mockResolvedValue([{ address: '169.254.0.1', family: 4 }])
      setupIntegration()

      await expect(testWebhookIntegration('int-1')).rejects.toThrow('restricted address')
      expect(mocks.fetch).not.toHaveBeenCalled()
    })

    it('refuses 0.0.0.0/8 addresses', async () => {
      mocks.dnsLookup.mockResolvedValue([{ address: '0.1.2.3', family: 4 }])
      setupIntegration()

      await expect(testWebhookIntegration('int-1')).rejects.toThrow('restricted address')
      expect(mocks.fetch).not.toHaveBeenCalled()
    })

    it('refuses 100.64.0.0/10 (CGNAT) addresses', async () => {
      mocks.dnsLookup.mockResolvedValue([{ address: '100.100.0.1', family: 4 }])
      setupIntegration()

      await expect(testWebhookIntegration('int-1')).rejects.toThrow('restricted address')
      expect(mocks.fetch).not.toHaveBeenCalled()
    })

    it('refuses fe80::/10 link-local IPv6 addresses', async () => {
      mocks.dnsLookup.mockResolvedValue([{ address: 'fe80::1', family: 6 }])
      setupIntegration()

      await expect(testWebhookIntegration('int-1')).rejects.toThrow('restricted address')
      expect(mocks.fetch).not.toHaveBeenCalled()
    })

    it('allows public IP addresses', async () => {
      mocks.dnsLookup.mockResolvedValue([{ address: '93.184.216.34', family: 4 }])
      setupIntegration()
      mocks.fetch.mockResolvedValue({
        ok: true,
        status: 200,
        text: vi.fn().mockResolvedValue('ok'),
      })

      await expect(testWebhookIntegration('int-1')).resolves.toEqual({
        success: true,
        message: 'Test webhook delivered successfully.',
      })
      expect(mocks.fetch).toHaveBeenCalled()
    })
  })
})