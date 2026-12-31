import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({
  prisma: {
    company: {
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    activity: { create: vi.fn() },
  },
}))

vi.mock('@/lib/session', () => ({
  requireApiSession: vi.fn(),
}))

vi.mock('@/lib/csrf', () => ({
  validateCsrf: vi.fn(),
}))

vi.mock('@/lib/audit-log', () => ({
  logAudit: vi.fn(),
}))

vi.mock('@/lib/record-scope', () => ({
  canManageAssignments: vi.fn(() => true),
}))

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}))

import { prisma } from '@/lib/db'
import { requireApiSession } from '@/lib/session'
import { validateCsrf } from '@/lib/csrf'
import { createCompanyAction, type CompanyFormState } from '@/app/companies/actions'

const mockCompanyFindFirst = vi.mocked(prisma.company.findFirst)
const mockCompanyCreate = vi.mocked(prisma.company.create)
const mockRequireApiSession = vi.mocked(requireApiSession)
const mockValidateCsrf = vi.mocked(validateCsrf)

function formData(obj: Record<string, string>): FormData {
  const fd = new FormData()
  for (const [k, v] of Object.entries(obj)) fd.set(k, v)
  return fd
}

const mockSession = {
  user: {
    id: 'user-1',
    email: 'creator@test.com',
    name: 'Test Creator',
    organizationId: 'org-A',
    permissions: ['companies.create', 'companies.update'],
    roles: ['SUPER_ADMIN'],
  },
}

beforeEach(() => {
  vi.clearAllMocks()
  mockRequireApiSession.mockResolvedValue(mockSession)
  mockValidateCsrf.mockResolvedValue(undefined)
  mockCompanyFindFirst.mockResolvedValue(null)
  mockCompanyCreate.mockResolvedValue({ id: 'c-new', name: 'Acme Nutraceuticals' } as never)
})

describe('createCompanyAction — GSTIN state match', () => {
  const base = {
    name: 'Acme Nutraceuticals',
    address: '123 Main St',
    city: 'Mumbai',
    country: 'India',
    gstin: '27AAACR5055K1Z7', // state code 27 = Maharashtra
  }

  it('blocks when state does not match GSTIN state code', async () => {
    const res = await createCompanyAction({}, formData({ ...base, state: 'Karnataka' }))

    expect(res.success).toBeUndefined()
    expect(res.fieldErrors?.state).toContain('does not match GSTIN state')
    expect(mockCompanyCreate).not.toHaveBeenCalled()
  })

  it('accepts when state matches GSTIN state code', async () => {
    const res = await createCompanyAction({}, formData({ ...base, state: 'Maharashtra' }))

    expect(res.success).toBe(true)
    expect(mockCompanyCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          name: 'Acme Nutraceuticals',
          normalizedName: 'ACME NUTRACEUTICALS',
          gstin: '27AAACR5055K1Z7',
          gstinNormalized: '27AAACR5055K1Z7',
          state: 'Maharashtra',
          organizationId: 'org-A',
          ownerId: 'user-1',
        }),
      }),
    )
  })

  it('accepts when GSTIN is provided without state (no state to compare)', async () => {
    const res = await createCompanyAction({}, formData({ ...base, state: '' }))

    expect(res.success).toBe(true)
    expect(mockCompanyCreate).toHaveBeenCalled()
  })

  it('accepts when no GSTIN is provided', async () => {
    const { gstin, ...noGstin } = base
    const res = await createCompanyAction({}, formData({ ...noGstin, state: 'Karnataka' }))

    expect(res.success).toBe(true)
    expect(mockCompanyCreate).toHaveBeenCalled()
  })

  describe('state-name normalization', () => {
    // Valid GSTINs: 21=Odisha, 34=Puducherry, 07=Delhi, 01=Jammu & Kashmir, 27=Maharashtra
    const odisha = '21AAAAA0000L1ZR'
    const pondicherry = '34AAAAA0000L1ZK'
    const delhi = '07AAAAA0000L1ZH'
    const jammu = '01AAAAA0000L1ZT'
    const maharashtra = '27AAAAA0000L1ZF'

    it('accepts Orissa for an Odisha GSTIN', async () => {
      const res = await createCompanyAction({}, formData({ ...base, gstin: odisha, state: 'Orissa' }))
      expect(res.success).toBe(true)
      expect(mockCompanyCreate).toHaveBeenCalled()
    })

    it('accepts Pondicherry for a Puducherry GSTIN', async () => {
      const res = await createCompanyAction({}, formData({ ...base, gstin: pondicherry, state: 'Pondicherry' }))
      expect(res.success).toBe(true)
      expect(mockCompanyCreate).toHaveBeenCalled()
    })

    it('accepts New Delhi for a Delhi GSTIN', async () => {
      const res = await createCompanyAction({}, formData({ ...base, gstin: delhi, state: 'New Delhi' }))
      expect(res.success).toBe(true)
      expect(mockCompanyCreate).toHaveBeenCalled()
    })

    it('ignores case and surrounding spaces in the state', async () => {
      const res = await createCompanyAction({}, formData({ ...base, gstin: maharashtra, state: '  maharASHTra ' }))
      expect(res.success).toBe(true)
      expect(mockCompanyCreate).toHaveBeenCalled()
    })

    it('treats "&" as "and" in the state', async () => {
      const res = await createCompanyAction({}, formData({ ...base, gstin: jammu, state: 'Jammu & Kashmir' }))
      expect(res.success).toBe(true)
      expect(mockCompanyCreate).toHaveBeenCalled()
    })

    it('still rejects a mismatched state using the new GSTIN', async () => {
      const res = await createCompanyAction({}, formData({ ...base, gstin: odisha, state: 'Maharashtra' }))
      expect(res.success).toBeUndefined()
      expect(res.fieldErrors?.state).toContain('does not match GSTIN state')
      expect(mockCompanyCreate).not.toHaveBeenCalled()
    })
  })
})
