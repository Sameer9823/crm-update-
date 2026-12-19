'use client'

import { useMemo, useState, useTransition } from 'react'
import Link from 'next/link'
import { Plus, Check, X, AlertTriangle } from 'lucide-react'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge, type BadgeVariant } from '@/components/ui/badge'
import { formatDate } from '@/lib/utils'
import type { FollowUpRow, LinkOption } from '@/services/followup.service'
import { createFollowUpAction, completeFollowUpAction, reopenFollowUpAction, deleteFollowUpAction } from './actions'
import type { FollowUpFormState } from './actions'

const STATUS_VARIANT: Record<string, BadgeVariant> = {
  PENDING: 'info',
  COMPLETED: 'success',
  OVERDUE: 'danger',
  CANCELLED: 'neutral',
}

type StatusFilter = 'ACTIVE' | 'PENDING' | 'COMPLETED' | 'CANCELLED'

const INPUT_CLASS =
  'h-9 w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-input)] px-3 text-sm text-[var(--color-text-main)] focus:outline-none focus:ring-2 focus:ring-[var(--color-ring)]'
const SELECT_CLASS =
  'h-9 w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-input)] px-3 text-sm text-[var(--color-text-main)] focus:outline-none focus:ring-2 focus:ring-[var(--color-ring)] disabled:opacity-50'
const TEXTAREA_CLASS =
  'w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-input)] px-3 py-2 text-sm text-[var(--color-text-main)] placeholder:[var(--color-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--color-ring)]'

export function FollowUpsView({
  followUps,
  linkOptions,
  preSelectedDealId,
}: {
  followUps: FollowUpRow[]
  linkOptions: { companies: LinkOption[]; contacts: LinkOption[]; deals: LinkOption[] }
  preSelectedDealId?: string
}) {
  const [showForm, setShowForm] = useState(false)
  const [status, setStatus] = useState<StatusFilter>('ACTIVE')

  const filtered = useMemo(() => {
    return followUps.filter((f) => {
      if (status === 'ACTIVE') return f.status !== 'COMPLETED' && f.status !== 'CANCELLED'
      return f.status === status
    })
  }, [followUps, status])

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex rounded-lg border border-[var(--color-border)] p-0.5 text-xs">
          {(['ACTIVE', 'PENDING', 'COMPLETED', 'CANCELLED'] as StatusFilter[]).map((s) => (
            <button
              key={s}
              onClick={() => setStatus(s)}
              className={`px-3 py-1.5 rounded-md transition-colors ${
                status === s ? 'bg-[var(--color-primary)] text-[var(--color-text-on-primary)]' : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-main)]'
              }`}
            >
              {s === 'ACTIVE' ? 'Active' : s.charAt(0) + s.slice(1).toLowerCase()}
            </button>
          ))}
        </div>
        <Button size="sm" variant="ghost" onClick={() => setShowForm((v) => !v)} className="ml-auto gap-1.5">
          <Plus className="h-4 w-4" />
          New follow-up
        </Button>
      </div>

      {showForm && (
        <NewFollowUpForm
          linkOptions={linkOptions}
          onDone={() => setShowForm(false)}
          preSelectedDealId={preSelectedDealId}
        />
      )}

      <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)] divide-y divide-[var(--color-border)]">
        {filtered.length === 0 && <p className="text-sm text-[var(--color-text-muted)] p-6 text-center">No follow-ups here.</p>}
        {filtered.map((f) => (
          <FollowUpRowItem key={f.id} followUp={f} />
        ))}
      </Card>
    </div>
  )
}

