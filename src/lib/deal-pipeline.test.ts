import { describe, it, expect } from 'vitest'
import {
  canMoveToStage,
  getAllowedNextStages,
  getDefaultSubStatus,
  requiresReason,
  requiresSubStatus,
  STAGE_TRANSITIONS,
  CLOSED_STAGES,
  OPEN_STAGES,
  TERMINAL_STAGES,
  isClosedStage,
} from '@/lib/deal-pipeline'

const OPEN_STAGES_LOCAL = ['NEW', 'INTRODUCTION', 'PROJECT_OPPORTUNITY', 'REQUESTED', 'IN_PROCESS', 'APPROVED'] as const
const TERMINAL_STAGES_LOCAL = ['WON', 'LOST', 'REJECTED'] as const

describe('deal-pipeline transitions', () => {
  it('every open stage can move to every other open stage', () => {
    for (const from of OPEN_STAGES) {
      const allowed = getAllowedNextStages(from)
      for (const to of OPEN_STAGES) {
        if (to === from) continue
        expect(allowed).toContain(to)
        expect(canMoveToStage(from, to)).toBe(true)
      }
    }
  })

  it('every open stage can move to WON', () => {
    for (const from of OPEN_STAGES) {
      expect(getAllowedNextStages(from)).toContain('WON')
      expect(canMoveToStage(from, 'WON')).toBe(true)
    }
  })

  it('every open stage can move to LOST', () => {
    for (const from of OPEN_STAGES) {
      expect(getAllowedNextStages(from)).toContain('LOST')
      expect(canMoveToStage(from, 'LOST')).toBe(true)
    }
  })

  it('every open stage can move to REJECTED', () => {
    for (const from of OPEN_STAGES) {
      expect(getAllowedNextStages(from)).toContain('REJECTED')
      expect(canMoveToStage(from, 'REJECTED')).toBe(true)
    }
  })

  it('terminal stages can only reopen to PROJECT_OPPORTUNITY', () => {
    for (const from of TERMINAL_STAGES) {
      const allowed = getAllowedNextStages(from)
      expect(allowed).toEqual(['PROJECT_OPPORTUNITY'])
      expect(canMoveToStage(from, 'PROJECT_OPPORTUNITY')).toBe(false) // no admin role
      expect(canMoveToStage(from, 'WON')).toBe(false)
      expect(canMoveToStage(from, 'LOST')).toBe(false)
      expect(canMoveToStage(from, 'REJECTED')).toBe(false)
      expect(canMoveToStage(from, 'NEW')).toBe(false)
    }
  })

  it('terminal stages can reopen to PROJECT_OPPORTUNITY with ADMIN role', () => {
    for (const from of TERMINAL_STAGES) {
      expect(canMoveToStage(from, 'PROJECT_OPPORTUNITY', ['ADMIN'])).toBe(true)
      expect(canMoveToStage(from, 'PROJECT_OPPORTUNITY', ['SUPER_ADMIN'])).toBe(true)
      expect(canMoveToStage(from, 'PROJECT_OPPORTUNITY', ['SALES_EXECUTIVE'])).toBe(false)
      expect(canMoveToStage(from, 'PROJECT_OPPORTUNITY', [])).toBe(false)
    }
  })

  it('requiresReason returns true for LOST and REJECTED only', () => {
    expect(requiresReason('LOST')).toBe(true)
    expect(requiresReason('REJECTED')).toBe(true)
    for (const s of ['NEW', 'INTRODUCTION', 'PROJECT_OPPORTUNITY', 'REQUESTED', 'IN_PROCESS', 'APPROVED', 'WON']) {
      expect(requiresReason(s)).toBe(false)
    }
  })

  it('requiresSubStatus returns true for IN_PROCESS only', () => {
    expect(requiresSubStatus('IN_PROCESS')).toBe(true)
    for (const s of ['NEW', 'INTRODUCTION', 'PROJECT_OPPORTUNITY', 'REQUESTED', 'APPROVED', 'WON', 'LOST', 'REJECTED']) {
      expect(requiresSubStatus(s)).toBe(false)
    }
  })

  it('STAGE_TRANSITIONS has no duplicate from→to pairs', () => {
    const pairs = new Set<string>()
    for (const rule of STAGE_TRANSITIONS) {
      const key = `${rule.from}→${rule.to}`
      expect(pairs.has(key)).toBe(false)
      pairs.add(key)
    }
  })

  it('STAGE_TRANSITIONS covers all open→open, open→terminal, terminal→reopen', () => {
    // Open → open (excluding self): 6 × 5 = 30
    // Open → WON: 6
    // Open → LOST: 6
    // Open → REJECTED: 6
    // Terminal → PROJECT_OPPORTUNITY: 3
    const expectedCount = 30 + 6 + 6 + 6 + 3
    expect(STAGE_TRANSITIONS.length).toBe(expectedCount)
  })

  it('every rule has a valid from and to stage', () => {
    const allStages = [...OPEN_STAGES, ...TERMINAL_STAGES] as const
    for (const rule of STAGE_TRANSITIONS) {
      expect(allStages).toContain(rule.from)
      expect(allStages).toContain(rule.to)
    }
  })

  it('requiresSubStatus rules match STAGE_TRANSITIONS', () => {
    for (const rule of STAGE_TRANSITIONS) {
      expect(rule.requiresSubStatus).toBe(rule.to === 'IN_PROCESS')
    }
  })

  it('requiresReason rules match STAGE_TRANSITIONS', () => {
    for (const rule of STAGE_TRANSITIONS) {
      expect(rule.requiresReason).toBe(rule.to === 'LOST' || rule.to === 'REJECTED')
    }
  })

  it('allowedRoles only present on terminal→reopen rules', () => {
    for (const rule of STAGE_TRANSITIONS) {
      if (rule.allowedRoles) {
        expect(TERMINAL_STAGES).toContain(rule.from)
        expect(rule.to).toBe('PROJECT_OPPORTUNITY')
      }
    }
  })

  it('getDefaultSubStatus returns REACHED', () => {
    expect(getDefaultSubStatus()).toBe('REACHED')
  })
})

