type DbMeta = {
  driverAdapterError?: {
    cause?: {
      constraint?: string | string[] | null | undefined
    } | null | undefined
  } | null | undefined
}

export function isUniqueConstraintError(err: unknown, constraint: string): boolean {
  const meta = (err as { meta?: DbMeta })?.meta
  const constraintValue = meta?.driverAdapterError?.cause?.constraint
  if (Array.isArray(constraintValue)) {
    return constraintValue.includes(constraint)
  }
  return constraintValue === constraint
}
