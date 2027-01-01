// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('../actions', () => ({ updateUserAction: vi.fn(), deleteUserAction: vi.fn() }))

import { UserDetailForm } from './user-detail-form'

afterEach(cleanup)

const user = {
  id: 'u1', name: 'Asha', email: 'asha@kawmanexact.com', status: 'ACTIVE', designation: 'Director', phone: null,
  role: 'SAMPLE_TEAM', department: 'Lab', team: 'Samples', departmentId: 'd1', teamId: 't1',
  employeeId: 'KE-001', managerId: 'u2', lastLoginAt: null, createdAt: '2027-01-01T00:00:00.000Z',
}

const submitted = (isSelf: boolean) => {
  const { container } = render(
    <UserDetailForm user={user} isSelf={isSelf} departments={[{ id: 'd1', name: 'Lab' }]}
      teams={[{ id: 't1', name: 'Samples' }]} managers={[{ id: 'u2', name: 'Ravi' }]} />,
  )
  return Object.fromEntries(new FormData(container.querySelector('form')!))
}

describe('UserDetailForm saving without changes', () => {
  it.each([false, true])('keeps every value (editing yourself: %s)', (isSelf) => {
    expect(submitted(isSelf)).toMatchObject({
      role: 'SAMPLE_TEAM', status: 'ACTIVE', departmentId: 'd1', teamId: 't1', employeeId: 'KE-001', managerId: 'u2',
    })
  })
})