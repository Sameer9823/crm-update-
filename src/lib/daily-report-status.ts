export function isMissedStatus(status: string | null | undefined): boolean {
  return status === 'MISSED' || status === 'MISSEED'
}