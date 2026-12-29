import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireApiSession: vi.fn(),
  integrationFindMany: vi.fn(),
  integrationFindFirst: vi.fn(),
  webhookDeliveryFindFirst: vi.fn(),
  webhookDeliveryFindMany: vi.fn(),
  webhookDeliveryCount: vi.fn(),
  queueWebhook: vi.fn(),
}))

vi.mock('@/lib/session', () => ({ requireApiSession: mocks.requireApiSession }))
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
    },
  },
}))
vi.mock('@/services/queue.service', () => ({ queueWebhook: mocks.queueWebhook }))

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
  mocks.requireApiSession.mockResolvedValue(allowed)
  mocks.integrationFindMany.mockResolvedValue([])
  mocks.integrationFindFirst.mockResolvedValue(null)
  mocks.webhookDeliveryFindFirst.mockResolvedValue(null)
  mocks.webhookDeliveryFindMany.mockResolvedValue([])
  mocks.webhookDeliveryCount.mockResolvedValue(0)
  mocks.queueWebhook.mockResolvedValue('job-1')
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
    expect(mocks.queueWebhook).not.toHaveBeenCalled()
  })

  it('queues a test webhook for an organization member with organizations.update', async () => {
    mocks.integrationFindFirst.mockResolvedValue({
      id: 'int-1',
      name: 'Ops webhook',
      config: { url: 'https://example.com/hook', secret: 's3cret' },
    })

    await expect(testWebhookIntegration('int-1')).resolves.toEqual({
      success: true,
      message: 'Test webhook queued successfully',
    })
    expect(mocks.queueWebhook).toHaveBeenCalledWith(
      expect.objectContaining({ url: 'https://example.com/hook', event: 'test', integrationId: 'int-1' })
    )
  })

  it('denies retrying a delivery without organizations.update', async () => {
    mocks.requireApiSession.mockResolvedValue(denied)

    await expect(retryWebhookDelivery('delivery-1')).rejects.toThrow('You do not have permission to do this.')
    expect(mocks.webhookDeliveryFindFirst).not.toHaveBeenCalled()
    expect(mocks.queueWebhook).not.toHaveBeenCalled()
  })

  it('queues a retry for an organization member with organizations.update', async () => {
    mocks.webhookDeliveryFindFirst.mockResolvedValue({
      id: 'delivery-1',
      integrationId: 'int-1',
      success: false,
      url: 'https://example.com/hook',
      event: 'deal.updated',
      payload: { dealId: 'deal-1' },
      integration: { id: 'int-1', config: { secret: 's3cret' } },
    })

    await expect(retryWebhookDelivery('delivery-1')).resolves.toEqual({
      success: true,
      message: 'Retry queued successfully',
    })
    expect(mocks.queueWebhook).toHaveBeenCalledWith(
      expect.objectContaining({ url: 'https://example.com/hook', event: 'deal.updated', integrationId: 'int-1' })
    )
  })

  it('denies reading webhook deliveries without organizations.update', async () => {
    mocks.requireApiSession.mockResolvedValue(denied)

    await expect(getWebhookDeliveries('int-1')).rejects.toThrow('You do not have permission to do this.')
    expect(mocks.integrationFindFirst).not.toHaveBeenCalled()
  })
})