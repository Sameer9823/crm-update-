import { describe, it, expect } from 'vitest'
import type { RoleType } from '@/generated/prisma'
import {
  getAllowedNextStatuses,
  canTransition,
  isFinalStatus,
  getSampleRequestDisplayId,
  SAMPLE_STATUS_TRANSITIONS,
} from '@/lib/sample-request'

const SAMPLE_TEAM_ROLES: RoleType[] = ['SAMPLE_TEAM']
const ADMIN_ROLES: RoleType[] = ['ADMIN']
const SALES_EXEC_ROLES: RoleType[] = ['SALES_EXECUTIVE']
const SALES_MGR_ROLES: RoleType[] = ['SALES_MANAGER']
const NO_ROLES: RoleType[] = []

describe('Sample Status Engine', () => {
  describe('SAMPLE_STATUS_TRANSITIONS', () => {
    it('defines all expected transitions', () => {
const fromStatuses = [...new Set(SAMPLE_STATUS_TRANSITIONS.map((t) => t.from))]
    expect(fromStatuses.sort()).toEqual(['PENDING_APPROVAL', 'REQUESTED', 'APPROVED', 'TEAM_IN_PROCESS', 'DISPATCHED'].sort())
    })

    it('has no transitions from final statuses', () => {
      const fromFinal = SAMPLE_STATUS_TRANSITIONS.filter((t) =>
        ['REACHED', 'REJECTED', 'CANCELLED'].includes(t.from)
      )
      expect(fromFinal).toHaveLength(0)
    })
  })

  describe('getAllowedNextStatuses', () => {
    it('returns TEAM_IN_PROCESS, CANCELLED for REQUESTED with SAMPLE_TEAM role', () => {
      const next = getAllowedNextStatuses('REQUESTED', SAMPLE_TEAM_ROLES)
      expect(next.sort()).toEqual(['TEAM_IN_PROCESS', 'CANCELLED'].sort())
    })

    it('returns TEAM_IN_PROCESS, CANCELLED for REQUESTED with ADMIN role', () => {
      const next = getAllowedNextStatuses('REQUESTED', ADMIN_ROLES)
      expect(next.sort()).toEqual(['TEAM_IN_PROCESS', 'CANCELLED'].sort())
    })

    it('returns only CANCELLED for REQUESTED with SALES_EXECUTIVE role', () => {
      const next = getAllowedNextStatuses('REQUESTED', SALES_EXEC_ROLES)
      expect(next).toEqual(['CANCELLED'])
    })

    it('returns DISPATCHED, REJECTED, CANCELLED for TEAM_IN_PROCESS with SAMPLE_TEAM role', () => {
      const next = getAllowedNextStatuses('TEAM_IN_PROCESS', SAMPLE_TEAM_ROLES)
      expect(next.sort()).toEqual(['DISPATCHED', 'REJECTED', 'CANCELLED'].sort())
    })

    it('returns REACHED for DISPATCHED with SAMPLE_TEAM role', () => {
      const next = getAllowedNextStatuses('DISPATCHED', SAMPLE_TEAM_ROLES)
      expect(next).toEqual(['REACHED'])
    })

    it('returns empty array for final statuses', () => {
      expect(getAllowedNextStatuses('REACHED', SAMPLE_TEAM_ROLES)).toEqual([])
      expect(getAllowedNextStatuses('REJECTED', SAMPLE_TEAM_ROLES)).toEqual([])
      expect(getAllowedNextStatuses('CANCELLED', SAMPLE_TEAM_ROLES)).toEqual([])
    })

    it('returns empty array for unknown roles', () => {
      expect(getAllowedNextStatuses('REQUESTED', NO_ROLES)).toEqual([])
    })
  })

  describe('canTransition', () => {
    it('allows REQUESTED -> TEAM_IN_PROCESS for SAMPLE_TEAM', () => {
      expect(canTransition('REQUESTED', 'TEAM_IN_PROCESS', SAMPLE_TEAM_ROLES)).toEqual({ ok: true })
    })

    it('blocks REQUESTED -> REJECTED for SAMPLE_TEAM (not an allowed transition)', () => {
      expect(canTransition('REQUESTED', 'REJECTED', SAMPLE_TEAM_ROLES, { hasReason: true })).toEqual({
        ok: false,
        error: 'Cannot transition from REQUESTED to REJECTED',
      })
    })

    it('blocks REQUESTED -> REJECTED for SAMPLE_TEAM without reason (not an allowed transition)', () => {
      expect(canTransition('REQUESTED', 'REJECTED', SAMPLE_TEAM_ROLES)).toEqual({
        ok: false,
        error: 'Cannot transition from REQUESTED to REJECTED',
      })
    })

    it('allows REQUESTED -> CANCELLED for SALES_EXECUTIVE with reason', () => {
      expect(canTransition('REQUESTED', 'CANCELLED', SALES_EXEC_ROLES, { hasReason: true })).toEqual({ ok: true })
    })

    it('blocks REQUESTED -> CANCELLED for SALES_EXECUTIVE without reason', () => {
      expect(canTransition('REQUESTED', 'CANCELLED', SALES_EXEC_ROLES)).toEqual({
        ok: false,
        error: 'Moving to CANCELLED requires a reason',
      })
    })

    it('allows TEAM_IN_PROCESS -> DISPATCHED for SAMPLE_TEAM with dispatch fields', () => {
      expect(
        canTransition('TEAM_IN_PROCESS', 'DISPATCHED', SAMPLE_TEAM_ROLES, { hasDispatchFields: true })
      ).toEqual({ ok: true })
    })

    it('blocks TEAM_IN_PROCESS -> DISPATCHED for SAMPLE_TEAM without dispatch fields', () => {
      expect(canTransition('TEAM_IN_PROCESS', 'DISPATCHED', SAMPLE_TEAM_ROLES)).toEqual({
        ok: false,
        error: 'Dispatch requires docket number, courier name, and transport mode',
      })
    })

    it('allows TEAM_IN_PROCESS -> DISPATCHED for self-delivery with transport mode', () => {
      expect(
        canTransition('TEAM_IN_PROCESS', 'DISPATCHED', SAMPLE_TEAM_ROLES, { hasDispatchFields: true, selfDelivery: true })
      ).toEqual({ ok: true })
    })

    it('blocks TEAM_IN_PROCESS -> DISPATCHED for self-delivery without transport mode', () => {
      expect(
        canTransition('TEAM_IN_PROCESS', 'DISPATCHED', SAMPLE_TEAM_ROLES, { selfDelivery: true })
      ).toEqual({
        ok: false,
        error: 'Self-delivery requires transport mode',
      })
    })

    it('allows DISPATCHED -> REACHED for SAMPLE_TEAM', () => {
      expect(canTransition('DISPATCHED', 'REACHED', SAMPLE_TEAM_ROLES)).toEqual({ ok: true })
    })

    it('blocks backward transitions', () => {
      expect(canTransition('TEAM_IN_PROCESS', 'REQUESTED', SAMPLE_TEAM_ROLES)).toEqual({
        ok: false,
        error: 'Cannot transition from TEAM_IN_PROCESS to REQUESTED',
      })
    })

    it('blocks transitions from final statuses', () => {
      expect(canTransition('REACHED', 'DISPATCHED', ADMIN_ROLES)).toEqual({
        ok: false,
        error: 'Cannot transition from REACHED to DISPATCHED',
      })
    })

    it('blocks transitions without required role', () => {
      expect(canTransition('REQUESTED', 'TEAM_IN_PROCESS', SALES_EXEC_ROLES)).toEqual({
        ok: false,
        error: 'Insufficient permissions to move from REQUESTED to TEAM_IN_PROCESS',
      })
    })
  })

  describe('isFinalStatus', () => {
    it('returns true for REACHED, REJECTED, CANCELLED', () => {
      expect(isFinalStatus('REACHED')).toBe(true)
      expect(isFinalStatus('REJECTED')).toBe(true)
      expect(isFinalStatus('CANCELLED')).toBe(true)
    })

    it('returns false for non-final statuses', () => {
      expect(isFinalStatus('REQUESTED')).toBe(false)
      expect(isFinalStatus('TEAM_IN_PROCESS')).toBe(false)
      expect(isFinalStatus('DISPATCHED')).toBe(false)
    })
  })

  describe('getSampleRequestDisplayId', () => {
    it('formats number as SR-XXXXXX with zero padding', () => {
      expect(getSampleRequestDisplayId(1)).toBe('SR-000001')
      expect(getSampleRequestDisplayId(42)).toBe('SR-000042')
      expect(getSampleRequestDisplayId(123456)).toBe('SR-123456')
    })
  })
})
