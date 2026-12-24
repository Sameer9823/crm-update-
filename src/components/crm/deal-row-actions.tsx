'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { toast } from 'sonner'
import { Eye, Edit, Mail, Plus, ArrowRight, UserPlus, Trash2, MoreHorizontal, Package, Badge, FileText, FileCode } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
  DropdownMenuPortal,
} from '@/components/ui/dropdown-menu'
import { Button } from '@/components/ui/button'
import { changeDealStageAction, deleteDealAction, changeDealSubStatusAction } from '@/app/deals/actions'
import { DEAL_PIPELINE_STAGES, getAllowedNextStages, getDefaultSubStatus } from '@/lib/deal-pipeline'
import { startTransition } from 'react'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { SampleRequestDialog } from '@/components/samples/sample-request-dialog'
import { DealSubStatusDialog } from '@/components/crm/deal-sub-status-dialog'
import { ViewRemarksDialog } from '@/components/crm/view-remarks-dialog'
import { MailComposerDialog } from '@/components/crm/mail-composer-dialog'
import { History, Mail as MailIcon } from 'lucide-react'
import { DEAL_SUB_STATUSES, DEAL_SUB_STATUS_LABELS, type DealSubStatus } from '@/lib/deal-sub-status'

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
  const [subStatusValue, setSubStatusValue] = useState<DealSubStatus>('REACHED')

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
      return
    }
    applyStage(stage)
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
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="h-8 w-8">
          <MoreHorizontal className="h-4 w-4" />
          <span className="sr-only">Actions</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem asChild>
          <Link href={`/deals/${deal.id}`} className="flex items-center gap-2 w-full">
            <Eye className="h-4 w-4" />
            View
          </Link>
        </DropdownMenuItem>
        {canEdit && (
          <DropdownMenuItem asChild>
            <Link href={`/deals/${deal.id}/edit`} className="flex items-center gap-2 w-full">
              <Edit className="h-4 w-4" />
              Edit
            </Link>
          </DropdownMenuItem>
        )}
        {deal.email && (
          <DropdownMenuItem asChild>
            <Link href={`mailto:${deal.email}`} className="flex items-center gap-2 w-full">
              <Mail className="h-4 w-4" />
              Email
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onClick={() => router.push(`/deals/${deal.id}/activities/new`)} className="flex items-center gap-2 w-full">
          <Plus className="h-4 w-4" />
          Add Activity
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => router.push(`/deals/${deal.id}/introduction`)} className="flex items-center gap-2 w-full">
          <Mail className="h-4 w-4" />
          {deal.stage === 'NEW' || deal.stage === 'INTRODUCTION' ? 'Introduction Mail' : 'Send Mail'}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => router.push(`/deals/${deal.id}/documents?kind=DOCUMENT`)} className="flex items-center gap-2 w-full">
          <FileText className="h-4 w-4" />
          Documents
          {(deal.documentCount ?? 0) > 0 && (
            <Badge className="ml-auto h-5 w-5 rounded-full text-[10px] flex items-center justify-center bg-[var(--color-primary)] text-white">
              {deal.documentCount}
            </Badge>
          )}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => router.push(`/deals/${deal.id}/documents?kind=SPECIFICATION`)} className="flex items-center gap-2 w-full">
          <FileCode className="h-4 w-4" />
          Specifications
          {(deal.specificationCount ?? 0) > 0 && (
            <Badge className="ml-auto h-5 w-5 rounded-full text-[10px] flex items-center justify-center bg-[var(--color-primary)] text-white">
              {deal.specificationCount}
            </Badge>
          )}
        </DropdownMenuItem>
        {!isClosedStage && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setSampleDialogOpen(true)} className="flex items-center gap-2 w-full">
              <Package className="h-4 w-4" />
              Sample Request
              {(deal.sampleRequestCount ?? 0) > 0 && (
                <Badge className="ml-auto h-5 w-5 rounded-full text-[10px] flex items-center justify-center bg-[var(--color-primary)] text-white">
                  {deal.sampleRequestCount}
                </Badge>
    )}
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
            </DropdownMenuItem>
          </>
        )}
        {deal.stage === 'IN_PROCESS' && (
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <ArrowRight className="h-4 w-4" />
              Change Sub-status
            </DropdownMenuSubTrigger>
            <DropdownMenuPortal>
              <DropdownMenuSubContent>
                {DEAL_SUB_STATUSES.map((s) => (
                  <DropdownMenuItem
                    key={s}
                    onClick={() => {
                      if (s === 'REACHED' || s === 'TRIALS_ON') {
                        void (async () => {
                          const res = await changeDealSubStatusAction({ dealId: deal.id, subStatus: s })
                          if (!res.success) toast.error(res.error ?? 'Failed')
                          else router.refresh()
                        })()
                      } else {
                        setSubStatusValue(s)
                        setSubStatusDialogOpen(true)
                      }
                    }}
                  >
                    <span className="text-[var(--color-text-main)]">{DEAL_SUB_STATUS_LABELS[s]}</span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuPortal>
          </DropdownMenuSub>
        )}
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <ArrowRight className="h-4 w-4" />
            Change Stage
          </DropdownMenuSubTrigger>
          <DropdownMenuPortal>
            <DropdownMenuSubContent>
              {DEAL_PIPELINE_STAGES.filter((s) => getAllowedNextStages(deal.stage as never).includes(s.id as never)).map((stage) => (
                <DropdownMenuItem key={stage.id} onClick={() => handleStageChange(stage.id)}>
                  <span className="text-[var(--color-text-main)]">{stage.label}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuPortal>
        </DropdownMenuSub>
        {canReassign && (
          <DropdownMenuItem onClick={() => router.push(`/deals/${deal.id}/reassign`)} className="flex items-center gap-2 w-full">
            <UserPlus className="h-4 w-4" />
            Reassign
          </DropdownMenuItem>
        )}
        {canDelete && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setConfirmOpen(true)} className="flex items-center gap-2 w-full text-[var(--color-danger)]">
              <Trash2 className="h-4 w-4" />
              Delete
            </DropdownMenuItem>
          </>
        )}

        </DropdownMenuContent>
    </DropdownMenu>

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
