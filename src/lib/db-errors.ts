/** Determines whether a Prisma error is a P2002 unique constraint violation
 *  for a specific constraint name. Works with @prisma/adapter-pg which does
 *  not populate meta.target; instead the constraint name lives under
 *  meta.driverAdapterError.cause.constraint. */
export function isUniqueConstraintError(err: unknown, constraint: string): boolean {
  if (!err || typeof err !== 'object') return false
  const e = err as { code?: string; meta?: unknown }
  if (e.code !== 'P2002') return false
  const meta = e.meta as { driverAdapterError?: { cause?: { constraint?: string | null } } } | null | undefined
  return meta?.driverAdapterError?.cause?.constraint === constraint
}
