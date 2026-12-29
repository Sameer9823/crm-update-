'use client'

import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { MainLayout } from '@/components/layout'
import { SampleRequestForm } from '@/components/samples/sample-request-form'
import { SampleRequestView } from '@/components/samples/sample-request-view'
import { getSampleRequestAction, getSampleRequestPrefillAction, changeSampleDispatchDateAction, resendDispatchDateChangeMailAction, dispatchSampleAction, takeUpSampleAction, markSampleReachedAction, rejectSampleAction, cancelSampleAction } from '@/app/samples/actions'
import { toast } from 'sonner'
import { format } from 'date-fns'
import { formatAddress } from '@/lib/address'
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
  const [dispatchOpen, setDispatchOpen] = useState(false)
  const [dispatchInput, setDispatchInput] = useState({ docketNo: '', courierName: '', transportMode: 'ROAD', dispatchedAt: toDateOnlyString(todayInIndia()) })
  const [takeupOpen, setTakeupOpen] = useState(false)
  const [reachedOpen, setReachedOpen] = useState(false)
  const [rejectOpen, setRejectOpen] = useState(false)
  const [cancelOpen, setCancelOpen] = useState(false)
  const permissions = ['samples.manage', 'samples.update', 'samples.create']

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

  const handleAction = async (action: { id: string; type: string; request?: any }) => {
    if (!detail) return
    switch (action.type) {
      case 'edit': startEdit(); break
      case 'change-date': setDateChange(true); break
      case 'dispatch': setDispatchOpen(true); break
      case 'takeup': setTakeupOpen(true); break
      case 'reached': {
        if (window.confirm('Mark this sample request as reached?')) {
          const res = await markSampleReachedAction(detail.id)
          if (res.success) { toast.success('Marked reached'); void load() }
          else toast.error(res.error ?? 'Failed')
        }
        break
      }
      case 'reject': {
        const reason = window.prompt('Rejection reason *')
        if (reason != null && reason.trim()) {
          const res = await rejectSampleAction(detail.id, reason.trim())
          if (res.success) { toast.success('Rejected'); void load() }
          else toast.error(res.error ?? 'Failed')
        }
        break
      }
      case 'cancel': {
        const reason = window.prompt('Cancellation reason *')
        if (reason != null && reason.trim()) {
          const res = await cancelSampleAction(detail.id, reason.trim())
          if (res.success) { toast.success('Cancelled'); void load() }
          else toast.error(res.error ?? 'Failed')
        }
        break
      }
    }
  }

  const submitDispatch = async () => {
    const res = await dispatchSampleAction(detail.id, {
      docketNo: dispatchInput.docketNo,
      courierName: dispatchInput.courierName,
      transportMode: dispatchInput.transportMode,
      dispatchedAt: new Date(dispatchInput.dispatchedAt),
    })
    if (res.success) {
      toast.success(res.warning ? 'Dispatched (' + res.warning + ')' : 'Dispatched')
      setDispatchOpen(false)
      void load()
    } else toast.error(res.error ?? 'Failed to dispatch')
  }

  const submitTakeup = async () => {
    const date = window.prompt('Estimated dispatch date (YYYY-MM-DD)', detail.estimatedDispatchDate ? String(detail.estimatedDispatchDate).slice(0, 10) : '')
    if (date) {
      const res = await takeUpSampleAction(detail.id, { estimatedDispatchDate: date })
      if (res.success) { toast.success(res.warning ? 'Taken up (' + res.warning + ')' : 'Taken up'); void load() }
      else toast.error(res.error ?? 'Failed to take up')
    }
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
      <SampleRequestView
        detail={detail}
        permissions={permissions}
        isPage
        onClose={() => setSendApproval(null)}
        onOpenProject={() => router.push('/deals/' + detail.dealId)}
        onPrint={() => window.print()}
        onOpenAction={handleAction}
        onSendApproval={(request) => setSendApproval(request)}
      />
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
      {dispatchOpen && detail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setDispatchOpen(false)}>
          <div className="w-full max-w-md bg-white rounded-xl border shadow-xl p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-semibold">Dispatch</h3>
            <div><label className="text-xs block">Docket number</label><Input value={dispatchInput.docketNo} onChange={(e) => setDispatchInput({ ...dispatchInput, docketNo: e.target.value })} className="mt-1" /></div>
            <div><label className="text-xs block">Courier name</label><Input value={dispatchInput.courierName} onChange={(e) => setDispatchInput({ ...dispatchInput, courierName: e.target.value })} className="mt-1" /></div>
            <div><label className="text-xs block">Transport mode</label><select value={dispatchInput.transportMode} onChange={(e) => setDispatchInput({ ...dispatchInput, transportMode: e.target.value })} className="mt-1 w-full rounded-md border p-2"><option>ROAD</option><option>AIR</option><option>RAIL</option><option>SELF</option></select></div>
            <div><label className="text-xs block">Dispatched date</label><Input type="date" value={dispatchInput.dispatchedAt} onChange={(e) => setDispatchInput({ ...dispatchInput, dispatchedAt: e.target.value })} className="mt-1" /></div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDispatchOpen(false)}>Cancel</Button>
              <Button onClick={submitDispatch}>Dispatch</Button>
            </div>
          </div>
        </div>
      )}
      {takeupOpen && detail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setTakeupOpen(false)}>
          <div className="w-full max-w-md bg-white rounded-xl border shadow-xl p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-semibold">Take up</h3>
            <p className="text-sm text-muted-foreground">Set the estimated dispatch date.</p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setTakeupOpen(false)}>Cancel</Button>
              <Button onClick={submitTakeup}>Take up</Button>
            </div>
          </div>
        </div>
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
