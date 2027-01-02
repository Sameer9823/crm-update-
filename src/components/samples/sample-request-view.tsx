'use client'

import { formatAddress } from '@/lib/address'
import { getSampleRequestDisplayId } from '@/lib/sample-request'
import { format } from 'date-fns'
import { useRouter } from 'next/navigation'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Mail, CalendarDays, Pencil } from 'lucide-react'

interface SampleRequestViewProps {
  detail: any
  permissions: string[]
  isPage?: boolean
  onClose?: () => void
  onOpenProject?: () => void
  onPrint?: () => void
  onOpenAction?: (action: { id: string; type: string; request?: any }) => void
  onSendApproval?: (request: any) => void
  onDispatchResend?: () => void
}

export function SampleRequestView({
  detail,
  permissions,
  isPage = false,
  onClose,
  onOpenProject,
  onPrint,
  onOpenAction,
  onSendApproval,
  onDispatchResend,
}: SampleRequestViewProps) {
  const canManage = permissions.includes('samples.manage') || permissions.includes('samples.update')
  const router = useRouter()

  const canSend = detail
    && (detail.status === 'PENDING_APPROVAL' || detail.status === 'REQUESTED' || detail.status === 'APPROVED')
    && !detail.approvalDecisionAt
    && (permissions.includes('samples.manage') || permissions.includes('samples.update') || permissions.includes('samples.create'))

  const dispatchDue = detail.status === 'TEAM_IN_PROCESS' && canManage
  const dispatchMailFailed = Boolean(detail.dispatchMailFailed)

  const headerActions = (
    <div className="flex flex-wrap gap-2">
      {onOpenProject && detail && (
        <Button variant="outline" onClick={() => onOpenProject()}>Open project</Button>
      )}
      {canSend && detail && (
        <Button onClick={() => onSendApproval && onSendApproval(detail)}>
          <Mail className="mr-2 h-4 w-4" />
          {detail.approvalSentAt ? 'Resend approval mail' : 'Send for approval'}
        </Button>
      )}
      {['REQUESTED', 'APPROVED', 'PENDING_APPROVAL'].includes(detail.status) && (
        <Button variant="outline" onClick={() => onOpenAction && onOpenAction({ id: detail.id, type: 'edit' })}><Pencil className="mr-2 h-4 w-4" /> Edit</Button>
      )}
      {detail.status === 'TEAM_IN_PROCESS' && (
        <Button variant="outline" onClick={() => onOpenAction && onOpenAction({ id: detail.id, type: 'change-date', request: detail })}>
          <CalendarDays className="mr-2 h-4 w-4" />
          {detail.estimatedDispatchDate ? 'Change date' : 'Add date'}
        </Button>
      )}
      {!isPage && <Button variant="outline" onClick={onClose}>Close</Button>}
      {isPage && <Button variant="outline" onClick={() => router.push('/samples')}>Back</Button>}
      <Button variant="outline" onClick={onPrint}>Print</Button>
    </div>
  )

  const card = (title: string, rows: Array<{ label: string; value: React.ReactNode; span?: boolean }>) => (
    <div className="rounded-xl border border-[#E3D9C9] bg-white p-4 text-[#2B2118] shadow-sm">
      <h3 className="text-xs font-semibold text-[#5A3420] uppercase tracking-wider mb-3">{title}</h3>
      <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        {rows.map((row, i) => (
          <div key={i} className={row.span ? 'col-span-2' : ''}>
            <div className="text-[10px] text-muted-foreground uppercase tracking-wider">{row.label}</div>
            <div className="whitespace-pre-line break-words">{row.value}</div>
          </div>
        ))}
      </div>
    </div>
  )

  const cards = (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      {card('Customer', [
        { label: 'Name', value: detail.customerName },
        { label: 'Contact', value: detail.contactName ?? '-' },
        { label: 'Address', value: <div className="whitespace-pre-line">{formatAddress(detail.company) || 'Address not added'}</div>, span: true },
      ])}
      {card('Request', [
        { label: 'Sales person', value: detail.requestedBy?.name ?? '-' },
        { label: 'Created by', value: detail.requestedBy?.name ?? '-' },
        { label: 'Requested', value: detail.requestedDate ? format(new Date(detail.requestedDate), 'dd/MM/yyyy') : '-' },
        { label: 'Validity', value: detail.validityDate ? format(new Date(detail.validityDate), 'dd/MM/yyyy') : '-' },
        { label: 'Expected delivery', value: detail.expectedDeliveryDate ? format(new Date(detail.expectedDeliveryDate), 'dd/MM/yyyy') : '-' },
      ])}
      {card('Dispatch', [
        { label: 'Est. dispatch', value: detail.estimatedDispatchDate ? format(new Date(detail.estimatedDispatchDate), 'dd/MM/yyyy') : 'Not set' },
        { label: 'Dispatched at', value: detail.dispatchedAt ? format(new Date(detail.dispatchedAt), 'dd/MM/yyyy HH:mm') : '-' },
        { label: 'Courier', value: detail.courierName ?? '-' },
        { label: 'Docket number', value: detail.docketNo ?? '-' },
        { label: 'Transport mode', value: detail.transportMode ?? '-' },
      ])}
    </div>
  )

  const itemsTable = (
    <table className="w-full text-sm border border-[#E7DED2]">
      <thead className="bg-[#5A3420]">
        <tr>
          <th className="p-2 text-left text-[#FFFFFF] text-[10px] uppercase">SNo</th>
          <th className="p-2 text-left text-[#FFFFFF] text-[10px] uppercase">Product</th>
          <th className="p-2 text-left text-[#FFFFFF] text-[10px] uppercase">Quantity</th>
          <th className="p-2 text-left text-[#FFFFFF] text-[10px] uppercase">UOM</th>
          <th className="p-2 text-left text-[#FFFFFF] text-[10px] uppercase">Batches</th>
          <th className="p-2 text-right text-[#FFFFFF] text-[10px] uppercase">Price</th>
          <th className="p-2 text-right text-[#FFFFFF] text-[10px] uppercase">Amount</th>
        </tr>
      </thead>
      <tbody>
        {detail.items?.map((item: any, index: number) => (
          <tr key={item.id} className="border-b border-[#E7DED2]">
            <td className="p-2">{index + 1}</td>
            <td className="p-2">{item.productName}</td>
            <td className="p-2">{item.quantity}</td>
            <td className="p-2">{item.uom}</td>
            <td className="p-2">{item.batchCount}</td>
            <td className="p-2 text-right">{item.price ?? '-'}</td>
            <td className="p-2 text-right">{item.amount ?? '-'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )

  const footerButtons = (
    <div className="shrink-0 p-4 border-t flex flex-wrap justify-end gap-2 bg-[#5A3420]/5">
      {detail && !['REACHED', 'REJECTED', 'CANCELLED'].includes(detail.status) && (
        <>
          { (detail.status === 'REQUESTED' || detail.status === 'APPROVED') && canManage && (
            <Button onClick={() => onOpenAction && onOpenAction({ id: detail.id, type: 'takeup' })}>Take up</Button>
          )}
          {detail.status === 'TEAM_IN_PROCESS' && canManage && (
            <Button variant="outline" onClick={() => onOpenAction && onOpenAction({ id: detail.id, type: 'change-date', request: detail })}>
              <CalendarDays className="mr-2 h-4 w-4" />
              {detail.estimatedDispatchDate ? 'Change date' : 'Add date'}
            </Button>
          )}
          {detail.status === 'TEAM_IN_PROCESS' && canManage && (
            <Button onClick={() => onOpenAction && onOpenAction({ id: detail.id, type: 'dispatch', request: detail })}>Dispatch</Button>
          )}
          {detail.status === 'DISPATCHED' && canManage && (
            <Button onClick={() => onOpenAction && onOpenAction({ id: detail.id, type: 'reached' })}>Mark reached</Button>
          )}
          {['REQUESTED', 'PENDING_APPROVAL', 'TEAM_IN_PROCESS'].includes(detail.status) && canManage && (
            <Button variant="destructive" onClick={() => onOpenAction && onOpenAction({ id: detail.id, type: 'reject' })}>Reject</Button>
          )}
          {['REQUESTED', 'PENDING_APPROVAL', 'TEAM_IN_PROCESS'].includes(detail.status) && canManage && (
            <Button variant="outline" onClick={() => onOpenAction && onOpenAction({ id: detail.id, type: 'cancel' })}>Cancel</Button>
          )}
        </>
      )}
    </div>
  )

  return (
    <div className="flex flex-col h-full max-h-[90vh]">
      <div className="shrink-0 p-6 border-b flex items-start justify-between gap-2">
        <div className="flex items-start gap-3">
          <img src="/KAWMANLOGO.png" alt="Kawman ExAct" className="h-12 w-[200px] shrink-0 object-contain" />
          <div>
            <div className="text-xs text-muted-foreground uppercase tracking-wider">Sample Outward Process</div>
            <h2 className="text-xl font-semibold">Sample Request #{getSampleRequestDisplayId(detail.number)}</h2>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <Badge variant={detail.status === 'APPROVED' ? 'success' : detail.status === 'PENDING_APPROVAL' ? 'warning' : detail.status === 'REQUESTED' ? 'info' : 'neutral'}>
                {detail.status === 'APPROVED' ? 'Approved' : detail.status.replace(/_/g, ' ')}
              </Badge>
              <span className="text-xs text-muted-foreground">
                {detail.approvalSentAt ? 'Sent to manager' : 'Not sent'}
              </span>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="text-xs text-muted-foreground">
            Project ID: {detail.deal?.projectId != null ? `PRJ-${String(detail.deal.projectId).padStart(6, '0')}` : '—'}
          </div>
          {headerActions}
        </div>
      </div>
      <div className="shrink-0 px-6 py-2 border-b bg-[#F5F1EA]/50 text-[10px] text-muted-foreground flex items-center gap-3">
        {detail.approvalSentAt
          ? `Approval mail sent to ${detail.managerEmail ?? 'the manager'} on ${format(new Date(detail.approvalSentAt), 'dd/MM/yyyy HH:mm')}`
          : 'No approval mail has been sent'}
        {detail.approvalTokenExpiresAt && !detail.approvalDecisionAt && `· expires ${format(new Date(detail.approvalTokenExpiresAt), 'dd/MM/yyyy HH:mm')}`}
      </div>
      <div className="flex-1 overflow-y-auto p-6 space-y-5">
        {cards}
        {detail && (
          <>
            <div className="text-xs font-semibold text-[#5A3420] uppercase tracking-wider mb-2">Items</div>
            {itemsTable}
            {detail.instructions && (
              <div>
                <div className="text-xs font-semibold text-[#5A3420] uppercase tracking-wider mb-1">Instructions</div>
                <p className="whitespace-pre-line text-sm">{detail.instructions}</p>
              </div>
            )}
            {detail.deliveryAddress && (
              <div>
                <div className="text-xs font-semibold text-[#5A3420] uppercase tracking-wider mb-1">Delivery address</div>
                <p className="whitespace-pre-line text-sm">{detail.deliveryAddress}</p>
              </div>
            )}
          </>
        )}
      </div>
      {footerButtons}
    </div>
  )
}
