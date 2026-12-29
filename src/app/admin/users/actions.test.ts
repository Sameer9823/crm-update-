import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireApiSession: vi.fn(),
  validateCsrf: vi.fn(),
  revalidatePath: vi.fn(),
  logAudit: vi.fn(),
  sendUserInviteEmail: vi.fn(),
  hashPassword: vi.fn(),
  createLocalAccountIssuer: vi.fn(),
  userFindUnique: vi.fn(),
  userCreate: vi.fn(),
  accountCreate: vi.fn(),
  userRoleCreate: vi.fn(),
  userFindFirst: vi.fn(),
  roleFindUnique: vi.fn(),
  userUpdate: vi.fn(),
  sessionDeleteMany: vi.fn(),
  userRoleDeleteMany: vi.fn(),
  $transaction: vi.fn(),
}))

vi.mock('@/lib/session', () => ({ requireApiSession: mocks.requireApiSession }))
vi.mock('@/lib/csrf', () => ({ validateCsrf: mocks.validateCsrf }))
vi.mock('@/lib/db', () => ({
  prisma: {
    user: {
      findUnique: mocks.userFindUnique,
      create: mocks.userCreate,
      findFirst: mocks.userFindFirst,
      update: mocks.userUpdate,
    },
    account: { create: mocks.accountCreate },
    userRole: { create: mocks.userRoleCreate, deleteMany: mocks.userRoleDeleteMany },
    role: { findUnique: mocks.roleFindUnique },
    session: { deleteMany: mocks.sessionDeleteMany },
    $transaction: mocks.$transaction,
  },
}))
vi.mock('@/lib/audit-log', () => ({ logAudit: mocks.logAudit }))
vi.mock('@/lib/email', () => ({ sendUserInviteEmail: mocks.sendUserInviteEmail }))
vi.mock('better-auth/crypto', () => ({ hashPassword: mocks.hashPassword }))
vi.mock('@better-auth/core/db', () => ({ createLocalAccountIssuer: mocks.createLocalAccountIssuer }))
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }))

import { createUserAction, deleteUserAction, updateUserAction } from './actions'

const baseSession = {
  user: {
    id: 'admin-1',
    email: 'admin@kawmanexact.com',
    organizationId: 'org-1',
    organization: { id: 'org-1', name: 'Kawman ExAct', slug: 'kawman' },
    roles: ['ADMIN'],
    permissions: ['users.create', 'users.update', 'users.delete'],
  },
}

function form(fields: Record<string, string>) {
  const fd = new FormData()
  for (const [key, value] of Object.entries(fields)) fd.set(key, value)
  return fd
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.validateCsrf.mockResolvedValue(undefined)
  mocks.requireApiSession.mockResolvedValue(baseSession)
  mocks.hashPassword.mockResolvedValue('hash')
  mocks.createLocalAccountIssuer.mockReturnValue('issuer')
  mocks.userFindUnique.mockResolvedValue(null)
  mocks.userCreate.mockResolvedValue({ id: 'user-new' })
  mocks.accountCreate.mockResolvedValue({})
  mocks.userRoleCreate.mockResolvedValue({})
  mocks.logAudit.mockResolvedValue({})
  mocks.sendUserInviteEmail.mockResolvedValue(undefined)
  mocks.revalidatePath.mockReturnValue(undefined)
  mocks.$transaction.mockImplementation((callback: any) =>
    callback({
      user: { update: mocks.userUpdate },
      session: { deleteMany: mocks.sessionDeleteMany },
      userRole: { deleteMany: mocks.userRoleDeleteMany, create: mocks.userRoleCreate },
    })
  )
})

describe('user management is SUPER_ADMIN-only', () => {
  it('rejects a non-SUPER_ADMIN from creating a user despite users.create', async () => {
    await expect(
      createUserAction({}, form({ name: 'New User', email: 'new@kawmanexact.com', role: 'ADMIN' }))
    ).rejects.toThrow('Only a SUPER_ADMIN can do this.')
    expect(mocks.userCreate).not.toHaveBeenCalled()
  })

  it('rejects a non-SUPER_ADMIN from updating a user despite users.update', async () => {
    await expect(updateUserAction('user-2', {}, form({ name: 'Updated', role: 'ADMIN', status: 'ACTIVE' }))).rejects.toThrow(
      'Only a SUPER_ADMIN can do this.'
    )
    expect(mocks.userFindFirst).not.toHaveBeenCalled()
  })

  it('rejects a non-SUPER_ADMIN from deleting a user despite users.delete', async () => {
    await expect(deleteUserAction('user-2')).rejects.toThrow('Only a SUPER_ADMIN can do this.')
    expect(mocks.userFindFirst).not.toHaveBeenCalled()
  })

  it('allows a SUPER_ADMIN to update a user', async () => {
    mocks.requireApiSession.mockResolvedValue({
      ...baseSession,
      user: { ...baseSession.user, roles: ['SUPER_ADMIN'] },
    })
    mocks.userFindFirst.mockResolvedValue({ id: 'user-2', email: 'user2@kawmanexact.com' })
    mocks.roleFindUnique.mockResolvedValue({ id: 'role-admin' })
    mocks.userUpdate.mockResolvedValue({})
    mocks.userRoleDeleteMany.mockResolvedValue({ count: 1 })
    mocks.userRoleCreate.mockResolvedValue({})

    const result = await updateUserAction('user-2', {}, form({ name: 'Updated', role: 'ADMIN', status: 'ACTIVE' }))

    expect(result).toEqual({ success: true })
    expect(mocks.userUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'user-2' },
        data: expect.objectContaining({ status: 'ACTIVE' }),
      })
    )
    expect(mocks.userRoleCreate).toHaveBeenCalledWith({ data: { userId: 'user-2', roleId: 'role-admin' } })
    expect(mocks.$transaction).toHaveBeenCalledTimes(1)
  })
})