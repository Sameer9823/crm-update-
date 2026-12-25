'use client'

import { useEffect, useState } from 'react'
import { MainLayout } from '@/components/layout'
import { PageHeader } from '@/components/crm/page-header'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { getQuotationsPageAction, getQuotationStatusCountsAction, approveQuotationAction, rejectQuotationAction, sendForApprovalAction } from '@/app/quotes/actions'
import { SendApprovalDialog } from '@/components/quotes/send-approval-dialog'
import { QuotationViewDialog } from '@/components/quotes/quotation-view-dialog'
import { Mail, Check, X } from 'lucide-react'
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
  const [sendDialog, setSendDialog] = useState<{ id: string; number: string; customer: string } | null>(null)
  const [viewDialog, setViewDialog] = useState<string | null>(null)
  const [rejectDialog, setRejectDialog] = useState<{ id: string; number: string } | null>(null)
  const [rejectReason, setRejectReason] = useState('')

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

  function openSend(id: string, number: string, customer: string) {
    setSendDialog({ id, number, customer })
  }

  async function handleSent() {
    if (!sendDialog) return
    load()
  }

  function openReject(id: string, number: string) {
    setRejectDialog({ id, number })
    setRejectReason('')
  }

  async function handleApprove(id: string) {
    const res = await approveQuotationAction(id)
    if (res.success) {
      toast.success('Quotation approved — project moved to APPROVED')
      load()
    } else {
      toast.error(res.error ?? 'Failed to approve quotation')
    }
  }

  async function handleReject() {
    if (!rejectDialog) return
    const res = await rejectQuotationAction(rejectDialog.id, rejectReason)
    if (res.success) {
      toast.success('Quotation rejected')
      setRejectDialog(null)
      setRejectReason('')
      load()
    } else {
      toast.error(res.error ?? 'Failed to reject quotation')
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
                      <Button size="sm" variant="ghost" onClick={() => openSend(q.id, q.quotationNumber, q.customerName)} title="Send for approval">
                        <Mail className="h-3.5 w-3.5" />
                      </Button>
                      <Button size="sm" onClick={() => handleApprove(q.id)} title="Approve quotation">
                        <Check className="h-3.5 w-3.5" />
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => openReject(q.id, q.quotationNumber)} title="Reject quotation">
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </>
                  )}
                  {activeTab === 'APPROVED' && (
                    <Button size="sm" onClick={() => setViewDialog(q.id)}>View</Button>
                  )}
                  {activeTab === 'REJECTED' && (
                    <>
                      <Button size="sm" onClick={() => setViewDialog(q.id)}>View</Button>
                      {q.rejectedReason && (
                        <span className="ml-2 text-xs text-[var(--color-text-muted)]">Reason: {q.rejectedReason}</span>
                      )}
                    </>
                  )}
                  {q.approvalSentAt && activeTab === 'REQUESTED' && <span className="ml-2 text-xs text-[var(--color-text-muted)]">Sent to manager</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {sendDialog && (
          <SendApprovalDialog
            open
            onOpenChange={(open) => { if (!open) setSendDialog(null) }}
            quotationId={sendDialog.id}
            quotationNumber={sendDialog.number}
            customerName={sendDialog.customer}
            onSent={handleSent}
          />
        )}
        {viewDialog && (
          <QuotationViewDialog
            open
            onOpenChange={(open) => { if (!open) setViewDialog(null) }}
            quotationId={viewDialog}
          />
        )}
        {rejectDialog && (
          <Dialog open onOpenChange={(open) => { if (!open) setRejectDialog(null) }}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Reject {rejectDialog.number}</DialogTitle>
              </DialogHeader>
              <Textarea
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                rows={3}
                placeholder="Rejection reason is required"
                className="mb-4"
              />
              <DialogFooter>
                <Button onClick={() => setRejectDialog(null)} variant="outline" size="sm">
                  Cancel
                </Button>
                <Button onClick={handleReject} disabled={!rejectReason.trim()} size="sm">
                  Reject
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )}
      </div>
    </MainLayout>
  )
}
