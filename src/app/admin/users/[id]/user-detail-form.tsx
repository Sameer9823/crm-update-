'use client'

import { useActionState, useEffect, useState, useTransition } from 'react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { toast } from 'sonner'
import { useRouter } from 'next/navigation'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Card } from '@/components/ui/card'
import { updateUserAction, deleteUserAction, type UserFormState } from '../actions'
import type { AdminUserRow } from '@/services/user.service'
import { ROLE_TYPES } from '@/lib/user-roles'

const initialState: UserFormState = {}
const STATUSES = ['ACTIVE', 'INACTIVE', 'SUSPENDED', 'INVITED']

export function UserDetailForm({
  user,
  departments,
  teams,
  managers,
  isSelf,
}: {
  user: AdminUserRow
  departments: { id: string; name: string }[]
  teams: { id: string; name: string }[]
  managers: { id: string; name: string }[]
  isSelf: boolean
}) {
  const router = useRouter()
  const [deleting, startDelete] = useTransition()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const boundUpdate = updateUserAction.bind(null, user.id)
  const [state, formAction, pending] = useActionState(boundUpdate, initialState)
  useEffect(() => {
    if (state.error) toast.error(state.error)
    if (state.success) toast.success('User updated')
  }, [state.error, state.success])

  return (
    <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)] p-6 space-y-4">
      <form action={formAction} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {isSelf && (
          <>
            <input type="hidden" name="role" value={user.role ?? 'SALES_EXECUTIVE'} />
            <input type="hidden" name="status" value={user.status} />
          </>
        )}
        <Field label="Full name *" error={state.fieldErrors?.name}>
          <Input name="name" defaultValue={user.name} required />
        </Field>
        <Field label="Email">
          <Input value={user.email} disabled />
        </Field>
        <Field label="Role *" error={state.fieldErrors?.role}>
          <select
            name="role"
            defaultValue={user.role ?? 'SALES_EXECUTIVE'}
            disabled={isSelf}
            className="h-9 w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-input)] px-3 text-sm text-[var(--color-text-main)] focus:outline-none focus:ring-2 focus:ring-[var(--color-ring)] disabled:opacity-50"
          >
            {ROLE_TYPES.map((r) => (
              <option key={r} value={r}>{r.replace(/_/g, ' ')}</option>
            ))}
          </select>
          {isSelf && <p className="text-xs text-[var(--color-text-muted)]">You can&apos;t change your own role.</p>}
        </Field>
        <Field label="Status" error={state.fieldErrors?.status}>
          <select
            name="status"
            defaultValue={user.status}
            disabled={isSelf}
            className="h-9 w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-input)] px-3 text-sm text-[var(--color-text-main)] focus:outline-none focus:ring-2 focus:ring-[var(--color-ring)] disabled:opacity-50"
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </Field>
        <Field label="Designation" error={state.fieldErrors?.designation}>
          <Input name="designation" defaultValue={user.designation ?? ''} />
        </Field>
        <Field label="Phone" error={state.fieldErrors?.phone}>
          <Input name="phone" defaultValue={user.phone ?? ''} />
        </Field>
        <Field label="Department" error={state.fieldErrors?.departmentId}>
          <select
            name="departmentId"
            defaultValue={user.departmentId ?? ''}
            className="h-9 w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-input)] px-3 text-sm text-[var(--color-text-main)] focus:outline-none focus:ring-2 focus:ring-[var(--color-ring)]"
          >
            <option value="">None</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
        </Field>
        <Field label="Team" error={state.fieldErrors?.teamId}>
          <select
            name="teamId"
            defaultValue={user.teamId ?? ''}
            className="h-9 w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-input)] px-3 text-sm text-[var(--color-text-main)] focus:outline-none focus:ring-2 focus:ring-[var(--color-ring)]"
          >
            <option value="">None</option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
        </Field>

        <Field label="Employee code" error={state.fieldErrors?.employeeId}>
          <Input name="employeeId" defaultValue={user.employeeId ?? ''} />
        </Field>
        <Field label="Reports to" error={state.fieldErrors?.managerId}>
          <select name="managerId" defaultValue={user.managerId ?? ''} className="h-9 w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-input)] px-3 text-sm text-[var(--color-text-main)] focus:outline-none focus:ring-2 focus:ring-[var(--color-ring)]">
            <option value="">None</option>
            {managers.map((m) => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
          </select>
        </Field>

        {state.error && (
          <div className="sm:col-span-2 rounded-lg border border-[var(--color-danger)]/20 bg-[var(--color-danger-bg)]/10 px-3 py-2 text-sm text-[var(--color-danger)]">
            {state.error}
          </div>
        )}

        <div className="sm:col-span-2 flex justify-end">
          <Button type="submit" size="sm" loading={pending} disabled={pending}>
            {pending ? 'Saving…' : 'Save changes'}
          </Button>
        </div>
      </form>

      {!isSelf && (
        <div className="flex justify-end pt-4 border-t border-[var(--color-border)]">
          <Button type="button" variant="destructive" size="sm" onClick={() => setConfirmOpen(true)} disabled={deleting}>
            {deleting ? 'Removing…' : 'Remove user'}
          </Button>
        </div>
      )}
      {!isSelf && (
        <ConfirmDialog
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          title={`Remove "${user.name}"?`}
          description="This cannot be undone."
          confirmLabel="Remove"
          variant="destructive"
          loading={deleting}
          onConfirm={() => {
            startDelete(async () => {
              const res = await deleteUserAction(user.id)
              if (res?.error) toast.error(res.error)
              else if (res?.success) {
                toast.success('User removed')
                router.push('/admin/users')
              }
            })
          }}
        />
      )}
    </Card>
  )
}

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label className="text-sm text-[var(--color-text-muted)]">{label}</label>
      {children}
      {error && <p className="text-xs text-[var(--color-danger)]">{error}</p>}
    </div>
  )
}
