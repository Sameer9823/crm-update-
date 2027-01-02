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
  userRoleFindMany: vi.fn(),
  userDelete: vi.fn(),
  auditLogCreate: vi.fn(),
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
      delete: mocks.userDelete,
    },
    account: { create: mocks.accountCreate },
    userRole: {
      create: mocks.userRoleCreate,
      deleteMany: mocks.userRoleDeleteMany,
      findMany: mocks.userRoleFindMany,
    },
    role: { findUnique: mocks.roleFindUnique },
    auditLog: { create: mocks.auditLogCreate },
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
  mocks.userRoleFindMany.mockResolvedValue([])
  mocks.userDelete.mockResolvedValue({})
  mocks.auditLogCreate.mockResolvedValue({})
  mocks.logAudit.mockResolvedValue({})
  mocks.sendUserInviteEmail.mockResolvedValue(undefined)
  mocks.revalidatePath.mockReturnValue(undefined)
  mocks.$transaction.mockImplementation((callback: any) =>
    callback({
      user: { update: mocks.userUpdate, delete: mocks.userDelete },
      session: { deleteMany: mocks.sessionDeleteMany },
      userRole: { deleteMany: mocks.userRoleDeleteMany, create: mocks.userRoleCreate },
      auditLog: { create: mocks.auditLogCreate },
    })
  )
})

describe('user creation permissions', () => {
  it('rejects creation without users.create permission', async () => {
    mocks.requireApiSession.mockResolvedValue({
      ...baseSession,
      user: { ...baseSession.user, permissions: [] },
    })

    await expect(
      createUserAction({}, form({ name: 'New User', email: 'new@kawmanexact.com', role: 'ADMIN' }))
    ).rejects.toThrow('You do not have permission to do this.')
    expect(mocks.userCreate).not.toHaveBeenCalled()
  })

  it('allows non-SUPER_ADMIN with users.create to create an ADMIN user', async () => {
    mocks.roleFindUnique.mockResolvedValue({ id: 'role-admin' })

    const result = await createUserAction(
      {},
      form({ name: 'New User', email: 'new@kawmanexact.com', role: 'ADMIN' })
    )

    expect(result).toEqual({ tempPassword: expect.any(String) })
    expect(mocks.userCreate).toHaveBeenCalled()
  })

  it('allows creating a user with a non-company email (e.g. gmail)', async () => {
    mocks.roleFindUnique.mockResolvedValue({ id: 'role-admin' })

    const result = await createUserAction(
      {},
      form({ name: 'New User', email: 'someone@gmail.com', role: 'ADMIN' })
    )

    expect(result).toEqual({ tempPassword: expect.any(String) })
    expect(mocks.userCreate).toHaveBeenCalled()
  })

  it('rejects non-SUPER_ADMIN creating a SUPER_ADMIN user', async () => {
    await expect(
      createUserAction({}, form({ name: 'New User', email: 'new@kawmanexact.com', role: 'SUPER_ADMIN' }))
    ).rejects.toThrow('Only a SUPER_ADMIN can do this.')
    expect(mocks.userCreate).not.toHaveBeenCalled()
  })

  it('allows SUPER_ADMIN to create a SUPER_ADMIN user', async () => {
    mocks.requireApiSession.mockResolvedValue({
      ...baseSession,
      user: { ...baseSession.user, roles: ['SUPER_ADMIN'] },
    })
    mocks.roleFindUnique.mockResolvedValue({ id: 'role-super-admin' })

    const result = await createUserAction(
      {},
      form({ name: 'New User', email: 'new@kawmanexact.com', role: 'SUPER_ADMIN' })
    )

    expect(result).toEqual({ tempPassword: expect.any(String) })
    expect(mocks.userCreate).toHaveBeenCalled()
  })
})

