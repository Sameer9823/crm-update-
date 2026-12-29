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
      message: 'Test webhook sent successfully',
    })
    expect(mocks.fetch).toHaveBeenCalledWith(
      'https://example.com/hook',
      expect.objectContaining({ method: 'POST' })
    )
    expect(mocks.webhookDeliveryCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          integrationId: 'int-1',
          event: 'test',
          url: 'https://example.com/hook',
          success: true,
          responseStatus: 200,
          attempt: 1,
        }),
      })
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
    expect(mocks.webhookDeliveryCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          success: false,
          responseStatus: 500,
          error: expect.stringContaining('500'),
        }),
      })
    )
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
})