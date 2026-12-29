export interface ClientEmailSource {
  requestContactEmail?: string | null
  requestContactName?: string | null
  dealContactEmail?: string | null
  dealContactPerson?: string | null
  dealEmail?: string | null
  dealEmail2?: string | null
  companyContacts?: { name?: string | null; email?: string | null }[]
  dealOwnerEmail?: string | null
  requesterEmail?: string | null
}

export function resolveClientEmail(src: ClientEmailSource): string | null {
  if (src.requestContactEmail?.trim()) return src.requestContactEmail.trim()
  if (src.dealContactEmail?.trim()) return src.dealContactEmail.trim()
  if (src.dealEmail?.trim()) return src.dealEmail.trim()
  if (src.dealEmail2?.trim()) return src.dealEmail2.trim()
  const name = (src.requestContactName || src.dealContactPerson || '').trim().toLowerCase()
  if (name && src.companyContacts) {
    const match = src.companyContacts.find(c => c.name?.trim().toLowerCase() === name && c.email?.trim())
    if (match?.email) return match.email.trim()
  }
  return null
}

export function resolveContactName(src: ClientEmailSource): string {
  return (src.requestContactName || src.dealContactPerson || src.requestContactEmail || '').trim()
}

export function resolveCc(src: ClientEmailSource, clientEmail: string | null): string[] {
  const list: string[] = []
  const owner = src.dealOwnerEmail?.trim()
  const requester = src.requesterEmail?.trim()
  if (owner) list.push(owner)
  if (requester && requester !== owner) list.push(requester)
  return list.filter(e => e && e !== clientEmail)
}