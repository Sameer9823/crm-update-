import { z } from 'zod'

export const INDIA_TIME_ZONE = 'Asia/Kolkata'

export function todayInIndia(): Date {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: INDIA_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
  const [year, month, day] = parts.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day))
}

export function parseDateOnly(value: string): Date | null {
  const trimmed = value.trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null
  const [year, month, day] = trimmed.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null
  }
  return date
}

export function toDateOnlyString(value: Date | string): string {
  const date = value instanceof Date ? value : parseDateOnly(value)
  if (!date) throw new Error('Invalid date')
  return `${String(date.getUTCFullYear()).padStart(4, '0')}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`
}

export function getDispatchDuration(target: Date | string, today: Date = todayInIndia()): { days: number; label: string } {
  const date = target instanceof Date ? target : parseDateOnly(target)
  if (!date) throw new Error('Invalid date')
  const todayUtc = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())
  const targetUtc = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
  const days = Math.round((targetUtc - todayUtc) / 86_400_000)

  if (days === 0) return { days, label: 'Today' }
  if (days === 1) return { days, label: '1 day from today' }
  if (days > 1) return { days, label: `${days} days from today` }
  return { days, label: `${Math.abs(days)} day${Math.abs(days) === 1 ? '' : 's'} overdue` }
}

export function isDispatchDateAllowed(value: string, today: Date = todayInIndia()): boolean {
  const date = parseDateOnly(value)
  if (!date) return false
  const todayUtc = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())
  return date.getTime() >= todayUtc
}

const estimatedDispatchDateField = z
  .string()
  .trim()
  .min(1, 'Estimated dispatch date is required')
  .refine((value) => parseDateOnly(value) !== null, 'Enter a valid date')

export function makeTakeUpSampleRequestSchema(today: Date = todayInIndia()) {
  return z.object({
    estimatedDispatchDate: estimatedDispatchDateField,
    remark: z.string().trim().max(500).optional().transform((value) => (value === '' ? undefined : value)),
  }).refine(
    (data) => isDispatchDateAllowed(data.estimatedDispatchDate, today),
    { message: 'Estimated dispatch date cannot be in the past', path: ['estimatedDispatchDate'] }
  )
}

export function makeChangeSampleDispatchDateSchema(today: Date = todayInIndia()) {
  return z.object({
    estimatedDispatchDate: estimatedDispatchDateField,
    remark: z.string().trim().min(1, 'Remark is required').max(500),
  }).refine(
    (data) => isDispatchDateAllowed(data.estimatedDispatchDate, today),
    { message: 'Estimated dispatch date cannot be in the past', path: ['estimatedDispatchDate'] }
  )
}

export const takeUpSampleRequestSchema = makeTakeUpSampleRequestSchema()
export const changeSampleDispatchDateSchema = makeChangeSampleDispatchDateSchema()