describe('CLOSED_STAGES, OPEN_STAGES, TERMINAL_STAGES constants', () => {
  it('CLOSED_STAGES contains WON, LOST, REJECTED', () => {
    expect(CLOSED_STAGES).toEqual(['WON', 'LOST', 'REJECTED'])
  })

  it('OPEN_STAGES contains all open stages', () => {
    expect(OPEN_STAGES).toEqual(['NEW', 'INTRODUCTION', 'PROJECT_OPPORTUNITY', 'REQUESTED', 'IN_PROCESS', 'APPROVED'])
  })

  it('TERMINAL_STAGES equals CLOSED_STAGES', () => {
    expect(TERMINAL_STAGES).toEqual(CLOSED_STAGES)
  })

  it('CLOSED_STAGES and OPEN_STAGES are disjoint', () => {
    for (const closed of CLOSED_STAGES) {
      expect(OPEN_STAGES).not.toContain(closed)
    }
    for (const open of OPEN_STAGES) {
      expect(CLOSED_STAGES).not.toContain(open)
    }
  })

  it('all DealStage values are covered', () => {
    const allStages = [...OPEN_STAGES, ...CLOSED_STAGES] as const
    expect(allStages.length).toBe(9)
    expect(allStages).toContain('NEW')
    expect(allStages).toContain('INTRODUCTION')
    expect(allStages).toContain('PROJECT_OPPORTUNITY')
    expect(allStages).toContain('REQUESTED')
    expect(allStages).toContain('IN_PROCESS')
    expect(allStages).toContain('APPROVED')
    expect(allStages).toContain('WON')
    expect(allStages).toContain('LOST')
    expect(allStages).toContain('REJECTED')
  })
})

describe('isClosedStage helper', () => {
  it('returns true for closed stages', () => {
    expect(isClosedStage('WON')).toBe(true)
    expect(isClosedStage('LOST')).toBe(true)
    expect(isClosedStage('REJECTED')).toBe(true)
  })

  it('returns false for open stages', () => {
    expect(isClosedStage('NEW')).toBe(false)
    expect(isClosedStage('INTRODUCTION')).toBe(false)
    expect(isClosedStage('PROJECT_OPPORTUNITY')).toBe(false)
    expect(isClosedStage('REQUESTED')).toBe(false)
    expect(isClosedStage('IN_PROCESS')).toBe(false)
    expect(isClosedStage('APPROVED')).toBe(false)
  })

  it('returns false for unknown stage', () => {
    expect(isClosedStage('UNKNOWN')).toBe(false)
  })
})
