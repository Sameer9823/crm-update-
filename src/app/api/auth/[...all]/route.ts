import { auth } from '@/lib/auth'
import { toNextJsHandler } from 'better-auth/next-js'
import { NextResponse } from 'next/server'

const { GET: originalGET, POST: originalPOST } = toNextJsHandler(auth)

export const GET = originalGET

export async function POST(request: Request) {
  const { pathname } = new URL(request.url)

  // Public self-signup is disabled. New accounts are created only by the
  // superadmin bootstrap flow (server-side auth.api.signUpEmail) or by an
  // admin via createUserAction. Reject any direct call to the sign-up
  // email endpoint.
  if (pathname.endsWith('/sign-up/email')) {
    return NextResponse.json(
      { error: 'Public signup is disabled. Contact an administrator to create an account.' },
      { status: 403 },
    )
  }

  // A logged-in user must never be able to move themselves into a
  // different organization via the public update-user endpoint. Read the
  // body from a clone so the original request body stays intact for the
  // downstream handler.
  if (pathname.endsWith('/update-user')) {
    const body = await request.clone().json().catch(() => ({}))
    if (body && typeof body === 'object' && 'organizationId' in body) {
      return NextResponse.json({ error: 'Changing organization is not allowed.' }, { status: 403 })
    }
  }

  return originalPOST(request)
}
