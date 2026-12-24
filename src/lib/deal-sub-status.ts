export const DEAL_SUB_STATUSES = [
  'REACHED',
  'TRIALS_ON',
  'PENDING',
  'TECHNICAL_ISSUE',
  'COMMERCIAL_ISSUE',
  'HOLD',
] as const

export type DealSubStatus = (typeof DEAL_SUB_STATUSES)[number]

export const DEAL_SUB_STATUS_LABELS: Record<DealSubStatus, string> = {
  REACHED: 'Reached',
  TRIALS_ON: 'On Trials',
  PENDING: 'Pending',
  TECHNICAL_ISSUE: 'Technical Issue',
  COMMERCIAL_ISSUE: 'Commercial Issue',
  HOLD: 'Hold',
}

export const DEAL_SUB_STATUS_REQUIRES_REMARK: DealSubStatus[] = [
  'PENDING',
  'TECHNICAL_ISSUE',
  'COMMERCIAL_ISSUE',
  'HOLD',
]

export function requiresRemark(subStatus: DealSubStatus): boolean {
  return DEAL_SUB_STATUS_REQUIRES_REMARK.includes(subStatus)
}

export function isRemarkRequired(subStatus: string): boolean {
  return DEAL_SUB_STATUS_REQUIRES_REMARK.includes(subStatus as DealSubStatus)
}

export interface DealSubStatusHistoryEntry {
  id: string
  subStatus: DealSubStatus
  remark: string | null
  userName: string | null
  createdAt: string
  mailSentAt: string | null
  mailTo: string | null
  mailCc: string | null
}