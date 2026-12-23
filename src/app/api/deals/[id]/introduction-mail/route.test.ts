import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/db', () => ({
  prisma: {
    deal: { findFirst: vi.fn(), update: vi.fn() },
    organization: { findUnique: vi.fn() },
    dealEmail: { create: vi.fn() },
    dealStageHistory: { create: vi.fn() },
    activity: { create: vi.fn() },
    dealDocument: { findMany: vi.fn() },
  },
}))

vi.mock('@/lib/session', () => ({
  requireApiSession: vi.fn(),
}))

vi.mock('@/lib/permissions-data', () => ({
  PERMISSIONS: { 'deals.update': { name: 'deals.update', description: 'Update deals', category: 'Deals' } },
}))

vi.mock('@/lib/email', () => ({
  sendEmail: vi.fn().mockResolvedValue({ delivered: true }),
}))

vi.mock('@/lib/audit-log', () => ({
  logAudit: vi.fn().mockResolvedValue(undefined),
}))

import { prisma } from '@/lib/db'
import { requireApiSession } from '@/lib/session'
import { PERMISSIONS } from '@/lib/permissions-data'
import { sendEmail } from '@/lib/email'
import { logAudit } from '@/lib/audit-log'

const mockPrisma = vi.mocked(prisma)
const mockRequireApiSession = vi.mocked(requireApiSession)

const deal = {
  id: 'deal-1',
  name: 'AlphaExact Introduction',
  company: { name: 'Acme Co' },
  contact: { name: 'Buyer', email: 'buyer@kawmanexact.com' },
  owner: { name: 'Rep', email: 'rep@kawmanexact.com' },
  items: [],
  stage: 'NEW',
}

const session = {
  user: {
    id: 'user-1',
    email: 'rep@kawmanexact.com',
    name: 'Rep',
    organizationId: 'org-1',
    permissions: ['deals.update'],
  },
}

const baseBody = {
  to: ['buyer@kawmanexact.com'],
  cc: ['mgr@kawmanexact.com'],
  comments: 'Please review',
  documentIds: ['doc-1'],
}

function makeRequest(body: unknown) {
  return new NextRequest('http://localhost:3000/api/deals/deal-1/introduction-mail', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

async function post(body: unknown) {
  const { POST } = await import('@/app/api/deals/[id]/introduction-mail/route')
  return POST(makeRequest(body), { params: Promise.resolve({ id: 'deal-1' }) })
}

beforeEach(() => {
  vi.clearAllMocks()
  mockRequireApiSession.mockResolvedValue(session)
  mockPrisma.deal.findFirst.mockResolvedValue(deal)
  mockPrisma.organization.findUnique.mockResolvedValue({ name: 'Acme Org' })
  mockPrisma.dealDocument.findMany.mockResolvedValue([
    {
      id: 'doc-1',
      name: 'spec.pdf',
      mimeType: 'application/pdf',
      fileUrl: 'https://res.cloudinary.com/catcfan5/image/upload/v1/doc-1.pdf',
      sizeBytes: 1024,
    },
  ])
  mockPrisma.deal.update.mockResolvedValue({})
  mockPrisma.dealEmail.create.mockResolvedValue({})
  mockPrisma.dealStageHistory.create.mockResolvedValue({})
  mockPrisma.activity.create.mockResolvedValue({})
  vi.mocked(sendEmail).mockResolvedValue({ delivered: true })

  // Mock fetch for document download
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    ok: true,
    arrayBuffer: () => Promise.resolve(new ArrayBuffer(1024)),
  }))
})

describe('POST /api/deals/[id]/introduction-mail', () => {
  it('rejects attachments supplied as a local file path', async () => {
    const response = await post({ ...baseBody, attachments: [{ filename: 'x', path: '/etc/passwd' }] })
    expect(response.status).toBe(400)
    expect(sendEmail).not.toHaveBeenCalled()
  })

  it('rejects attachments supplied as an internal URL', async () => {
    const response = await post({
      ...baseBody,
      attachments: [{ filename: 'x', url: 'http://localhost/internal/metadata' }],
    })
    expect(response.status).toBe(400)
    expect(sendEmail).not.toHaveBeenCalled()
  })

  it('rejects a document the caller cannot access', async () => {
    mockPrisma.dealDocument.findMany.mockResolvedValue([])
    const response = await post(baseBody)
    expect(response.status).toBe(400)
    expect(sendEmail).not.toHaveBeenCalled()
  })

  it('requires valid recipient addresses', async () => {
    const response = await post({ ...baseBody, to: ['not-an-email'] })
    expect(response.status).toBe(400)
  })

  it('requires at least one recipient', async () => {
    const response = await post({ ...baseBody, to: [] })
    expect(response.status).toBe(400)
  })

  it('sends with stored secureUrl, EMAIL_FROM sender and user replyTo', async () => {
    const response = await post(baseBody)
    expect(response.status).toBe(200)

    const call = vi.mocked(sendEmail).mock.calls[0][0]
    expect(call.attachments).toEqual([
      { filename: 'spec.pdf', content: expect.any(Buffer), contentType: 'application/pdf' },
    ])
    expect(call.replyTo).toBe('rep@kawmanexact.com')
    expect(call.to).toBe('buyer@kawmanexact.com')
    expect(call.cc).toBe('mgr@kawmanexact.com')

    expect(mockPrisma.dealEmail.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ attachmentIds: ['doc-1'] }),
      })
    )
    expect(logAudit).toHaveBeenCalled()
  })

  it('moves a NEW deal to INTRODUCTION', async () => {
    await post(baseBody)
    expect(mockPrisma.deal.update).toHaveBeenCalledWith({
      where: { id: 'deal-1' },
      data: expect.objectContaining({ stage: 'INTRODUCTION' }),
    })
  })

  it('does not move deal if already past NEW stage', async () => {
    mockPrisma.deal.findFirst.mockResolvedValue({ ...deal, stage: 'INTRODUCTION' })
    await post(baseBody)
    expect(mockPrisma.deal.update).not.toHaveBeenCalled()
  })
})