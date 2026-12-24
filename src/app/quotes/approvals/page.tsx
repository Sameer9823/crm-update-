'use client'

import { useEffect, useState } from 'react'
import { MainLayout } from '@/components/layout'
import { PageHeader } from '@/components/crm/page-header'
import { Button } from '@/components/ui/button'
import { getQuotationsPageAction, getQuotationStatusCountsAction, approveQuotationAction, rejectQuotationAction } from '@/app/quotes/actions'
import { toast } from 'sonner'

const TABS: { id: string; label: string }[] = [
  { id: 'REQUESTED', label: 'Requested' },
  { id: 'REJECTED', label: 'Rejected' },
  { id: 'APPROVED', label: 'Approved' },
]

export default function ApprovalsPage() {
  const [activeTab, setActiveTab] = useState<string>('REQUESTED')
  const [counts, setCounts] = useState<any>({})
  const [quotations, setQuotations] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [rejectDialog, setRejectDialog] = useState<{ id: string; reason: string } | null>(null)

  useEffect(() => {
    load()
  }, [activeTab])

  async function load() {
    setLoading(true)
    try {
      const [result, cnt] = await Promise.all([
        getQuotationsPageAction({ status: activeTab as any, page: 1, pageSize: 50 }),
        getQuotationStatusCountsAction({ status: activeTab as any }),
      ])
      setQuotations(result.quotations)
      setCounts(cnt)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to load')
    } finally {
      setLoading(false)
    }
  }

  async function handleApprove(id: string) {
    try {
      const res = await approveQuotationAction(id)
      if (res.success) { toast.success('Approved'); load() }
      else toast.error(res.error ?? 'Failed to approve')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to approve')
    }
  }

  function openReject(id: string) {
    setRejectDialog({ id, reason: '' })
  }

  async function handleReject() {
    if (!rejectDialog) return
    try {
      const res = await rejectQuotationAction(rejectDialog.id, rejectDialog.reason)
      if (res.success) { toast.success('Rejected'); setRejectDialog(null); load() }
      else toast.error(res.error ?? 'Failed to reject')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to reject')
    }
  }

  return (
    <MainLayout>
      <div className="space-y-6">
        <PageHeader title="Quote Approvals" subtitle="Review and decide on quotation approval requests." />
        <div className="flex gap-1 overflow-x-auto pb-1 border-b border-[var(--color-border)] mb-4">
          {TABS.map((tab) => (
            <Button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              variant={activeTab === tab.id ? 'default' : 'ghost'}
              size="sm"
              className="whitespace-nowrap"
            >
              {tab.label} {counts[tab.id] && counts[tab.id] > 0 && (
                <span className="ml-2 text-[10px] rounded-full bg-[var(--color-primary)] text-white px-1.5 py-0.5">
                  {counts[tab.id]}
                </span>
              )}
            </Button>
          ))}
        </div>
        {loading ? (
          <p className="text-sm text-[var(--color-text-muted)]">Loading…</p>
        ) : quotations.length === 0 ? (
          <p className="text-sm text-[var(--color-text-muted)]">No quotations in this tab.</p>
        ) : (
          <table className="w-full text-sm border border-[var(--color-border)]">
            <thead>
              <tr className="bg-[var(--color-muted)]">
                <th className="text-left p-2 border-b">ID</th>
                <th className="text-left p-2 border-b">Customer</th>
                <th className="text-left p-2 border-b">Salesperson</th>
                <th className="text-right p-2 border-b">Value</th>
                <th className="text-left p-2 border-b">Quote Date</th>
                <th className="text-center p-2 border-b">Actions</th>
              </tr>
            </thead>
            <tbody>
              {quotations.map((q) => (
                <tr key={q.id} className="border-b">
                  <td className="p-2 font-mono text-[var(--color-text-muted)]">{q.quotationNumber}</td>
                  <td className="p-2">{q.customerName}</td>
                  <td className="p-2 text-[var(--color-text-muted)]">{q.salespersonName}</td>
                  <td className="text-right p-2">{Number(q.totalAmount ?? 0).toLocaleString()}</td>
                  <td className="p-2 text-[var(--color-text-muted)]">{new Date(q.quotationDate).toLocaleDateString()}</td>
                  <td className="p-2 text-center">
                    {activeTab === 'REQUESTED' && (
                      <>
                        <Button size="sm" onClick={() => handleApprove(q.id)}>Approve</Button>
                        <Button size="sm" variant="outline" onClick={() => openReject(q.id)}>Reject</Button>
                      </>
                    )}
                    {activeTab !== 'REQUESTED' && (
                      <Button size="sm" asChild className="gap-1"><a href={`/quotes/${q.id}`}>View</a></Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {rejectDialog && (
          <div className="fixed inset-0 z-50 flex items-center justify-center">
            <div className="fixed inset-0 bg-black/40" onClick={() => setRejectDialog(null)} />
            <div className="bg-[var(--color-bg-card)] p-6 rounded-lg shadow-xl w-[400px] border border-[var(--color-border)]">
              <h3 className="text-lg font-semibold mb-2">Reject Quotation</h3>
              <p className="text-sm text-[var(--color-text-muted)] mb-4">Reason is required.</p>
              <input
                className="w-full border border-[var(--color-border)] rounded p-2 mb-4 text-sm"
                value={rejectDialog.reason}
                onChange={(e) => { rejectDialog.reason = e.target.value }}
                placeholder="Rejection reason"
              />
              <div className="flex justify-end gap-2">
                <Button variant="ghost" size="sm" onClick={() => setRejectDialog(null)}>Cancel</Button>
                <Button size="sm" onClick={handleReject} disabled={!rejectDialog.reason.trim()}>Reject</Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </MainLayout>
  )
}
