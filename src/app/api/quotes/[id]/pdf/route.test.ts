import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/db', () => ({
  prisma: {
    quotation: { findUnique: vi.fn() },
  },
}))

vi.mock('@/lib/session', () => ({
  requireApiSession: vi.fn(),
}))

vi.mock('@/lib/permissions-data', () => ({
  PERMISSIONS: { 'quotes.view': { name: 'quotes.view', description: 'View quotations', category: 'Quotes' } },
}))

vi.mock('@/lib/quote-pdf', () => ({
  generateQuotePDF: vi.fn(async () => new Uint8Array([37, 80, 68, 70])),
}))

import { prisma } from '@/lib/db'
import { requireApiSession } from '@/lib/session'
import { PERMISSIONS } from '@/lib/permissions-data'

const mockPrisma = vi.mocked(prisma)
const mockRequireApiSession = vi.mocked(requireApiSession)

const quotation = {
  id: 'quote-1',
  quotationNumber: 'QT-000123',
  organizationId: 'org-1',
  createdById: 'user-1',
  dealId: 'deal-1',
  status: 'APPROVED',
  items: [],
  subtotal: 1000,
  gstAmount: 180,
  totalAmount: 1180,
  isInterState: false,
  cgstAmount: 90,
  sgstAmount: 90,
  sellerSnapshot: null,
  termsSnapshot: null,
  contactEmail: 'client@acme.com',
  organization: { name: 'Kawman ExAct', logo: null, address: null, phone: null, email: null, gstin: null },
}

const session = {
  user: {
    id: 'user-1',
    email: 'rep@kawmanexact.com',
    name: 'Rep',
    organizationId: 'org-1',
    permissions: ['quotes.view'],
    roles: ['SALES'],
  },
}

function makeRequest() {
  return new NextRequest('http://localhost:3000/api/quotes/quote-1/pdf', {
    method: 'GET',
  })
}

async function get() {
  const { GET } = await import('@/app/api/quotes/[id]/pdf/route')
  return GET(makeRequest(), { params: Promise.resolve({ id: 'quote-1' }) })
}

beforeEach(() => {
  vi.clearAllMocks()
  mockRequireApiSession.mockResolvedValue(session)
  mockPrisma.quotation.findUnique.mockImplementation(({ where }: any) => {
    if (where.id === 'quote-1' && where.organizationId === quotation.organizationId) {
      return Promise.resolve(quotation)
    }
    return Promise.resolve(null)
  })
})

describe('GET /api/quotes/[id]/pdf', () => {
  it('returns a PDF starting with %PDF', async () => {
    const response = await get()
    expect(response.status).toBe(200)
    expect(response.headers.get('Content-Type')).toBe('application/pdf')
    const buffer = Buffer.from(await response.arrayBuffer())
    expect(buffer.toString('ascii', 0, 5)).toBe('%PDF')
  })

  it('denies without session', async () => {
    mockRequireApiSession.mockRejectedValue(new Error('Unauthorized'))
    const response = await get()
    expect(response.status).toBe(500)
  })

  it('denies without quotes.view permission', async () => {
    mockRequireApiSession.mockResolvedValue({
      ...session,
      user: { ...session.user, permissions: [] },
    })
    const response = await get()
    expect(response.status).toBe(403)
  })

  it('returns 404 for quotation not found', async () => {
    mockPrisma.quotation.findUnique.mockResolvedValue(null)
    const response = await get()
    expect(response.status).toBe(404)
  })

  it('returns 404 for other-organization record', async () => {
    mockRequireApiSession.mockResolvedValue({
      ...session,
      user: { ...session.user, organizationId: 'other-org' },
    })
    const response = await get()
    expect(response.status).toBe(404)
  })
})
