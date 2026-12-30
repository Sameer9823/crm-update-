import { describe, expect, it } from 'vitest'
import { formatKolkataDate, getStartOfDayInKolkata } from './date'

describe('Asia/Kolkata date helpers', () => {
  it('computes the Kolkata calendar date even when it is still the previous day in UTC', () => {
    // 2026-12-29 18:30 UTC is already 2026-12-30 00:00 IST.
    const d = new Date('2026-12-29T18:30:00Z')

    expect(formatKolkataDate(d)).toBe('2026-12-30')
    // Midnight IST on Dec 30 = 18:30 UTC on Dec 29 (the UTC day before).
    expect(getStartOfDayInKolkata(d).toISOString().slice(0, 10)).toBe('2026-12-29')
    expect(getStartOfDayInKolkata(d).getUTCHours()).toBe(18)
    expect(getStartOfDayInKolkata(d).getUTCMinutes()).toBe(30)
    expect(getStartOfDayInKolkata(d).getUTCSeconds()).toBe(0)
  })

  it('keeps the same calendar date when it is the same day in Kolkata', () => {
    const d = new Date('2026-12-29T10:00:00Z')
    expect(formatKolkataDate(d)).toBe('2026-12-29')
    // Midnight IST on Dec 29 = 18:30 UTC on Dec 28 (the UTC day before).
    expect(getStartOfDayInKolkata(d).toISOString().slice(0, 10)).toBe('2026-12-28')
    expect(getStartOfDayInKolkata(d).getUTCHours()).toBe(18)
    expect(getStartOfDayInKolkata(d).getUTCMinutes()).toBe(30)
  })

  it('at 02:00 IST the start of day is 18:30 UTC the previous day', () => {
    // 2026-12-30 02:00 IST = 2026-12-29 20:30 UTC.
    const d = new Date('2026-12-29T20:30:00Z')
    const start = getStartOfDayInKolkata(d)
    expect(start.getTime()).toBe(new Date('2026-12-29T18:30:00Z').getTime())
  })
})