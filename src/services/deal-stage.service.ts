import 'server-only'

import { prisma } from '@/lib/db'
import { logAudit } from '@/lib/audit-log'
import type { InProcessSubStatus } from '@/generated/prisma'
import {
  canMoveToStage,
  getDefaultSubStatus,
  getStageLabel,
  requiresReason,
  requiresSubStatus,
  STAGE_PROBABILITIES,
  STAGE_TRANSITIONS,
  type StageTransitionRule,
} from '@/lib/deal-pipeline'
import type { DealStage } from '@/types/crm'

export interface ChangeDealStageActor {
  id: string
  name: string | null
  email?: string | null
  organizationId: string
  roles: string[]
}

export interface ChangeDealStageInput {
  dealId: string
  toStage: DealStage
  subStatus?: string | null
  reason?: string | null
  actor: ChangeDealStageActor
}

export interface ChangeDealStageResult {
  success: boolean
  error?: string
  dealId?: string
  previousStage?: DealStage | null
  toStage?: DealStage
}

const OPEN_STAGES: DealStage[] = [
  'NEW',
  'INTRODUCTION',
  'PROJECT_OPPORTUNITY',
  'REQUESTED',
  'IN_PROCESS',
  'APPROVED',
]

function validateTransition(
  from: DealStage | null | undefined,
  to: DealStage,
  actorRoles: string[],
  reason: string | null | undefined,
  subStatus: string | null | undefined
): { ok: true } | { ok: false; error: string } {
  if (!from) return { ok: false, error: 'Deal not found' }

  if (!canMoveToStage(from, to, actorRoles)) {
    const allowed = STAGE_TRANSITIONS
      .filter((t: StageTransitionRule) => t.from === from)
      .map((t) => t.to)
    return {
      ok: false,
      error: `Cannot move from ${from} to ${to}. Allowed: ${allowed.join(', ') || 'none'}`,
    }
  }

  if (requiresReason(to) && !reason) {
    return { ok: false, error: `Moving to ${to} requires a reason` }
  }

  if (requiresSubStatus(to) && !subStatus) {
    return { ok: false, error: `Moving to ${to} requires a sub-status` }
  }

  return { ok: true }
}

export function validateInitialStage(
  stage: DealStage,
  actorRoles: string[]
): { ok: true } | { ok: false; error: string } {
  if (!OPEN_STAGES.includes(stage)) {
    return {
      ok: false,
      error: `${stage} is not a valid initial stage. Allowed: ${OPEN_STAGES.join(', ')}`,
    }
  }
  return { ok: true }
}