describe('user update permissions', () => {
  it('rejects update without users.update permission', async () => {
    mocks.requireApiSession.mockResolvedValue({
      ...baseSession,
      user: { ...baseSession.user, permissions: [] },
    })

    await expect(
      updateUserAction('user-2', {}, form({ name: 'Updated', role: 'ADMIN', status: 'ACTIVE' }))
    ).rejects.toThrow('You do not have permission to do this.')
    expect(mocks.userFindFirst).not.toHaveBeenCalled()
  })

  it('allows non-SUPER_ADMIN with users.update to update a non-SUPER_ADMIN user', async () => {
    mocks.userFindFirst.mockResolvedValue({ id: 'user-2', email: 'user2@kawmanexact.com' })
    mocks.roleFindUnique.mockResolvedValue({ id: 'role-admin' })

    const result = await updateUserAction(
      'user-2', {}, form({ name: 'Updated', role: 'ADMIN', status: 'ACTIVE' })
    )

    expect(result).toEqual({ success: true })
    expect(mocks.userUpdate).toHaveBeenCalled()
  })

  it('rejects non-SUPER_ADMIN updating a SUPER_ADMIN user', async () => {
    mocks.userFindFirst.mockResolvedValue({ id: 'user-2', email: 'user2@kawmanexact.com' })
    mocks.userRoleFindMany.mockResolvedValue([{ role: { name: 'SUPER_ADMIN' } }])

    await expect(
      updateUserAction('user-2', {}, form({ name: 'Updated', role: 'ADMIN', status: 'ACTIVE' }))
    ).rejects.toThrow('Only a SUPER_ADMIN can do this.')
    expect(mocks.userUpdate).not.toHaveBeenCalled()
  })

  it('rejects non-SUPER_ADMIN granting SUPER_ADMIN role', async () => {
    mocks.userFindFirst.mockResolvedValue({ id: 'user-2', email: 'user2@kawmanexact.com' })

    await expect(
      updateUserAction('user-2', {}, form({ name: 'Updated', role: 'SUPER_ADMIN', status: 'ACTIVE' }))
    ).rejects.toThrow('Only a SUPER_ADMIN can do this.')
    expect(mocks.userUpdate).not.toHaveBeenCalled()
  })

  it('allows SUPER_ADMIN to update any user', async () => {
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
    expect(mocks.userRoleCreate).toHaveBeenCalledWith({ data: { userId: 'user-2', roleId: 'role-admin' } })
    expect(mocks.$transaction).toHaveBeenCalledTimes(1)
  })
})

describe('user deletion permissions', () => {
  it('rejects deletion without users.delete permission', async () => {
    mocks.requireApiSession.mockResolvedValue({
      ...baseSession,
      user: { ...baseSession.user, permissions: [] },
    })

    await expect(deleteUserAction('user-2')).rejects.toThrow('You do not have permission to do this.')
    expect(mocks.userFindFirst).not.toHaveBeenCalled()
  })

  it('allows non-SUPER_ADMIN with users.delete to delete a non-SUPER_ADMIN user', async () => {
    mocks.userFindFirst.mockResolvedValue({ id: 'user-2', email: 'user2@kawmanexact.com' })

    const result = await deleteUserAction('user-2')

    expect(result).toEqual({ success: true })
  })

  it('rejects non-SUPER_ADMIN deleting a SUPER_ADMIN user', async () => {
    mocks.userFindFirst.mockResolvedValue({ id: 'user-2', email: 'user2@kawmanexact.com' })
    mocks.userRoleFindMany.mockResolvedValue([{ role: { name: 'SUPER_ADMIN' } }])

    await expect(deleteUserAction('user-2')).rejects.toThrow('Only a SUPER_ADMIN can do this.')
  })

  it('allows SUPER_ADMIN to delete any user', async () => {
    mocks.requireApiSession.mockResolvedValue({
      ...baseSession,
      user: { ...baseSession.user, roles: ['SUPER_ADMIN'] },
    })
    mocks.userFindFirst.mockResolvedValue({ id: 'user-2', email: 'user2@kawmanexact.com' })

    const result = await deleteUserAction('user-2')

    expect(result).toEqual({ success: true })
  })
})
