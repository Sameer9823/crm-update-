export function isUniqueConstraintError(err: unknown, constraint?: string): boolean {
  if (!err || typeof err !== 'object') return false
  const e = err as Record<string, unknown>
  if (e.code !== 'P2002') return false
  const meta = e.meta as Record<string, unknown> | undefined
  if (!meta) return false
  const driverAdapterError = meta.driverAdapterError as Record<string, unknown> | undefined
  if (!driverAdapterError) return false
  const cause = driverAdapterError.cause as Record<string, unknown> | undefined
  if (!cause) return false
  const causeConstraint = cause.constraint as string | undefined
  if (constraint) return causeConstraint === constraint
  return !!causeConstraint
}
