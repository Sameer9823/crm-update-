'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { authClient } from '@/lib/auth-client'

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setPending(true)
    setError(null)

    const { error: reqError } = await authClient.requestPasswordReset({
      email,
      redirectTo: '/reset-password',
    })

    setPending(false)
    if (reqError) {
      setError(reqError.message || 'Something went wrong. Please try again.')
      return
    }
    // Always show the same success state, whether or not the email exists —
    // avoids leaking which addresses have accounts.
    setSent(true)
  }

  return (
    <div className="min-h-screen bg-[var(--color-bg-page)] flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <h1 className="text-2xl font-bold text-[var(--color-text-main)]">Kawman ExAct</h1>
          <p className="text-[var(--color-text-muted)] text-sm mt-1">Enterprise Workspace Platform</p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Forgot your password?</CardTitle>
            <CardDescription>
              Enter the email address on your account and we&apos;ll send you a link to reset it.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {sent ? (
              <div className="rounded-lg border border-[var(--color-success-border)] bg-[var(--color-success-bg)] px-3 py-3 text-sm text-[var(--color-success)]">
                If that email exists in our system, a reset link is on its way. Check your inbox.
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="email" className="text-sm text-[var(--color-text-muted)]">
                    Email
                  </label>
                  <Input
                    id="email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    required
                    autoComplete="email"
                  />
                </div>

                {error && (
                  <div className="rounded-lg border border-[var(--color-danger-border)] bg-[var(--color-danger-bg)] px-3 py-2 text-sm text-[var(--color-danger)]">
                    {error}
                  </div>
                )}

                <Button type="submit" className="w-full" loading={pending} disabled={pending}>
                  {pending ? 'Sending…' : 'Send reset link'}
                </Button>
              </form>
            )}

            <p className="mt-6 text-center text-sm text-[var(--color-text-muted)]">
              Remembered your password?{' '}
              <Link href="/login" className="text-[var(--color-primary)] hover:underline">
                Sign in
              </Link>
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