function FollowUpRowItem({ followUp }: { followUp: FollowUpRow }) {
  const [pending, startTransition] = useTransition()
  const [confirmOpen, setConfirmOpen] = useState(false)

  const handleToggle = () => {
    startTransition(async () => {
      if (followUp.status === 'COMPLETED' || followUp.status === 'CANCELLED') await reopenFollowUpAction(followUp.id)
      else await completeFollowUpAction(followUp.id)
    })
  }

  return (
    <div className="flex items-start gap-3 p-4">
      <button
        onClick={handleToggle}
        disabled={pending}
        title={
          followUp.status === 'COMPLETED' || followUp.status === 'CANCELLED' ? 'Mark as pending' : 'Mark as complete'
        }
        className={`mt-0.5 h-5 w-5 shrink-0 rounded-full border flex items-center justify-center transition-colors ${
          followUp.status === 'COMPLETED' || followUp.status === 'CANCELLED'
            ? 'bg-[var(--color-success)] border-[var(--color-success)] text-[var(--color-text-on-primary)]'
            : 'border-[var(--color-border)] text-transparent hover:border-[var(--color-success)]'
        }`}
      >
        {followUp.status === 'COMPLETED' || followUp.status === 'CANCELLED' ? (
          <X className="h-3 w-3" />
        ) : (
          <Check className="h-3 w-3" />
        )}
      </button>

      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <p
            className={`text-sm font-medium ${
              followUp.status === 'COMPLETED' || followUp.status === 'CANCELLED'
                ? 'text-[var(--color-text-muted)] line-through'
                : 'text-[var(--color-text-main)]'
            }`}
          >
            {followUp.title}
          </p>
          <Badge variant={followUp.isOverdue ? 'danger' : STATUS_VARIANT[followUp.status]}>
            {followUp.isOverdue ? 'Overdue' : followUp.status.charAt(0) + followUp.status.slice(1).toLowerCase()}
          </Badge>

          {followUp.linkedTo && (
            <span className="flex flex-wrap items-center gap-0.5 text-xs text-[var(--color-text-muted)]">
              {followUp.linkedTo.chain?.map((item, i) => (
                <>
                  <Link key={`chain-${i}-${item.id}`} href={item.href} className="text-[var(--color-primary)] hover:underline">
                    {item.label}
                  </Link>
                  <span className="text-[var(--color-text-muted)]">/</span>
                </>
              ))}
              <Link href={followUp.linkedTo.href} className="text-[var(--color-primary)] hover:underline">
                {followUp.linkedTo.label}
              </Link>
            </span>
          )}
        </div>
        {followUp.description && <p className="text-xs text-[var(--color-text-muted)] mt-1">{followUp.description}</p>}
        <div className="flex items-center gap-3 mt-1.5 text-xs text-[var(--color-text-muted)]">
          {followUp.isOverdue && <AlertTriangle className="h-3 w-3 text-[var(--color-danger)]" />}
          <span>Due {formatDate(followUp.dueDate)}</span>
          <span>·</span>
          <span>{followUp.ownerName}</span>
        </div>
      </div>

      <button
        onClick={() => setConfirmOpen(true)}
        disabled={pending}
        className="h-7 w-7 shrink-0 rounded-lg flex items-center justify-center text-[var(--color-text-muted)] hover:text-[var(--color-danger)] transition-colors"
        title="Delete"
      >
        <X className="h-3.5 w-3.5" />
      </button>
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Delete this follow-up?"
        description="This cannot be undone."
        confirmLabel="Delete"
        variant="destructive"
        loading={pending}
        onConfirm={() => startTransition(() => deleteFollowUpAction(followUp.id))}
      />
    </div>
  )
}

