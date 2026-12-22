import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

// Restore the real toNextJsHandler (global setup mocks better-auth/next-js
// without it), then override @/lib/auth with an auth that exposes a
// spyeable handler.
vi.mock('better-auth/next-js', async (importOriginal) => {
  const actual = await importOriginal()
  return actual
})

vi.mock('@/lib/auth', () => ({
  auth: {
    handler: vi.fn(async () => new Response(JSON.stringify({ status: true }), { status: 200 })),
  },
}))

import { auth } from '@/lib/auth'
import { POST } from '@/app/api/auth/[...all]/route'

const authHandler = vi.mocked(auth.handler)

function makeRequest(pathname: string, body: unknown = {}) {
  return new NextRequest(`http://localhost:3000${pathname}`, {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

beforeEach(() => {
  authHandler.mockClear()
})

describe('POST /api/auth/[...all]', () => {
  it('blocks public sign-up email with 403 and does not call the underlying handler', async () => {
    const response = await POST(makeRequest('/api/auth/sign-up/email', { email: 'a@b.com', password: 'password123' }))
    expect(response.status).toBe(403)
    expect(authHandler).not.toHaveBeenCalled()
    const body = await response.json()
    expect(body.error).toContain('signup')
  })

  it('blocks organizationId changes via update-user with 403', async () => {
    const response = await POST(makeRequest('/api/auth/update-user', { name: 'Hacker', organizationId: 'org-999' }))
    expect(response.status).toBe(403)
    expect(authHandler).not.toHaveBeenCalled()
    const body = await response.json()
    expect(body.error).toContain('organization')
  })

  it('allows update-user without organizationId to reach the underlying handler', async () => {
    await POST(makeRequest('/api/auth/update-user', { name: 'New Name' }))
    expect(authHandler).toHaveBeenCalledTimes(1)
  })

  it('allows other auth endpoints (e.g. sign-in) to reach the underlying handler', async () => {
    await POST(makeRequest('/api/auth/sign-in/email', { email: 'a@b.com', password: 'password123' }))
    expect(authHandler).toHaveBeenCalledTimes(1)
  })
})
