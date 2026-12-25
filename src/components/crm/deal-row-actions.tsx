'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { toast } from 'sonner'
import {
  Eye,
  Edit,
  Mail,
  Plus,
  ArrowRight,
  UserPlus,
  Trash2,
  FileText,
  FileCode,
  Package,
  ChevronDown,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { changeDealStageAction, deleteDealAction, changeDealSubStatusAction } from '@/app/deals/actions'
import { DEAL_PIPELINE_STAGES, getAllowedNextStages, getDefaultSubStatus } from '@/lib/deal-pipeline'
import { DEAL_SUB_STATUSES, DEAL_SUB_STATUS_LABELS } from '@/lib/deal-sub-status'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { SampleRequestDialog } from '@/components/samples/sample-request-dialog'
import { DealSubStatusDialog } from '@/components/crm/deal-sub-status-dialog'
import { ViewRemarksDialog } from '@/components/crm/view-remarks-dialog'
import { MailComposerDialog } from '@/components/crm/mail-composer-dialog'
import { History, Mail as MailIcon } from 'lucide-react'

interface DealRowActionsProps {
  deal: {
    id: string
    name: string
    stage: string
    email?: string
    ownerId?: string
    inProcessSubStatus?: string | null
    sampleRequestCount?: number
    documentCount?: number
    specificationCount?: number
  }
  canEdit?: boolean
  canDelete?: boolean
  canReassign?: boolean
  onStageChange?: (dealId: string, stage: string, subStatus?: string, reason?: string) => Promise<{ success: boolean; error?: string } | void>
  onDelete?: (dealId: string) => Promise<{ success: boolean; error?: string } | void>
}

export function DealRowActions({
  deal,
  canEdit = true,
  canDelete = true,
  canReassign = true,
  onStageChange,
  onDelete,
}: DealRowActionsProps) {
  const router = useRouter()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [sampleDialogOpen, setSampleDialogOpen] = useState(false)
  const [reasonStage, setReasonStage] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const [viewRemarksOpen, setViewRemarksOpen] = useState(false)
  const [mailOpen, setMailOpen] = useState(false)
  const [mailHistoryId, setMailHistoryId] = useState<string | null>(null)
  const [mailSubStatus, setMailSubStatus] = useState<string>('PENDING')
  const [mailRemark, setMailRemark] = useState<string | null>(null)
  const [subStatusDialogOpen, setSubStatusDialogOpen] = useState(false)
  const [subStatusValue, setSubStatusValue] = useState<import('@/lib/deal-sub-status').DealSubStatus>('REACHED')
  const [stageSheetOpen, setStageSheetOpen] = useState(false)

  const handleDelete = async () => {
    try {
      if (onDelete) {
        await onDelete(deal.id)
      } else {
        const result = await deleteDealAction(deal.id)
        if (result.success) router.refresh()
        else toast.error(result.error ?? 'Failed to delete deal')
      }
      setConfirmOpen(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete deal')
    }
  }

  const applyStage = async (stage: string, lostReason?: string, rejectedReason?: string) => {
    const reason = stage === 'LOST' ? lostReason : stage === 'REJECTED' ? rejectedReason : undefined
    const subStatus = stage === 'IN_PROCESS' ? getDefaultSubStatus() : undefined
    try {
      if (onStageChange) {
        const result = await onStageChange(deal.id, stage, subStatus, reason)
        if (result && result.success === false) toast.error(result.error ?? 'Could not change stage')
        else router.refresh()
      } else {
        const result = await changeDealStageAction({ dealId: deal.id, stage: stage as never, subStatus, reason })
        if (!result.success) toast.error(result.error ?? 'Could not change stage')
        else router.refresh()
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not change stage')
    }
  }

  const handleStageChange = (stage: string) => {
    if (stage === 'LOST' || stage === 'REJECTED') {
      setReasonStage(stage)
      setReason('')
      setStageSheetOpen(false)
      return
    }
    applyStage(stage)
    setStageSheetOpen(false)
  }

  const confirmReason = () => {
    if (!reasonStage) return
    if (reasonStage === 'LOST' && !reason.trim()) { toast.error('Reason is required for LOST'); return }
    if (reasonStage === 'REJECTED' && !reason.trim()) { toast.error('Reason is required for REJECTED'); return }
    applyStage(reasonStage, reasonStage === 'LOST' ? reason : undefined, reasonStage === 'REJECTED' ? reason : undefined)
    setReasonStage(null)
    setReason('')
  }

  const isClosedStage = ['WON', 'LOST', 'REJECTED'].includes(deal.stage)

  const allowedNextStages = DEAL_PIPELINE_STAGES.filter((s) =>
    getAllowedNextStages(deal.stage as never).includes(s.id as never),
  )

  return (
    <>
    {deal.stage === 'IN_PROCESS' && (
      <div className="flex items-center gap-1">
        <button type="button" title="View remarks" onClick={() => setViewRemarksOpen(true)} className="p-1 text-[var(--color-text-muted)] hover:text-[var(--color-text-main)]">
          <History className="h-4 w-4" />
        </button>
        <button
          type="button"
          title="Mail manager"
          onClick={async () => {
            const { getDealSubStatusHistoryAction } = await import('@/app/deals/actions')
            const res = await getDealSubStatusHistoryAction(deal.id)
            const issue = (res.history ?? []).find((h: any) => ['PENDING','TECHNICAL_ISSUE','COMMERCIAL_ISSUE','HOLD'].includes(h.subStatus))
            if (!issue) { toast.error('Add a remark first'); return }
            setMailHistoryId(issue.id)
            setMailSubStatus(issue.subStatus)
            setMailRemark(issue.remark)
            setMailOpen(true)
          }}
          className="p-1 text-[var(--color-text-muted)] hover:text-[var(--color-text-main)]"
        >
          <MailIcon className="h-4 w-4" />
        </button>
      </div>
    )}
    <div className="flex items-center gap-1">
      <Link href={`/deals/${deal.id}`} className="p-1 text-[var(--color-text-muted)] hover:text-[var(--color-text-main)] rounded" title="View">
        <Eye className="h-4 w-4" />
      </Link>
      {canEdit && (
        <Link href={`/deals/${deal.id}/edit`} className="p-1 text-[var(--color-text-muted)] hover:text-[var(--color-text-main)] rounded" title="Edit">
          <Edit className="h-4 w-4" />
        </Link>
      )}
      {deal.email && (
        <a href={`mailto:${deal.email}`} className="p-1 text-[var(--color-text-muted)] hover:text-[var(--color-text-main)] rounded" title="Email">
          <Mail className="h-4 w-4" />
        </a>
      )}
      <button
        type="button"
        title="Add Activity"
        onClick={() => router.push(`/deals/${deal.id}/activities/new`)}
        className="p-1 text-[var(--color-text-muted)] hover:text-[var(--color-text-main)] rounded"
      >
        <Plus className="h-4 w-4" />
      </button>
      {!isClosedStage && (
        <Link href={`/quotes/new?dealId=${deal.id}`} className="p-1 text-[var(--color-text-muted)] hover:text-[var(--color-text-main)] rounded" title="Create Quotation">
          <FileText className="h-4 w-4" />
        </Link>
      )}
      <Sheet open={stageSheetOpen} onOpenChange={setStageSheetOpen}>
        <SheetTrigger asChild>
          <button type="button" title="Change Stage" className="p-1 text-[var(--color-text-muted)] hover:text-[var(--color-text-main)] rounded">
            <ChevronDown className="h-4 w-4" />
          </button>
        </SheetTrigger>
        <SheetContent side="bottom" className="p-3">
          <SheetHeader>
            <SheetTitle>Change Stage</SheetTitle>
          </SheetHeader>
          <div className="mt-3 flex flex-col gap-1">
            {allowedNextStages.map((stage) => (
              <button
                key={stage.id}
                onClick={() => handleStageChange(stage.id)}
                className="w-full text-left px-3 py-2 text-sm rounded hover:bg-[var(--color-muted)] text-[var(--color-text-main)]"
              >
                {stage.label}
              </button>
            ))}
          </div>
        </SheetContent>
      </Sheet>
      {canDelete && (
        <button
          type="button"
          title="Delete"
          onClick={() => setConfirmOpen(true)}
          className="p-1 text-[var(--color-danger)] hover:bg-[var(--color-danger)]/10 rounded"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      )}
    </div>

    {sampleDialogOpen && deal && !isClosedStage && (
      <SampleRequestDialog
        open={sampleDialogOpen}
        onOpenChange={setSampleDialogOpen}
        dealId={deal.id}
        onSuccess={() => router.refresh()}
      />
    )}

    {subStatusDialogOpen && (
      <DealSubStatusDialog
        open={subStatusDialogOpen}
        onOpenChange={setSubStatusDialogOpen}
        dealId={deal.id}
        current={subStatusValue}
        onDone={() => router.refresh()}
      />
    )}

    <ConfirmDialog
      open={confirmOpen}
      onOpenChange={setConfirmOpen}
      title={`Delete "${deal.name}"?`}
      description="This action cannot be undone. All related data will be permanently removed."
      confirmLabel="Delete"
      onConfirm={handleDelete}
    />

    <Dialog open={!!reasonStage} onOpenChange={(open) => { if (!open) setReasonStage(null) }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{reasonStage === 'LOST' ? 'Lost reason' : 'Rejected reason'}</DialogTitle>
        </DialogHeader>
        <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} placeholder="Reason is required" />
        <div className="flex justify-end gap-2 mt-2">
          <button className="px-3 py-2 rounded border text-sm" onClick={() => setReasonStage(null)}>Cancel</button>
          <button className="px-3 py-2 rounded bg-[var(--color-primary)] text-white text-sm" onClick={confirmReason}>Confirm</button>
        </div>
      </DialogContent>
    </Dialog>
    {viewRemarksOpen && (
      <ViewRemarksDialog
        open={viewRemarksOpen}
        onOpenChange={setViewRemarksOpen}
        dealId={deal.id}
        onMail={(hid, ss, rem) => {
          setMailHistoryId(hid)
          setMailSubStatus(ss)
          setMailRemark(rem)
          setMailOpen(true)
        }}
      />
    )}
    {mailOpen && mailHistoryId && (
      <MailComposerDialog
        open={mailOpen}
        onOpenChange={setMailOpen}
        dealId={deal.id}
        historyId={mailHistoryId}
        subStatus={mailSubStatus}
        remark={mailRemark}
        dealName={deal.name}
        customer={deal.name}
        contact=""
        salesPerson=""
        onSent={() => setViewRemarksOpen(true)}
      />
    )}
  </>
  )
}
