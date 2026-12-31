import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/mobile-api', () => ({
  mobileGuard: vi.fn(),
  badRequest: vi.fn((error: string, fieldErrors?: Record<string, string>) =>
    Object.assign(new Response(JSON.stringify({ error, fieldErrors }), { status: 400 }), { error, fieldErrors }),
  ),
}))

vi.mock('@/lib/db', () => ({
  prisma: {
    company: { findFirst: vi.fn() },
    contact: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
    auditLog: { create: vi.fn() },
    $transaction: vi.fn(async (fn: any) => fn(prisma)),
    activity: { create: vi.fn() },
  },
}))

vi.mock('@/lib/audit-log', () => ({
  logAudit: vi.fn(),
}))

vi.mock('@/services/company.service', () => ({
  findOrCreateCompanyByName: vi.fn(),
}))

vi.mock('@/lib/contact-dedupe', () => ({
  buildContactEmailKey: vi.fn((email: string | null) => (email ? email.trim().toLowerCase() : null)),
}))

vi.mock('@/lib/customer-identity', () => ({
  buildContactIdentity: vi.fn(({ name }: { name?: string | null }) => ({
    normalizedName: name ? String(name).trim().toUpperCase() : null,
  })),
  duplicateContactNameMessage: vi.fn((name: string, companyName: string) => `dup ${name} at ${companyName}`),
}))

import { prisma } from '@/lib/db'
import { mobileGuard } from '@/lib/mobile-api'
import { findOrCreateCompanyByName } from '@/services/company.service'
import { POST } from '@/app/api/mobile/contacts/route'

const mockMobileGuard = vi.mocked(mobileGuard)
const mockCompanyFindFirst = vi.mocked(prisma.company.findFirst)
const mockContactFindFirst = vi.mocked(prisma.contact.findFirst)
const mockContactCreate = vi.mocked(prisma.contact.create)
const mockContactUpdate = vi.mocked(prisma.contact.update)
const mockTx = vi.mocked(prisma.$transaction)
const mockFindOrCreateCompanyByName = vi.mocked(findOrCreateCompanyByName)

const mockSession = { user: { id: 'user-1', organizationId: 'org-A', name: 'Rep', email: 'rep@test.com' } }

function jsonBody(obj: Record<string, unknown>): Request {
  return new Request('https://example.com/api/mobile/contacts', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(obj),
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  mockMobileGuard.mockResolvedValue({ session: mockSession } as never)
  mockCompanyFindFirst.mockResolvedValue(null)
  mockContactFindFirst.mockResolvedValue(null)
  mockTx.mockImplementation(async (fn: any) => fn(prisma))
  mockFindOrCreateCompanyByName.mockResolvedValue(null)
})

describe('POST /api/mobile/contacts — company resolution', () => {
  it('resolves company by name via findOrCreateCompanyByName and links the contact', async () => {
    mockFindOrCreateCompanyByName.mockResolvedValue({ id: 'c-1', name: 'Acme Corp' } as never)
    mockContactCreate.mockResolvedValue({ id: 'ct-1' } as never)
    mockTx.mockImplementation(async (fn: any) => fn({ contact: { create: mockContactCreate, findFirst: vi.fn().mockResolvedValue(null), update: mockContactUpdate } }))

    await POST(jsonBody({ name: 'Anjali Mehta', company: 'Acme Corp' }))

    expect(mockFindOrCreateCompanyByName).toHaveBeenCalledWith({
      name: 'Acme Corp',
      organizationId: 'org-A',
      ownerId: 'user-1',
    })
    expect(mockContactCreate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ companyId: 'c-1' }) }),
    )
  })

  it('sets companyId to null when findOrCreateCompanyByName returns no company', async () => {
    mockFindOrCreateCompanyByName.mockResolvedValue(null)
    mockContactCreate.mockResolvedValue({ id: 'ct-1' } as never)
    mockTx.mockImplementation(async (fn: any) => fn({ contact: { create: mockContactCreate, findFirst: vi.fn().mockResolvedValue(null), update: mockContactUpdate } }))

    await POST(jsonBody({ name: 'Anjali Mehta', company: '' }))

    expect(mockContactCreate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ companyId: null }) }),
    )
  })
})
