'use client'

import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { MainLayout } from '@/components/layout'
import { SampleRequestForm } from '@/components/samples/sample-request-form'
import { getSampleRequestAction, getSampleRequestPrefillAction } from '@/app/samples/actions'
import { toast } from 'sonner'

export default function SampleRequestDetailPage() {
  const params = useParams<{ id: string }>()
  const router = useRouter()
  const id = params?.id ?? ''
  const [detail, setDetail] = useState<any>(null)
  const [prefill, setPrefill] = useState<any>(null)
  const [editing, setEditing] = useState(false)

  const load = async () => {
    const r = await getSampleRequestAction(id)
    if (r.success) setDetail(r.data)
    else toast.error(r.error ?? 'Failed to load')
  }

  useEffect(() => { load() }, [id])

  if (!detail) return <div className="p-6 text-sm text-muted-foreground">Loading...</div>

  return (
    <MainLayout>
      <div className="p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-semibold">Sample Request #{detail.number}</h1>
          <div className="flex gap-2">
            <button className="px-3 py-2 rounded border text-sm" onClick={() => router.push(`/deals/${detail.dealId}`)}>Open project</button>
            <button className="px-3 py-2 rounded border text-sm" onClick={() => window.print()}>Print</button>
            <button className="px-3 py-2 rounded border text-sm" onClick={() => router.push('/samples')}>Back</button>
            {['REQUESTED', 'PENDING_APPROVAL'].includes(detail.status) && (
              <button className="px-3 py-2 rounded bg-[var(--color-primary)] text-white text-sm" onClick={() => setEditing(true)}>Edit</button>
            )}
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
          <div><div className="text-xs text-muted-foreground">Customer name</div><div>{detail.customerName}</div></div>
          <div><div className="text-xs text-muted-foreground">Location</div><div>{detail.customerLocation ?? '-'}</div></div>
          <div><div className="text-xs text-muted-foreground">Sales person</div><div>{detail.requestedBy?.name ?? '-'}</div></div>
          <div><div className="text-xs text-muted-foreground">Contact person</div><div>{detail.contactName ?? '-'}</div></div>
          <div><div className="text-xs text-muted-foreground">Requested date</div><div>{detail.requestedDate ? new Date(detail.requestedDate).toLocaleDateString() : '-'}</div></div>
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
              onSuccess={() => { setEditing(false); load() }}
              onClose={() => setEditing(false)}
            />
          </div>
        </div>
      )}
    </MainLayout>
  )
}