import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({
  prisma: {
    company: {
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
  },
}))

import { buildCompanyIdentity } from '@/lib/customer-identity'
import { prisma } from '@/lib/db'
import { findOrCreateCompanyByName } from '@/services/company.service'

const mockFindFirst = vi.mocked(prisma.company.findFirst)
const mockCreate = vi.mocked(prisma.company.create)
const mockUpdate = vi.mocked(prisma.company.update)

const baseInput = {
  name: 'Acme Nutraceuticals Pvt. Ltd.',
  organizationId: 'org-A',
  ownerId: 'user-1',
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('findOrCreateCompanyByName — matching', () => {
  it('matches an existing company by normalizedName', async () => {
    const identity = buildCompanyIdentity({ name: 'Acme Private Limited' })
    mockFindFirst.mockResolvedValue({ id: 'c-1', name: 'ACME PRIVATE LIMITED', normalizedName: identity.normalizedName })

    const result = await findOrCreateCompanyByName({ ...baseInput, name: 'Acme Private Limited' })

    expect(result).toEqual({ id: 'c-1', name: 'ACME PRIVATE LIMITED' })
    expect(mockFindFirst).toHaveBeenCalledWith({
      where: { organizationId: 'org-A', normalizedName: identity.normalizedName },
      select: expect.any(Object),
    })
    expect(mockCreate).not.toHaveBeenCalled()
  })

  it('falls back to case-insensitive name for legacy rows without normalizedName', async () => {
    mockFindFirst
      .mockResolvedValueOnce(null) // normalizedName lookup misses (legacy row)
      .mockResolvedValueOnce({ id: 'c-2', name: 'Acme Ltd', normalizedName: null })

    const result = await findOrCreateCompanyByName({ ...baseInput, name: 'acme ltd' })

    expect(result).toEqual({ id: 'c-2', name: 'Acme Ltd' })
    expect(mockCreate).not.toHaveBeenCalled()
  })

  it('returns null for blank/whitespace name', async () => {
    const result = await findOrCreateCompanyByName({ ...baseInput, name: '   ' })
    expect(result).toBeNull()
    expect(mockFindFirst).not.toHaveBeenCalled()
    expect(mockCreate).not.toHaveBeenCalled()
  })
})

describe('findOrCreateCompanyByName — create sets normalizedName', () => {
  it('creates a new company with normalizedName when none exists', async () => {
    const identity = buildCompanyIdentity({ name: baseInput.name })
    mockFindFirst.mockResolvedValue(null)
    mockCreate.mockResolvedValue({ id: 'c-new', name: baseInput.name })

    const result = await findOrCreateCompanyByName(baseInput)

    expect(result).toEqual({ id: 'c-new', name: baseInput.name })
    expect(mockCreate).toHaveBeenCalledWith({
      data: {
        name: baseInput.name,
        normalizedName: identity.normalizedName,
        organizationId: 'org-A',
        ownerId: 'user-1',
        website: undefined,
        address: undefined,
        city: undefined,
        state: undefined,
        country: undefined,
        pinCode: undefined,
        phone: undefined,
        phone2: undefined,
        email: undefined,
        email2: undefined,
      },
      select: { id: true, name: true },
    })
  })
})

describe('findOrCreateCompanyByName — backfill on existing', () => {
  it('backfills normalizedName on a legacy row missing it', async () => {
    const identity = buildCompanyIdentity({ name: 'acme ltd' })
    mockFindFirst.mockResolvedValue({
      id: 'c-legacy',
      name: 'Acme Ltd',
      normalizedName: null,
      website: null,
      address: null,
      city: null,
      state: null,
      country: null,
      pinCode: null,
      phone: null,
      phone2: null,
      email: null,
      email2: null,
    })
    mockUpdate.mockResolvedValue({ id: 'c-legacy' })

    await findOrCreateCompanyByName({ ...baseInput, name: 'acme ltd', canUpdateCompany: true, address: '123 Main St' })

    expect(mockUpdate).toHaveBeenCalledWith({
      where: { id: 'c-legacy' },
      data: {
        normalizedName: identity.normalizedName,
        address: '123 Main St',
      },
    })
  })
})

describe('findOrCreateCompanyByName — unique-constraint race', () => {
  it('returns the existing company when create throws P2002', async () => {
    mockFindFirst.mockResolvedValueOnce(null)
    mockFindFirst.mockResolvedValueOnce(null)
    mockFindFirst.mockResolvedValueOnce({ id: 'c-race', name: 'Acme Ltd' })
    mockCreate.mockRejectedValueOnce({ code: 'P2002' } as never)

    const result = await findOrCreateCompanyByName({ ...baseInput, name: 'Acme Ltd' })

    expect(result).toEqual({ id: 'c-race', name: 'Acme Ltd' })
    expect(mockCreate).toHaveBeenCalledTimes(1)
    expect(mockFindFirst).toHaveBeenCalledWith({
      where: { organizationId: 'org-A', normalizedName: 'ACME LIMITED' },
      select: { id: true, name: true },
    })
  })
})
