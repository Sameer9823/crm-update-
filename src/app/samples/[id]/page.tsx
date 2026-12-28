'use client'

import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { MainLayout } from '@/components/layout'
import { SampleRequestForm } from '@/components/samples/sample-request-form'
import { getSampleRequestAction, getSampleRequestPrefillAction, changeSampleDispatchDateAction, resendDispatchDateChangeMailAction } from '@/app/samples/actions'
import { toast } from 'sonner'
import { format } from 'date-fns'
import { Mail, Pencil, CalendarDays, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { SendApprovalDialog } from '../samples-client'
import { getDispatchDuration, toDateOnlyString, todayInIndia } from '@/lib/sample-request-dates'

export default function SampleRequestDetailPage() {
  const params = useParams<{ id: string }>()
  const router = useRouter()
  const id = params?.id ?? ''
  const [detail, setDetail] = useState<any>(null)
  const [prefill, setPrefill] = useState<any>(null)
  const [editing, setEditing] = useState(false)
  const [sendApproval, setSendApproval] = useState<any>(null)
  const [dateChange, setDateChange] = useState(false)

  const load = async () => {
    const result = await getSampleRequestAction(id)
    if (result.success) setDetail(result.data)
    else toast.error(result.error ?? 'Failed to load')
  }

  useEffect(() => { void load() }, [id])

  const startEdit = async () => {
    if (!detail) return
    const result = await getSampleRequestPrefillAction(detail.dealId)
    if (!result.success) {
      toast.error(result.error ?? 'Failed to load the edit form')
      return
    }
    setPrefill(result.data)
    setEditing(true)
  }

  if (!detail) return <div className="p-6 text-sm text-muted-foreground">Loading...</div>

  const canSendForApproval = ['PENDING_APPROVAL', 'REQUESTED'].includes(detail.status) && !detail.approvalDecisionAt
  const isStale = Boolean(detail.approvalSentAt)
    && !detail.approvalDecisionAt
    && (!detail.approvalContentUpdatedAt || new Date(detail.updatedAt) > new Date(detail.approvalContentUpdatedAt))

  const estimatedDispatch = detail.estimatedDispatchDate
    ? (() => {
      const duration = getDispatchDuration(toDateOnlyString(new Date(detail.estimatedDispatchDate)), todayInIndia())
      return {
        label: duration.label,
        overdue: duration.days < 0 && !['DISPATCHED', 'REACHED', 'REJECTED', 'CANCELLED'].includes(detail.status),
      }
    })()
    : null

  return (
    <MainLayout>
      <div className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-semibold">Sample Request #{detail.number}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <Badge variant={detail.status === 'PENDING_APPROVAL' ? 'warning' : detail.status === 'REQUESTED' ? 'info' : 'neutral'}>
                {detail.status.replace(/_/g, ' ')}
              </Badge>
              <span className="text-sm text-muted-foreground">
                {detail.approvalSentAt ? 'Sent to manager' : 'Not sent'}
              </span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => router.push(`/deals/${detail.dealId}`)}>Open project</Button>
            {canSendForApproval && (
              <Button onClick={() => setSendApproval(detail)}>
                <Mail className="mr-2 h-4 w-4" />
                {detail.approvalSentAt ? 'Resend approval mail' : 'Send for approval'}
              </Button>
            )}
            {['REQUESTED', 'PENDING_APPROVAL'].includes(detail.status) && (
              <Button variant="outline" onClick={startEdit}>
                <Pencil className="mr-2 h-4 w-4" />
                Edit
              </Button>
            )}
            {detail.status === 'TEAM_IN_PROCESS' && (
              <Button variant="outline" onClick={() => setDateChange(true)}>
                <CalendarDays className="mr-2 h-4 w-4" />
                {detail.estimatedDispatchDate ? 'Change date' : 'Add date'}
              </Button>
            )}
            <Button variant="outline" onClick={() => window.print()}>Print</Button>
            <Button variant="outline" onClick={() => router.push('/samples')}>Back</Button>
          </div>
        </div>

        <div className="rounded-md border p-4 text-sm">
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
            <div><span className="text-muted-foreground">Manager: </span>{detail.managerEmail ?? '-'}</div>
            <div><span className="text-muted-foreground">Team: </span>{detail.teamEmails?.length ? detail.teamEmails.join(', ') : '-'}</div>
            <div><span className="text-muted-foreground">Approval sent: </span>{detail.approvalSentAt ? format(new Date(detail.approvalSentAt), 'dd/MM/yyyy HH:mm') : '-'}</div>
            <div><span className="text-muted-foreground">Token expires: </span>{detail.approvalTokenExpiresAt ? format(new Date(detail.approvalTokenExpiresAt), 'dd/MM/yyyy HH:mm') : '-'}</div>
            <div><span className="text-muted-foreground">Decision: </span>{detail.approvalDecisionAt ? format(new Date(detail.approvalDecisionAt), 'dd/MM/yyyy HH:mm') : 'Pending'}</div>
            {detail.approvedByName && <div><span className="text-muted-foreground">Approved by: </span>{detail.approvedByName}</div>}
          </div>
          {isStale && (
            <div className="mt-2 rounded-md bg-red-50 p-2 text-red-900">
              This request was edited after the approval mail was sent. Resend the approval mail before deciding.
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
          <div><div className="text-xs text-muted-foreground">Customer name</div><div>{detail.customerName}</div></div>
          <div><div className="text-xs text-muted-foreground">Location</div><div>{detail.customerLocation ?? '-'}</div></div>
          <div><div className="text-xs text-muted-foreground">Sales person</div><div>{detail.requestedBy?.name ?? '-'}</div></div>
          <div><div className="text-xs text-muted-foreground">Contact person</div><div>{detail.contactName ?? '-'}</div></div>
          <div><div className="text-xs text-muted-foreground">Requested date</div><div>{detail.requestedDate ? new Date(detail.requestedDate).toLocaleDateString() : '-'}</div></div>
          <div><div className="text-xs text-muted-foreground">Est. dispatch</div><div>{detail.estimatedDispatchDate ? `${format(new Date(detail.estimatedDispatchDate), 'dd/MM/yyyy')} · ${estimatedDispatch?.label}${estimatedDispatch?.overdue ? ' (Overdue)' : ''}` : 'Not set'}</div></div>
          <div><div className="text-xs text-muted-foreground">Expected delivery</div><div>{detail.expectedDeliveryDate ? new Date(detail.expectedDeliveryDate).toLocaleDateString() : '-'}</div></div>
        </div>
        <table className="w-full text-sm border">
          <thead className="bg-muted"><tr><th className="p-2 text-left">SNo</th><th className="p-2 text-left">Product</th><th className="p-2 text-left">Supplier group</th><th className="p-2 text-left">Quantity</th><th className="p-2 text-left">UOM</th><th className="p-2 text-left">No. of batch</th><th className="p-2 text-left">Price</th><th className="p-2 text-left">Amount</th></tr></thead>
          <tbody>{detail.items?.map((i: any, idx: number) => (
            <tr key={i.id}><td className="p-2">{idx + 1}</td><td className="p-2">{i.productName}</td><td className="p-2">{i.supplierGroup ?? '-'}</td><td className="p-2">{i.quantity}</td><td className="p-2">{i.uom}</td><td className="p-2">{i.batchCount}</td><td className="p-2">{i.price ?? '-'}</td><td className="p-2">{i.amount ?? '-'}</td></tr>
          ))}</tbody>
        </table>
        <div><div className="text-xs text-muted-foreground">Instructions</div><p>{detail.instructions ?? '-'}</p></div>
        <div><div className="text-xs text-muted-foreground">Timeline</div><ul className="space-y-1">{(detail.events ?? []).map((e: any) => <li key={e.id}>{new Date(e.createdAt).toLocaleString()} — {e.actorName}: {e.fromStatus ?? '—'} → {e.toStatus} {e.note ? `(${e.note})` : ''}</li>)}</ul></div>
      </div>
      {editing && prefill && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-start justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-5xl bg-[var(--color-bg-card)] rounded-xl border shadow-xl my-8">
            <SampleRequestForm
              mode="edit"
              prefill={prefill}
              request={detail}
              onSuccess={() => { setEditing(false); setPrefill(null); void load() }}
              onClose={() => { setEditing(false); setPrefill(null) }}
            />
          </div>
        </div>
      )}
      {sendApproval && (
        <SendApprovalDialog
          request={sendApproval}
          onClose={() => setSendApproval(null)}
          onSent={() => { setSendApproval(null); void load() }}
        />
      )}
      {dateChange && detail && (
        <DateChangeDialog
          request={detail}
          onClose={() => setDateChange(false)}
          onSaved={() => { setDateChange(false); void load() }}
          onWarning={() => void load()}
        />
      )}
    </MainLayout>
  )
}

function DateChangeDialog({ request, onClose, onSaved, onWarning }: any) {
  const [date, setDate] = useState(() => request.estimatedDispatchDate
    ? toDateOnlyString(new Date(request.estimatedDispatchDate))
    : toDateOnlyString(todayInIndia()))
  const [remark, setRemark] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [warning, setWarning] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    setError(null)
    setWarning(null)
    if (!date) { setError('Estimated dispatch date is required.'); return }
    if (!remark.trim()) { setError('A remark is required when changing the estimated dispatch date.'); return }
    setBusy(true)
    try {
      const res = await changeSampleDispatchDateAction(request.id, { estimatedDispatchDate: date, remark })
      if (!res.success) {
        setError(res.error ?? 'Failed to change the estimated dispatch date')
        return
      }
      if (res.warning) {
        setWarning(res.warning)
        onWarning()
        return
      }
      toast.success('Estimated dispatch date updated')
      onSaved()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to change the estimated dispatch date')
    } finally {
      setBusy(false)
    }
  }

  const resend = async () => {
    setError(null)
    setWarning(null)
    setBusy(true)
    try {
      const res = await resendDispatchDateChangeMailAction(request.id)
      if (!res.success) {
        setError(res.error ?? 'Could not resend the notification')
        return
      }
      if (res.warning) {
        setWarning(res.warning)
        return
      }
      toast.success('Notification resent')
      onSaved()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not resend the notification')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div className="w-full max-w-md bg-[var(--color-bg-card)] rounded-xl border shadow-xl p-6 space-y-4" onClick={(event) => event.stopPropagation()}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-lg font-semibold">{request.estimatedDispatchDate ? 'Change estimated dispatch date' : 'Add estimated dispatch date'}</h3>
            <p className="text-sm text-muted-foreground">
              Sample Request #{request.number} · {request.customerName}
            </p>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close"><X className="h-4 w-4" /></Button>
        </div>

        <div>
          <label className="text-xs font-medium">Estimated dispatch date *</label>
          <Input
            type="date"
            min={toDateOnlyString(todayInIndia())}
            value={date}
            onChange={(event) => setDate(event.target.value)}
            className="mt-1"
          />
        </div>

        <div>
          <label className="text-xs font-medium">Remark *</label>
          <textarea
            value={remark}
            onChange={(event) => setRemark(event.target.value)}
            rows={3}
            placeholder="Why is the estimated dispatch date changing?"
            className="mt-1 w-full rounded-md border p-2"
          />
        </div>

        {warning && (
          <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            <p>{warning}</p>
            <div className="mt-2 flex gap-2">
              <Button size="sm" onClick={resend} disabled={busy}>{busy ? 'Resending...' : 'Resend'}</Button>
              <Button size="sm" variant="outline" onClick={onClose} disabled={busy}>Close</Button>
            </div>
          </div>
        )}
        {error && <p className="text-sm text-red-600">{error}</p>}

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button onClick={submit} disabled={busy}>{busy ? 'Saving...' : 'Confirm'}</Button>
        </div>
      </div>
    </div>
  )
}