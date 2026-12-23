import type { DealStage } from '@/types/crm'

export interface DealPipelineStage {
  id: DealStage
  label: string
  description: string
  color: string
  probability: number
  isFunnel: boolean
}

export const DEAL_PIPELINE_STAGES: DealPipelineStage[] = [
  {
    id: 'NEW',
    label: 'New',
    description: 'New lead identified, initial contact not yet made.',
    color: '#ef4444',
    probability: 10,
    isFunnel: true,
  },
  {
    id: 'INTRODUCTION',
    label: 'Introduction',
    description: 'First contact made, introducing company and capabilities.',
    color: '#f97316',
    probability: 20,
    isFunnel: true,
  },
  {
    id: 'PROJECT_OPPORTUNITY',
    label: 'Project Opportunity',
    description: 'Identified a potential project, gathering requirements.',
    color: '#eab308',
    probability: 35,
    isFunnel: true,
  },
  {
    id: 'REQUESTED',
    label: 'Requested',
    description: 'Customer has requested a proposal or quotation.',
    color: '#84cc16',
    probability: 50,
    isFunnel: true,
  },
  {
    id: 'IN_PROCESS',
    label: 'In Process',
    description: 'Proposal sent, under evaluation by customer.',
    color: '#22c55e',
    probability: 65,
    isFunnel: true,
  },
  {
    id: 'APPROVED',
    label: 'Approved',
    description: 'Proposal approved, finalizing terms and conditions.',
    color: '#3b82f6',
    probability: 80,
    isFunnel: true,
  },
  {
    id: 'WON',
    label: 'Won',
    description: 'Deal closed successfully, order received.',
    color: '#8b5cf6',
    probability: 100,
    isFunnel: true,
  },
  {
    id: 'LOST',
    label: 'Lost',
    description: 'Opportunity was lost or discontinued.',
    color: '#6b7280',
    probability: 0,
    isFunnel: false,
  },
  {
    id: 'REJECTED',
    label: 'Rejected',
    description: 'Opportunity was rejected by the customer or organisation.',
    color: '#dc2626',
    probability: 0,
    isFunnel: false,
  },
]

export const DEAL_STAGES = DEAL_PIPELINE_STAGES as readonly DealPipelineStage[]

export const STAGE_LABELS: Record<string, string> = {
  NEW: 'New',
  INTRODUCTION: 'Introduction',
  PROJECT_OPPORTUNITY: 'Project Opportunity',
  REQUESTED: 'Requested',
  IN_PROCESS: 'In Process',
  APPROVED: 'Approved',
  WON: 'Won',
  LOST: 'Lost',
  REJECTED: 'Rejected',
}

export const STAGE_COLORS: Record<string, string> = {
  NEW: '#ef4444',
  INTRODUCTION: '#f97316',
  PROJECT_OPPORTUNITY: '#eab308',
  REQUESTED: '#84cc16',
  IN_PROCESS: '#22c55e',
  APPROVED: '#3b82f6',
  WON: '#8b5cf6',
  LOST: '#6b7280',
  REJECTED: '#dc2626',
}

export const STAGE_PROBABILITIES: Record<string, number> = {
  NEW: 10,
  INTRODUCTION: 20,
  PROJECT_OPPORTUNITY: 35,
  REQUESTED: 50,
  IN_PROCESS: 65,
  APPROVED: 80,
  WON: 100,
  LOST: 0,
  REJECTED: 0,
}

export const LOST_REASONS = [
  'Price too high',
  'Customer not interested',
  'Competitor selected',
  'Product requirement changed',
  'No response',
  'Budget unavailable',
  'Other',
] as const

export function getStageLabel(stage: string): string {
  return STAGE_LABELS[stage] ?? stage
}

export function getStageColor(stage: string): string {
  return STAGE_COLORS[stage] ?? '#94a3b8'
}

export function getStageProbability(stage: string): number {
  return STAGE_PROBABILITIES[stage] ?? 0
}

export function getFunnelStages(): DealPipelineStage[] {
  return DEAL_PIPELINE_STAGES.filter((s) => s.isFunnel)
}

