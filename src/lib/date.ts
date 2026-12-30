const KOLKATA = 'Asia/Kolkata'

/** Start of the day in Asia/Kolkata, returned as a UTC instant.
 *  Midnight IST = 18:30 UTC the day before the India calendar date.
 *  Use for timestamp range filters (gte/lt) on DateTime columns. */
export function getStartOfDayInKolkata(date: Date = new Date()): Date {
  const [month, day, year] = date
    .toLocaleString('en-US', { timeZone: KOLKATA, year: 'numeric', month: '2-digit', day: '2-digit' })
    .split('/')
  const utcMidnight = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)))
  return new Date(utcMidnight.getTime() - 5 * 60 * 60 * 1000 - 30 * 60 * 1000)
}

/** UTC midnight of the Asia/Kolkata calendar date.
 *  Use for @db.Date columns so the stored date matches the India calendar date.
 *  Example: 02:00 IST on Dec 30 -> 2026-12-30T00:00:00Z (not 2026-12-29T18:30:00Z). */
export function getUtcMidnightOfIndiaDate(date: Date = new Date()): Date {
  const [month, day, year] = date
    .toLocaleString('en-US', { timeZone: KOLKATA, year: 'numeric', month: '2-digit', day: '2-digit' })
    .split('/')
  return new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)))
}

/** ISO date (YYYY-MM-DD) in the Asia/Kolkata timezone. */
export function formatKolkataDate(date: Date): string {
  return date.toLocaleString('en-CA', {
    timeZone: KOLKATA,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).replace(/\//g, '-')
}

/** Previous India calendar date as UTC midnight. */
export function getYesterdayInKolkata(date: Date = new Date()): Date {
  const [month, day, year] = date
    .toLocaleString('en-US', { timeZone: KOLKATA, year: 'numeric', month: '2-digit', day: '2-digit' })
    .split('/')
  const d = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)))
  d.setUTCDate(d.getUTCDate() - 1)
  return d
}

/** Start of the India week (Monday) as UTC midnight. */
export function getWeekStartInKolkata(date: Date = new Date()): Date {
  const [month, day, year] = date
    .toLocaleString('en-US', { timeZone: KOLKATA, year: 'numeric', month: '2-digit', day: '2-digit' })
    .split('/')
  const d = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)))
  const indiaDay = d.getUTCDay() // 0=Sun, 1=Mon, ... 6=Sat
  const daysSinceMonday = (indiaDay + 6) % 7
  d.setUTCDate(d.getUTCDate() - daysSinceMonday)
  return d
}

/** Start of the India month (1st) as UTC midnight. */
export function getMonthStartInKolkata(date: Date = new Date()): Date {
  const [month, day, year] = date
    .toLocaleString('en-US', { timeZone: KOLKATA, year: 'numeric', month: '2-digit', day: '2-digit' })
    .split('/')
  return new Date(Date.UTC(Number(year), Number(month) - 1, 1))
}

/** End of the India date (23:59:59.999) as a UTC instant. */
export function endOfDayForDate(date: Date = new Date()): Date {
  const start = getUtcMidnightOfIndiaDate(date)
  return new Date(start.getTime() + 24 * 60 * 60 * 1000 - 1)
}
