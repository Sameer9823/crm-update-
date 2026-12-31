'use server'

import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/db'
import { requireApiSession } from '@/lib/session'
import { validateCsrf } from '@/lib/csrf'
import { buildPreview, buildTemplateCsv, parseCustomerFile, type CustomerImportRow } from '@/lib/customer-import'
import { fetchExistingForImport, importCustomersCore, type ImportResult } from '@/services/customer-import.service'

const IMPORT_PERMISSIONS = ['companies.create', 'contacts.create'] as const

function hasImportPermissions(permissions: string[]): boolean {
  return IMPORT_PERMISSIONS.every((p) => permissions.includes(p))
}

async function assertImportAllowed(permissions: string[]): Promise<void> {
  if (!hasImportPermissions(permissions)) {
    throw new Error('You do not have permission to import customers.')
  }
}

export interface PreviewResult {
  rows: CustomerImportRow[]
  counts: { new: number; duplicate: number; invalid: number }
  error?: string
}

export async function downloadCustomerTemplateAction(): Promise<{ csv: string; error?: string }> {
  try {
    await validateCsrf()
    const session = await requireApiSession()
    await assertImportAllowed(session.user.permissions as string[])
    return { csv: buildTemplateCsv() }
  } catch (err) {
    return { csv: '', error: err instanceof Error ? err.message : 'Failed to prepare template' }
  }
}

export async function previewCustomerImportAction(file: File): Promise<PreviewResult> {
  try {
    await validateCsrf()
    const session = await requireApiSession()
    await assertImportAllowed(session.user.permissions as string[])

    const parsed = await parseCustomerFile(file)
    const { companies, contacts } = await fetchExistingForImport(prisma, session.user.organizationId)
    const rows = buildPreview(parsed, companies, contacts)
    const counts = {
      new: rows.filter((r) => r.status === 'new').length,
      duplicate: rows.filter((r) => r.status === 'duplicate').length,
      invalid: rows.filter((r) => r.status === 'invalid').length,
    }
    return { rows, counts }
  } catch (err) {
    return { rows: [], counts: { new: 0, duplicate: 0, invalid: 0 }, error: err instanceof Error ? err.message : 'Failed to process import' }
  }
}

export async function confirmCustomerImportAction(rows: CustomerImportRow[]): Promise<ImportResult & { error?: string }> {
  try {
    await validateCsrf()
    const session = await requireApiSession()
    await assertImportAllowed(session.user.permissions as string[])

    const result = await importCustomersCore(prisma, rows, {
      organizationId: session.user.organizationId,
      ownerId: session.user.id,
      actorName: session.user.name,
    })
    revalidatePath('/customers')
    return result
  } catch (err) {
    return { companiesCreated: 0, contactsCreated: 0, skipped: 0, errors: [], error: err instanceof Error ? err.message : 'Failed to import customers' }
  }
}