import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ findFirst: vi.fn(), update: vi.fn(), role: vi.fn() }))

vi.mock('@/lib/session', () => ({
  requireApiSession: async () => ({ user: { id: 'admin', organizationId: 'org-1', roles: ['ADMIN'], permissions: ['users.update'] } }),
}))
vi.mock('@/lib/csrf', () => ({ validateCsrf: async () => {} }))
vi.mock('@/lib/audit-log', () => ({ logAudit: async () => {} }))
vi.mock('@/lib/email', () => ({ sendUserInviteEmail: async () => {} }))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('@/lib/db', () => ({
  prisma: {
    user: { findFirst: m.findFirst },
    userRole: { findMany: async () => [] },
    role: { findUnique: m.role },
    $transaction: (cb: (tx: unknown) => unknown) =>
      cb({ user: { update: m.update }, session: { deleteMany: vi.fn() }, userRole: { deleteMany: vi.fn(), create: vi.fn() } }),
  },
}))

import { updateUserAction } from './actions'

type Row = { id: string; name: string; employeeId?: string; managerId: string | null }
let users: Row[]

const save = (fields: Record<string, string>) => {
  const fd = new FormData()
  for (const [k, v] of Object.entries({ name: 'Asha', role: 'SAMPLE_TEAM', status: 'ACTIVE', ...fields })) fd.set(k, v)
  return updateUserAction('u1', {}, fd)
}

beforeEach(() => {
  vi.clearAllMocks()
  m.role.mockResolvedValue({ id: 'r1' })
  users = [
    { id: 'u1', name: 'Asha', managerId: null },
    { id: 'u2', name: 'Ravi', employeeId: 'KE-002', managerId: 'u1' },
    { id: 'u3', name: 'Devi', managerId: null },
  ]
  m.findFirst.mockImplementation(async ({ where }) => {
    if (where.employeeId) {
      return users.find((u) => u.employeeId?.toLowerCase() === where.employeeId.equals.toLowerCase() && u.id !== where.id?.not) ?? null
    }
    return users.find((u) => u.id === where.id) ?? null
  })
})

describe('employee code and reports-to', () => {
  it('saves both, for a role the screen could not assign before', async () => {
    await expect(save({ employeeId: 'KE-001', managerId: 'u3' })).resolves.toEqual({ success: true })
    expect(m.update.mock.calls[0][0].data).toMatchObject({ employeeId: 'KE-001', managerId: 'u3' })
  })

  it('rejects a code another user has, ignoring case', async () => {
    const res = await save({ employeeId: 'ke-002' })
    expect(res.fieldErrors?.employeeId).toContain('Ravi')
    expect(m.update).not.toHaveBeenCalled()
  })

  it('treats _ and % in a code as ordinary characters', async () => {
    await save({ employeeId: 'KE_%1' })
    expect(m.findFirst.mock.calls.find(([a]) => a.where.employeeId)![0].where.employeeId.equals).toBe('KE\\_\\%1')
  })

  it.each([['u1'], ['u2'], ['nobody']])('rejects manager %s (self, own report, outside the org)', async (managerId) => {
    const res = await save({ managerId })
    expect(res.fieldErrors?.managerId).toBeTruthy()
    expect(m.update).not.toHaveBeenCalled()
  })
})