export async function changeDealStage(input: ChangeDealStageInput): Promise<ChangeDealStageResult> {
  const { dealId, toStage, subStatus, reason, actor } = input

  const deal = await prisma.deal.findUnique({
    where: { id: dealId },
    select: {
      id: true,
      stage: true,
      organizationId: true,
      name: true,
      inProcessSubStatus: true,
    },
  })

  if (!deal) {
    return { success: false, error: 'Deal not found', dealId }
  }

  const fromStage = deal.stage as DealStage

  if (fromStage === toStage) {
    return {
      success: true,
      dealId,
      previousStage: fromStage,
      toStage,
    }
  }

  const validation = validateTransition(
    fromStage,
    toStage,
    actor.roles,
    reason,
    subStatus
  )

  if (!validation.ok) {
    return { success: false, error: validation.error, dealId }
  }

  const now = new Date()
  const newProbability = STAGE_PROBABILITIES[toStage] ?? 0
  const isEnteringInProcess = toStage === 'IN_PROCESS'
  const isLeavingInProcess = fromStage === 'IN_PROCESS'
  const finalSubStatus = isEnteringInProcess ? (subStatus ?? getDefaultSubStatus()) : null
  const previousSubStatus = isLeavingInProcess ? deal.inProcessSubStatus : null

  try {
    await prisma.$transaction(async (tx) => {
      // 1. Update the deal
      await tx.deal.update({
        where: { id: dealId },
        data: {
          stage: toStage,
          probability: newProbability,
          paymentStatus: toStage === 'WON' ? 'PENDING' : undefined,
          closedAt: toStage === 'LOST' || toStage === 'WON' || toStage === 'REJECTED' ? now : null,
          lostAt: toStage === 'LOST' ? now : null,
          rejectedAt: toStage === 'REJECTED' ? now : null,
          lostReason: toStage === 'LOST' ? (reason ?? null) : null,
          rejectedReason: toStage === 'REJECTED' ? (reason ?? null) : null,
          inProcessSubStatus: (finalSubStatus ?? null) as InProcessSubStatus | null,
        },
      })

      // 2. Write DealStageHistory
      await tx.dealStageHistory.create({
        data: {
          dealId,
          stage: toStage,
          previousStage: fromStage,
          probability: newProbability,
          movedById: actor.id,
          movedByName: actor.name ?? 'Unknown',
          organizationId: deal.organizationId,
          inProcessSubStatus: (finalSubStatus ?? null) as InProcessSubStatus | null,
          previousInProcessSubStatus: (previousSubStatus ?? null) as InProcessSubStatus | null,
        },
      })

      // 3. Create Activity row
      await tx.activity.create({
        data: {
          type: 'DEAL_UPDATED',
          description: `${actor.name} moved "${deal.name}" to ${getStageLabel(toStage)}`,
          organizationId: deal.organizationId,
          actorId: actor.id,
          dealId,
        },
      })
    })
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Transaction failed',
      dealId,
    }
  }

  // 4. Audit log AFTER the transaction
  await logAudit({
    organizationId: deal.organizationId,
    actorId: actor.id,
    action: 'UPDATE',
    resource: 'Deal',
    resourceId: dealId,
    metadata: {
      name: deal.name,
      fromStage,
      toStage,
      previousSubStatus,
      finalSubStatus,
      probability: newProbability,
    },
  })

  return {
    success: true,
    dealId,
    previousStage: fromStage,
    toStage,
  }
}

const FORWARD_STAGES: DealStage[] = [
  'NEW',
  'INTRODUCTION',
  'PROJECT_OPPORTUNITY',
  'REQUESTED',
  'IN_PROCESS',
  'APPROVED',
]

const TERMINAL_STAGES: DealStage[] = ['WON', 'LOST', 'REJECTED']

function getStageIndex(stage: DealStage): number {
  return FORWARD_STAGES.indexOf(stage)
}

export interface AdvanceDealStageInput {
  dealId: string
  toStage: DealStage
  subStatus?: string | null
  actor: ChangeDealStageActor
  note?: string
}

/**
 * Forward-only stage advancement for sample requests and other automated flows.
 * Does nothing if the deal is already at or beyond the target stage.
 * Never moves a deal out of WON, LOST, or REJECTED.
 * Otherwise delegates to changeDealStage.
 */
export async function advanceDealStage(input: AdvanceDealStageInput): Promise<ChangeDealStageResult> {
  const { dealId, toStage, subStatus, actor, note } = input

  const deal = await prisma.deal.findUnique({
    where: { id: dealId },
    select: { id: true, stage: true, organizationId: true, name: true },
  })

  if (!deal) {
    return { success: false, error: 'Deal not found', dealId }
  }

  const currentStage = deal.stage as DealStage

  // Never move out of terminal stages
  if (TERMINAL_STAGES.includes(currentStage)) {
    return {
      success: true,
      dealId,
      previousStage: currentStage,
      toStage: currentStage,
    }
  }

  const currentIndex = getStageIndex(currentStage)
  const targetIndex = getStageIndex(toStage)

  // Already at or beyond target stage
  if (currentIndex >= targetIndex) {
    return {
      success: true,
      dealId,
      previousStage: currentStage,
      toStage: currentStage,
    }
  }

  // Delegate to changeDealStage for the actual transition
  return changeDealStage({
    dealId,
    toStage,
    subStatus,
    reason: note ?? null,
    actor,
  })
}