export function getStageIndex(stage: string): number {
  return DEAL_PIPELINE_STAGES.findIndex((s) => s.id === stage)
}

export interface StageTransitionRule {
  from: DealStage
  to: DealStage
  requiresReason: boolean
  requiresSubStatus: boolean
  allowedRoles?: string[]
}

// Exported constants for closed-stage consistency
export const CLOSED_STAGES: readonly DealStage[] = ['WON', 'LOST', 'REJECTED'] as const
export const OPEN_STAGES: readonly DealStage[] = ['NEW', 'INTRODUCTION', 'PROJECT_OPPORTUNITY', 'REQUESTED', 'IN_PROCESS', 'APPROVED'] as const
export const TERMINAL_STAGES: readonly DealStage[] = CLOSED_STAGES

export function isClosedStage(stage: string): boolean {
  return CLOSED_STAGES.includes(stage as DealStage)
}

const INTERNAL_OPEN_STAGES: DealStage[] = ['NEW', 'INTRODUCTION', 'PROJECT_OPPORTUNITY', 'REQUESTED', 'IN_PROCESS', 'APPROVED']
const INTERNAL_TERMINAL_STAGES: DealStage[] = ['WON', 'LOST', 'REJECTED']

// Transition rules are plain data so they are easy to edit.
// Open stages can move to any other open stage, or to WON/LOST/REJECTED.
// LOST and REJECTED require a reason. Entering IN_PROCESS requires a sub-status.
// Terminal stages can only reopen to PROJECT_OPPORTUNITY, and only ADMIN/SUPER_ADMIN may do so.
export const STAGE_TRANSITIONS: ReadonlyArray<StageTransitionRule> = [
  ...OPEN_STAGES.flatMap((from) =>
    OPEN_STAGES.filter((to) => to !== from).map((to) => ({
      from,
      to,
      requiresReason: false,
      requiresSubStatus: to === 'IN_PROCESS',
    }))
  ),
  ...OPEN_STAGES.map((from) => ({
    from,
    to: 'WON' as DealStage,
    requiresReason: false,
    requiresSubStatus: false,
  })),
  ...OPEN_STAGES.map((from) => ({
    from,
    to: 'LOST' as DealStage,
    requiresReason: true,
    requiresSubStatus: false,
  })),
  ...OPEN_STAGES.map((from) => ({
    from,
    to: 'REJECTED' as DealStage,
    requiresReason: true,
    requiresSubStatus: false,
  })),
  ...TERMINAL_STAGES.map((from) => ({
    from,
    to: 'PROJECT_OPPORTUNITY' as DealStage,
    requiresReason: false,
    requiresSubStatus: false,
    allowedRoles: ['ADMIN', 'SUPER_ADMIN'],
  })),
]

export function getAllowedNextStages(from: DealStage): DealStage[] {
  return STAGE_TRANSITIONS.filter((t) => t.from === from).map((t) => t.to)
}

export function requiresReason(to: DealStage): boolean {
  return to === 'LOST' || to === 'REJECTED'
}

export function requiresSubStatus(to: DealStage): boolean {
  return to === 'IN_PROCESS'
}

export function getDefaultSubStatus(): 'REACHED' {
  return 'REACHED'
}

export function canMoveToStage(
  from: DealStage,
  to: DealStage,
  actorRoles: string[] = []
): boolean {
  const rule = STAGE_TRANSITIONS.find((t) => t.from === from && t.to === to)
  if (!rule) return false
  if (rule.allowedRoles && !rule.allowedRoles.some((r) => actorRoles.includes(r))) return false
  return true
}

export function stageToUrl(stage: string): string {
  return stage.toLowerCase().replace(/_/g, '-')
}

export function mapOldStageToNew(oldStage: string): DealStage {
  const mapping: Record<string, DealStage> = {
    NEW_LEAD: 'NEW',
    CONTACTED: 'INTRODUCTION',
    QUALIFIED: 'PROJECT_OPPORTUNITY',
    PROPOSAL: 'REQUESTED',
    NEGOTIATION: 'IN_PROCESS',
    WON: 'WON',
    LOST: 'LOST',
  }
  return mapping[oldStage] ?? 'NEW'
}