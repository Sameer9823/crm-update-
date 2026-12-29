const KOLKATA = 'Asia/Kolkata'

/** Start of the day in the Asia/Kolkata timezone, returned as a UTC-midnight Date. */
export function getStartOfDayInKolkata(date: Date = new Date()): Date {
  const [month, day, year] = date
    .toLocaleString('en-US', { timeZone: KOLKATA, year: 'numeric', month: '2-digit', day: '2-digit' })
    .split('/')
  return new Date(`${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}T00:00:00Z`)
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