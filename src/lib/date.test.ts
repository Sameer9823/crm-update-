import { describe, expect, it } from 'vitest'
import { formatKolkataDate, getStartOfDayInKolkata } from './date'

describe('Asia/Kolkata date helpers', () => {
  it('computes the Kolkata calendar date even when it is still the previous day in UTC', () => {
    // 2026-12-29 18:30 UTC is already 2026-12-30 00:00 IST.
    const d = new Date('2026-12-29T18:30:00Z')

    expect(formatKolkataDate(d)).toBe('2026-12-30')
    expect(getStartOfDayInKolkata(d).toISOString().slice(0, 10)).toBe('2026-12-30')
    expect(getStartOfDayInKolkata(d).getUTCHours()).toBe(0)
    expect(getStartOfDayInKolkata(d).getUTCMinutes()).toBe(0)
    expect(getStartOfDayInKolkata(d).getUTCSeconds()).toBe(0)
  })

  it('keeps the same calendar date when it is the same day in Kolkata', () => {
    const d = new Date('2026-12-29T10:00:00Z')
    expect(formatKolkataDate(d)).toBe('2026-12-29')
    expect(getStartOfDayInKolkata(d).toISOString().slice(0, 10)).toBe('2026-12-29')
  })
})