'use client'

import { useActionState, useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { AddressFields } from '@/components/crm/address-fields'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import type { CompanyDetail } from '@/services/company.service'
import type { UserOption } from '@/services/user.service'
import { updateCompanyAction, deleteCompanyAction, type CompanyFormState } from '../actions'

const initialState: CompanyFormState = {}

export function CompanyDetailForm({ company, owners, canAssign, currentUser }: { company: CompanyDetail; owners: UserOption[]; canAssign: boolean; currentUser: UserOption }) {
  const router = useRouter()
  const [deleting, startDelete] = useTransition()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [companyAddress, setCompanyAddress] = useState({
    country: company.country ?? 'India',
    address: company.address ?? '',
    city: company.city ?? '',
    state: company.state ?? '',
    pinCode: company.pinCode ?? '',
  })
  const boundUpdate = updateCompanyAction.bind(null, company.id)
  const [state, formAction, pending] = useActionState(boundUpdate, initialState)
  useEffect(() => {
    if (state.error) toast.error(state.error)
    if (state.success) toast.success('Company updated')
  }, [state.error, state.success])

  function handleDelete() {
    startDelete(async () => {
      const res = await deleteCompanyAction(company.id)
      if (res?.error) toast.error(res.error)
      else if (res?.success) {
        toast.success('Company deleted')
        router.push('/companies')
      }
    })
  }

  return (
    <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)] p-6 space-y-4">
      <form action={formAction} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label="Company name *">
          <Input name="name" defaultValue={company.name} required />
        </Field>
        <Field label="Industry">
          <Input name="industry" defaultValue={company.industry === '—' ? '' : company.industry} />
        </Field>
        <Field label="Website">
          <Input name="website" defaultValue={company.website} />
        </Field>
        <Field label="GSTIN">
          <Input name="gstin" defaultValue={company.gstin} />
        </Field>
        <Field label="Phone">
          <Input name="phone" defaultValue={company.phone} />
        </Field>
        <Field label="Phone 2">
          <Input name="phone2" defaultValue={company.phone2} />
        </Field>
        <Field label="Email">
          <Input name="email" type="email" defaultValue={company.email} />
        </Field>
        <Field label="Email 2">
          <Input name="email2" type="email" defaultValue={company.email2} />
        </Field>
        <div className="sm:col-span-2">
          <AddressFields
            values={companyAddress}
            onChange={(field, value) => setCompanyAddress((prev) => ({ ...prev, [field]: value }))}
            errors={state.fieldErrors ?? {}}
          />
        </div>
        <Field label="Employees">
          <Input name="employees" type="number" min={0} defaultValue={company.employees || ''} />
        </Field>
        <Field label="Revenue (₹)">
          <Input name="revenue" type="number" min={0} defaultValue={company.revenue || ''} />
        </Field>
        <Field label="Owner">
          {canAssign ? (
            <select
              name="ownerId"
              defaultValue={company.ownerId}
              className="h-9 w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-input)] px-3 text-sm text-[var(--color-text-main)] focus:outline-none focus:ring-2 focus:ring-[var(--color-ring)]"
            >
              {owners.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          ) : (
            <>
              <input type="hidden" name="ownerId" value={currentUser.id} />
              <select
                name="ownerId"
                defaultValue={currentUser.id}
                disabled
                className="h-9 w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-input)] px-3 text-sm text-[var(--color-text-muted)] cursor-not-allowed"
              >
                <option value={currentUser.id}>{currentUser.name} (you)</option>
              </select>
            </>
          )}
        </Field>

        {state.error && (
          <div className="sm:col-span-2 rounded-lg border border-[var(--color-danger)]/20 bg-[var(--color-danger-bg)] px-3 py-2 text-sm text-[var(--color-danger)]">
            {state.error}
          </div>
        )}

        <div className="sm:col-span-2 flex justify-end">
          <Button type="submit" size="sm" loading={pending} disabled={pending}>
            {pending ? 'Saving…' : 'Save changes'}
          </Button>
        </div>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[var(--color-border)]">
        <span className="text-xs text-[var(--color-text-muted)]">Tracked since {new Date(company.createdAt).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}</span>
        <Button type="button" variant="destructive" size="sm" onClick={() => setConfirmOpen(true)} disabled={deleting}>
          {deleting ? 'Deleting…' : 'Delete company'}
        </Button>
      </div>
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={`Delete "${company.name}"?`}
        description="This cannot be undone."
        confirmLabel="Delete"
        variant="destructive"
        loading={deleting}
        onConfirm={handleDelete}
      />
    </Card>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label className="text-sm text-[var(--color-text-muted)]">{label}</label>
      {children}
    </div>
  )
}
