import type { SampleStatus } from '@/generated/prisma'
import type { RoleType } from '@/generated/prisma'

export interface SampleStatusTransitionRule {
  from: SampleStatus
  to: SampleStatus
  requiredPermissions: RoleType[]
  requiresReason: boolean
  requiresDispatchFields: boolean
}

export const SAMPLE_STATUS_TRANSITIONS: SampleStatusTransitionRule[] = [
  // From PENDING_APPROVAL. The mail decision is the normal path; ADMIN and
  // SUPER_ADMIN retain the existing override for operational corrections.
  { from: 'PENDING_APPROVAL', to: 'REJECTED', requiredPermissions: ['ADMIN', 'SUPER_ADMIN'], requiresReason: true, requiresDispatchFields: false },
  { from: 'PENDING_APPROVAL', to: 'CANCELLED', requiredPermissions: ['ADMIN', 'SUPER_ADMIN'], requiresReason: true, requiresDispatchFields: false },
  { from: 'PENDING_APPROVAL', to: 'TEAM_IN_PROCESS', requiredPermissions: ['ADMIN', 'SUPER_ADMIN'], requiresReason: false, requiresDispatchFields: false },

  // From REQUESTED / APPROVED
  { from: 'APPROVED', to: 'TEAM_IN_PROCESS', requiredPermissions: ['SAMPLE_TEAM', 'ADMIN', 'SUPER_ADMIN'], requiresReason: false, requiresDispatchFields: false },
  { from: 'REQUESTED', to: 'TEAM_IN_PROCESS', requiredPermissions: ['SAMPLE_TEAM', 'ADMIN', 'SUPER_ADMIN'], requiresReason: false, requiresDispatchFields: false },
  { from: 'REQUESTED', to: 'REJECTED', requiredPermissions: ['SAMPLE_TEAM', 'ADMIN', 'SUPER_ADMIN'], requiresReason: true, requiresDispatchFields: false },
  { from: 'APPROVED', to: 'REJECTED', requiredPermissions: ['SAMPLE_TEAM', 'ADMIN', 'SUPER_ADMIN'], requiresReason: true, requiresDispatchFields: false },
  { from: 'APPROVED', to: 'CANCELLED', requiredPermissions: ['SAMPLE_TEAM', 'SALES_EXECUTIVE', 'SALES_MANAGER', 'ADMIN', 'SUPER_ADMIN'], requiresReason: true, requiresDispatchFields: false },
  { from: 'REQUESTED', to: 'CANCELLED', requiredPermissions: ['SAMPLE_TEAM', 'SALES_EXECUTIVE', 'SALES_MANAGER', 'ADMIN', 'SUPER_ADMIN'], requiresReason: true, requiresDispatchFields: false },
  { from: 'REQUESTED', to: 'REJECTED', requiredPermissions: ['SAMPLE_TEAM', 'ADMIN', 'SUPER_ADMIN'], requiresReason: true, requiresDispatchFields: false },

  // From TEAM_IN_PROCESS
  { from: 'TEAM_IN_PROCESS', to: 'DISPATCHED', requiredPermissions: ['SAMPLE_TEAM', 'ADMIN', 'SUPER_ADMIN'], requiresReason: false, requiresDispatchFields: true },
  { from: 'TEAM_IN_PROCESS', to: 'REJECTED', requiredPermissions: ['SAMPLE_TEAM', 'ADMIN', 'SUPER_ADMIN'], requiresReason: true, requiresDispatchFields: false },
  { from: 'TEAM_IN_PROCESS', to: 'CANCELLED', requiredPermissions: ['SAMPLE_TEAM', 'SALES_EXECUTIVE', 'SALES_MANAGER', 'ADMIN', 'SUPER_ADMIN'], requiresReason: true, requiresDispatchFields: false },

  // From DISPATCHED
  { from: 'DISPATCHED', to: 'REACHED', requiredPermissions: ['SAMPLE_TEAM', 'ADMIN', 'SUPER_ADMIN'], requiresReason: false, requiresDispatchFields: false },
]

export function getAllowedNextStatuses(currentStatus: SampleStatus, actorRoles: RoleType[]): SampleStatus[] {
  return SAMPLE_STATUS_TRANSITIONS
    .filter((t) => t.from === currentStatus)
    .filter((t) => t.requiredPermissions.some((p) => actorRoles.includes(p)))
    .map((t) => t.to)
}

export function canTransition(
  from: SampleStatus,
  to: SampleStatus,
  actorRoles: RoleType[],
  options?: { hasDispatchFields?: boolean; hasReason?: boolean; selfDelivery?: boolean }
): { ok: true } | { ok: false; error: string } {
  const rule = SAMPLE_STATUS_TRANSITIONS.find((t) => t.from === from && t.to === to)
  if (!rule) {
    return { ok: false, error: `Cannot transition from ${from} to ${to}` }
  }

  if (!rule.requiredPermissions.some((p) => actorRoles.includes(p))) {
    return { ok: false, error: `Insufficient permissions to move from ${from} to ${to}` }
  }

  if (rule.requiresReason && !options?.hasReason) {
    return { ok: false, error: `Moving to ${to} requires a reason` }
  }

  if (rule.requiresDispatchFields) {
    const selfDelivery = options?.selfDelivery ?? false
    const hasDispatchFields = options?.hasDispatchFields ?? false

    if (!selfDelivery && !hasDispatchFields) {
      return { ok: false, error: 'Dispatch requires docket number, courier name, and transport mode' }
    }
    // For self-delivery, we skip docketNo and courierName but still need transportMode
    if (selfDelivery && !options?.hasDispatchFields) {
      return { ok: false, error: 'Self-delivery requires transport mode' }
    }
  }

  return { ok: true }
}

export function isFinalStatus(status: SampleStatus): boolean {
  return ['REACHED', 'REJECTED', 'CANCELLED'].includes(status)
}

export function isSampleApprovalRequired(): boolean {
  return process.env.SAMPLE_APPROVAL_REQUIRED === 'true'
}

export function getSampleRequestDisplayId(number: number): string {
  return `SR-${String(number).padStart(6, '0')}`
}
