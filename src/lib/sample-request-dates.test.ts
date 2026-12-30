import { describe, expect, it } from 'vitest'
import {
  getDispatchDuration,
  isDispatchDateAllowed,
  parseDateOnly,
  takeUpSampleRequestSchema,
  changeSampleDispatchDateSchema,
  toDateOnlyString,
  todayInIndia,
} from './sample-request-dates'

const today = new Date(Date.UTC(2026, 11, 28))

describe('sample request date helpers', () => {
  it('parses date-only strings and rejects impossible dates', () => {
    expect(parseDateOnly('2026-12-28')).toEqual(new Date(Date.UTC(2026, 11, 28)))
    expect(parseDateOnly('2026-02-30')).toBeNull()
    expect(parseDateOnly('28/12/2026')).toBeNull()
  })

  it('converts dates back to YYYY-MM-DD', () => {
    expect(toDateOnlyString(new Date(Date.UTC(2026, 11, 28)))).toBe('2026-12-28')
    expect(toDateOnlyString('2026-12-28')).toBe('2026-12-28')
  })

  it('uses the India date for today', () => {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date())
    expect(todayInIndia().getUTCFullYear()).toBe(Number(parts.slice(0, 4)))
    expect(todayInIndia().getUTCMonth()).toBe(Number(parts.slice(5, 7)) - 1)
    expect(todayInIndia().getUTCDate()).toBe(Number(parts.slice(8, 10)))
  })

  it('calculates calendar durations from the India date', () => {
    expect(getDispatchDuration('2026-12-28', today)).toEqual({ days: 0, label: 'Today' })
    expect(getDispatchDuration('2026-12-29', today)).toEqual({ days: 1, label: '1 day from today' })
    expect(getDispatchDuration('2027-01-02', today)).toEqual({ days: 5, label: '5 days from today' })
    expect(getDispatchDuration('2026-12-27', today)).toEqual({ days: -1, label: '1 day overdue' })
    expect(getDispatchDuration('2026-12-26', today)).toEqual({ days: -2, label: '2 days overdue' })
  })

  it('allows today and future dates but not past dates', () => {
    expect(isDispatchDateAllowed('2026-12-28', today)).toBe(true)
    expect(isDispatchDateAllowed('2026-12-29', today)).toBe(true)
    expect(isDispatchDateAllowed('2026-12-27', today)).toBe(false)
  })

  it('validates take-up input with an optional remark', () => {
    const todayStr = toDateOnlyString(todayInIndia())
    const tomorrow = new Date(todayInIndia())
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1)
    const tomorrowStr = toDateOnlyString(tomorrow)
    const yesterday = new Date(todayInIndia())
    yesterday.setUTCDate(yesterday.getUTCDate() - 1)
    const yesterdayStr = toDateOnlyString(yesterday)

    const accepted = takeUpSampleRequestSchema.safeParse({
      estimatedDispatchDate: tomorrowStr,
      remark: '  ',
    })
    expect(accepted.success).toBe(true)
    if (accepted.success) expect(accepted.data.remark).toBeUndefined()

    expect(takeUpSampleRequestSchema.safeParse({ estimatedDispatchDate: yesterdayStr }).success).toBe(false)
    expect(takeUpSampleRequestSchema.safeParse({ estimatedDispatchDate: '' }).success).toBe(false)
    expect(takeUpSampleRequestSchema.safeParse({ estimatedDispatchDate: 'not-a-date' }).success).toBe(false)
  })

  it('requires a remark when changing the dispatch date', () => {
    const todayStr = toDateOnlyString(todayInIndia())
    const tomorrow = new Date(todayInIndia())
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1)
    const tomorrowStr = toDateOnlyString(tomorrow)

    expect(changeSampleDispatchDateSchema.safeParse({
      estimatedDispatchDate: tomorrowStr,
      remark: 'Stock arrived',
    }).success).toBe(true)
    expect(changeSampleDispatchDateSchema.safeParse({
      estimatedDispatchDate: tomorrowStr,
      remark: '',
    }).success).toBe(false)
  })
})