function NewFollowUpForm({
  linkOptions,
  onDone,
  preSelectedDealId,
}: {
  linkOptions: { companies: LinkOption[]; contacts: LinkOption[]; deals: LinkOption[] }
  onDone: () => void
  preSelectedDealId?: string
}) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  // Derive company / contact from the pre-selected deal so the cascade
  // dropdowns reflect the correct state on open.
  const preDeal = useMemo(() => {
    if (!preSelectedDealId) return undefined
    return linkOptions.deals.find((d) => d.id === preSelectedDealId)
  }, [preSelectedDealId, linkOptions.deals])

  const preContactId = preDeal?.contactId ?? ''
  const preCompanyId = useMemo(() => {
    if (preSelectedDealId && preContactId) {
      const contact = linkOptions.contacts.find((c) => c.id === preContactId)
      return contact?.companyId ?? ''
    }
    return ''
  }, [preSelectedDealId, preContactId, linkOptions.contacts])

  const [companyId, setCompanyId] = useState(preCompanyId)
  const [contactId, setContactId] = useState(preContactId)
  const [dealId, setDealId] = useState(preSelectedDealId ?? '')

  const filteredContacts = useMemo(() => {
    if (!companyId) return linkOptions.contacts
    return linkOptions.contacts.filter((c) => c.companyId === companyId)
  }, [companyId, linkOptions.contacts])

  const filteredDeals = useMemo(() => {
    if (contactId) return linkOptions.deals.filter((d) => d.contactId === contactId)
    if (companyId) return linkOptions.deals.filter((d) => d.companyId === companyId)
    return linkOptions.deals
  }, [companyId, contactId, linkOptions.deals])

  function handleSubmit(formData: FormData) {
    startTransition(async () => {
      setError(null)
      const result = await createFollowUpAction({} as FollowUpFormState, formData)
      if (result.fieldErrors || result.error) {
        setError(result.error || Object.values(result.fieldErrors || {})[0] || 'Failed to create follow-up')
      } else {
        onDone()
      }
    })
  }

  return (
    <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)] p-5 space-y-4">
      <h3 className="text-lg font-medium text-[var(--color-text-main)]">New follow-up</h3>
      <form action={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label className="text-sm text-[var(--color-text-muted)]">Title *</label>
          <input
            name="title"
            required
            className={INPUT_CLASS}
            placeholder="Call about renewal terms"
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-sm text-[var(--color-text-muted)]">Due date *</label>
          <input name="dueDate" type="datetime-local" required className={INPUT_CLASS} />
        </div>

        <div className="space-y-1.5">
          <label className="text-sm text-[var(--color-text-muted)]">Priority</label>
          <select name="priority" defaultValue="MEDIUM" className={SELECT_CLASS}>
            <option value="LOW">Low</option>
            <option value="MEDIUM">Medium</option>
            <option value="HIGH">High</option>
          </select>
        </div>

        <div className="space-y-1.5">
          <label className="text-sm text-[var(--color-text-muted)]">Company</label>
          <select
            name="companyId"
            value={companyId}
            onChange={(e) => {
              setCompanyId(e.target.value)
              setContactId('')
              setDealId('')
            }}
            className={SELECT_CLASS}
          >
            <option value="">— Select company (optional) —</option>
            {linkOptions.companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label className="text-sm text-[var(--color-text-muted)]">Contact</label>
          <select
            name="contactId"
            value={contactId}
            onChange={(e) => {
              setContactId(e.target.value)
              setDealId('')
            }}
            disabled={!companyId}
            className={SELECT_CLASS}
          >
            <option value="">— Select contact (optional) —</option>
            {filteredContacts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label className="text-sm text-[var(--color-text-muted)]">Deal</label>
          <select
            name="dealId"
            value={dealId}
            onChange={(e) => setDealId(e.target.value)}
            disabled={!companyId && !contactId}
            className={SELECT_CLASS}
          >
            <option value="">— Select deal (optional) —</option>
            {filteredDeals.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-2 space-y-1.5">
          <label className="text-sm text-[var(--color-text-muted)]">Notes</label>
          <textarea name="description" rows={2} className={TEXTAREA_CLASS} />
        </div>

        {error && <p className="sm:col-span-2 text-sm text-[var(--color-danger)]">{error}</p>}

        <div className="sm:col-span-2 flex justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" size="sm" loading={pending} disabled={pending} className="gap-1.5">
            {pending ? (
              'Saving…'
            ) : (
              <>
                <Plus className="h-3.5 w-3.5" /> Create follow-up
              </>
            )}
          </Button>
        </div>
      </form>
    </Card>
  )
}
