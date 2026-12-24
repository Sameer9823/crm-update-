'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Eye, Edit, Mail, Plus, ArrowRight, UserPlus, Trash2, MoreHorizontal, Package, Badge, FileText, FileCode } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu'
import { Button } from '@/components/ui/button'
import { updateDealStageAction, deleteDealAction } from '@/app/deals/actions'
import { DEAL_PIPELINE_STAGES } from '@/lib/deal-pipeline'
import { useRouter } from 'next/navigation'
import { startTransition } from 'react'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'

interface DealRowActionsProps {
  deal: {
    id: string
    name: string
    stage: string
    email?: string
    ownerId?: string
    sampleRequestCount?: number
    documentCount?: number
    specificationCount?: number
  }
  canEdit?: boolean
  canDelete?: boolean
  canReassign?: boolean
  onStageChange?: (dealId: string, stage: string) => Promise<void>
  onDelete?: (dealId: string) => Promise<void>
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
  const [stageChangeOpen, setStageChangeOpen] = useState(false)
  const [sampleDialogOpen, setSampleDialogOpen] = useState(false)

  const handleDelete = async () => {
    if (onDelete) {
      await onDelete(deal.id)
    } else {
      await deleteDealAction(deal.id)
      router.refresh()
    }
    setConfirmOpen(false)
  }

  const handleStageChange = async (stage: string) => {
    if (onStageChange) {
      await onStageChange(deal.id, stage)
    } else {
      await updateDealStageAction(deal.id, stage as never)
      router.refresh()
    }
    setStageChangeOpen(false)
  }

  const isClosedStage = ['WON', 'LOST', 'REJECTED'].includes(deal.stage)

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="h-8 w-8">
          <MoreHorizontal className="h-4 w-4" />
          <span className="sr-only">Actions</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem asChild>
          <Link href={`/deals/${deal.id}`} className="flex items-center gap-2 w-full" onClick={() => setStageChangeOpen(false)}>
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
            <DropdownMenuItem onClick={() => router.push(`/samples/new?deal=${deal.id}`)} className="flex items-center gap-2 w-full">
              <Package className="h-4 w-4" />
              Sample Request
              {(deal.sampleRequestCount ?? 0) > 0 && (
                <Badge className="ml-auto h-5 w-5 rounded-full text-[10px] flex items-center justify-center bg-[var(--color-primary)] text-white">
                  {deal.sampleRequestCount}
                </Badge>
              )}
            </DropdownMenuItem>
          </>
        )}
        <DropdownMenuItem onClick={() => setStageChangeOpen(true)} className="flex items-center gap-2 w-full">
          <ArrowRight className="h-4 w-4" />
          Change Stage
        </DropdownMenuItem>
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

        <ConfirmDialog
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          title={`Delete "${deal.name}"?`}
          description="This action cannot be undone. All related data will be permanently removed."
          confirmLabel="Delete"
          onConfirm={handleDelete}
        />

        {stageChangeOpen && (
          <div className="p-2">
            <p className="px-2 py-1.5 text-xs font-semibold text-[var(--color-text-muted)]">Move to stage</p>
            {DEAL_PIPELINE_STAGES.map((stage) => (
              <button
                key={stage.id}
                onClick={() => handleStageChange(stage.id)}
                className="w-full flex items-center gap-2 px-2 py-1.5 text-sm rounded-md hover:bg-[var(--color-bg-hover)] transition-colors"
                style={{ borderLeft: `3px solid ${stage.color}` }}
              >
                <span className="text-[var(--color-text-main)]">{stage.label}</span>
              </button>
            ))}
          </div>
        )}

        {sampleDialogOpen && (
          <div className="p-2 border-t border-[var(--color-border)]">
            <p className="px-2 py-1.5 text-xs font-semibold text-[var(--color-text-muted)]">Sample Request</p>
            <button
              onClick={() => { router.push(`/samples/new?deal=${deal.id}`); setSampleDialogOpen(false); }}
              className="w-full flex items-center gap-2 px-2 py-1.5 text-sm rounded-md hover:bg-[var(--color-bg-hover)] transition-colors"
            >
              <Plus className="h-4 w-4" />
              <span>Create New Request</span>
            </button>
            <a
              href={`/samples?deal=${deal.id}`}
              onClick={() => setSampleDialogOpen(false)}
              className="flex items-center gap-2 px-2 py-1.5 text-sm rounded-md hover:bg-[var(--color-bg-hover)] transition-colors w-full"
            >
              <Package className="h-4 w-4" />
              <span>View All Requests</span>
              {(deal.sampleRequestCount ?? 0) > 0 && (
                <Badge className="ml-auto h-5 w-5 rounded-full text-[10px] flex items-center justify-center bg-[var(--color-primary)] text-white">
                  {deal.sampleRequestCount}
                </Badge>
              )}
            </a>
          </div>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}