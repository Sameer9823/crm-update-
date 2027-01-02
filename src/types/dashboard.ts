// The shape getDashboardMetrics() (src/services/dashboard.service.ts) returns.

export interface DashboardStat {
  id: 'won' | 'lost' | 'open' | 'win-rate'
  label: string
  value: string
  detail: string
  link: string
}

export interface AttentionItem {
  id: string
  label: string
  count: number
  link: string
}

export interface PipelineSubStage {
  name: string
  count: number
}

export interface PipelineStage {
  id: string
  name: string
  count: number
  value: string
  color: string
  subStages?: PipelineSubStage[]
}

export interface LeadSource {
  id: string
  name: string
  count: number
  percentage: number
  color: string
  /** Populated only on the folded "Other" slice, for a hover tooltip. */
  foldedSources?: Array<{ name: string; count: number }>
}

export interface TopProduct {
  name: string
  revenue: number
}

export interface DashboardMetrics {
  userName: string
  stats: DashboardStat[]
  revenueByMonth: Array<{ month: string; won: number; lost: number }>
  pipeline: PipelineStage[]
  winRate: string
  leadSources: LeadSource[]
  totalProjects: number
  topProducts: TopProduct[]
  attention: AttentionItem[]
}
