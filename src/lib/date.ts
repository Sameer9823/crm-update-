const KOLKATA = 'Asia/Kolkata'

/** Start of the day in the Asia/Kolkata timezone, returned as a UTC instant.
 *  Midnight IST = 18:30 UTC the day before the India calendar date.
 *  Use this for timestamp range filters (gte/lt), not for date-only display. */
export function getStartOfDayInKolkata(date: Date = new Date()): Date {
  const [month, day, year] = date
    .toLocaleString('en-US', { timeZone: KOLKATA, year: 'numeric', month: '2-digit', day: '2-digit' })
    .split('/')
  const utcMidnight = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)))
  // India is UTC+5:30, so midnight IST is 5h30m before UTC midnight of the India date.
  return new Date(utcMidnight.getTime() - 5 * 60 * 60 * 1000 - 30 * 60 * 1000)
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