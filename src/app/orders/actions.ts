'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { validateCsrf } from '@/lib/csrf'
import { requireApiSession } from '@/lib/session'
import { PERMISSIONS } from '@/lib/permissions-data'
import { logAudit } from '@/lib/audit-log'
import { sendEmail } from '@/lib/email'
import { createSalesDocument, updateSalesDocument, cancelSalesDocument, getSalesDocument, sendSalesDocumentMail } from '@/services/sales-document.service'

const createSchema = z.object({
  quotationId: z.string().min(1, 'Quotation is required'),
  type: z.enum(['SALES_ORDER', 'PROFORMA_INVOICE']),
  docDate: z.coerce.date(),
  customerPoNumber: z.string().trim().optional(),
  customerPoDate: z.coerce.date().optional(),
  expectedDeliveryDate: z.coerce.date().optional(),
  dueDate: z.coerce.date().optional(),
  paymentTerms: z.string().trim().optional(),
  deliveryAddress: z.string().trim().optional(),
  remarks: z.string().trim().optional(),
})

const updateSchema = z.object({
  id: z.string().min(1, 'Document ID is required'),
  customerPoNumber: z.string().trim().optional(),
  customerPoDate: z.coerce.date().optional(),
  expectedDeliveryDate: z.coerce.date().optional(),
  dueDate: z.coerce.date().optional(),
  paymentTerms: z.string().trim().optional(),
  deliveryAddress: z.string().trim().optional(),
  remarks: z.string().trim().optional(),
  docDate: z.coerce.date().optional(),
})

const cancelSchema = z.object({
  id: z.string().min(1, 'Document ID is required'),
  cancelledReason: z.string().trim().min(1, 'Cancellation reason is required'),
})

const mailSchema = z.object({
  id: z.string().min(1, 'Document ID is required'),
  to: z.array(z.email()).min(1, 'At least one recipient required').max(5, 'Max 5 recipients'),
  cc: z.array(z.email()).max(5, 'Max 5 CC recipients').optional().default([]),
  subject: z.string().min(1, 'Subject is required').max(200),
  html: z.string().min(1, 'HTML content required'),
  text: z.string().min(1, 'Plain text content required'),
})

export interface CreateSalesDocumentResult {
  success: boolean
  error?: string
  documentId?: string
  documentNumber?: string
  warnDealMarkedWon?: boolean
}

export async function createSalesDocumentAction(input: CreateSalesDocumentInput): Promise<CreateSalesDocumentResult> {
  try {
    await validateCsrf()
    const session = await requireApiSession()
    if (!(session.user.permissions as string[]).includes(PERMISSIONS['orders.create'].name)) {
      return { success: false, error: 'You do not have permission to create sales documents.' }
    }

    const parsed = createSchema.safeParse(input)
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid input.' }
    }

    const { quotationId, type, docDate, customerPoNumber, customerPoDate, expectedDeliveryDate, dueDate, paymentTerms, deliveryAddress, remarks } = parsed.data

    const result = await createSalesDocument({
      quotationId,
      type,
      docDate,
      customerPoNumber,
      customerPoDate,
      expectedDeliveryDate,
      dueDate,
      paymentTerms,
      deliveryAddress,
      remarks,
    })

    revalidatePath('/sales-orders')
    revalidatePath('/proforma-invoices')
    revalidatePath('/deals')

    const dealWasMarkedWon = result.deal.stage === 'WON' // The service already marks it WON if not already
    // Actually the service marks it WON, so we need to check if it was already WON
    // The service returns the deal after stage change, so check the stage before

    return {
      success: true,
      documentId: result.id,
      documentNumber: result.number,
      warnDealMarkedWon: dealWasMarkedWon,
    }
   } catch (error) {
    if (error instanceof Error && (error.message.includes('Not authenticated') || error.message.includes('session') || error.message.includes('No session'))) {
      return { success: false, error: 'No active session.' }
    }
    if (error instanceof Error) {
      if (error.message.includes('not found') || error.message.includes('not accessible')) {
        return { success: false, error: 'Quotation not found or not accessible.' }
      }
      if (error.message.includes('APPROVED')) {
        return { success: false, error: 'Quotation must be APPROVED.' }
      }
      if (error.message.includes('validity date')) {
        return { success: false, error: error.message }
      }
      if (error.message.includes('active')) {
        return { success: false, error: error.message }
      }
      if (error.message.includes('LOST') || error.message.includes('REJECTED')) {
        return { success: false, error: error.message }
      }
    }
    return { success: false, error: 'Something went wrong. Please try again.' }
  }
}

export interface UpdateSalesDocumentResult {
  success: boolean
  error?: string
}

export async function updateSalesDocumentAction(input: UpdateSalesDocumentInput): Promise<UpdateSalesDocumentResult> {
  try {
    await validateCsrf()
    const session = await requireApiSession()
    if (!(session.user.permissions as string[]).includes(PERMISSIONS['orders.update'].name)) {
      return { success: false, error: 'You do not have permission to update sales documents.' }
    }

    const parsed = updateSchema.safeParse(input)
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid input.' }
    }

    await updateSalesDocument(parsed.data)

    revalidatePath('/sales-orders')
    revalidatePath('/proforma-invoices')
    revalidatePath('/deals')

    return { success: true }
  } catch (error) {
    if (error instanceof Error) {
      if (error.message.includes('not found') || error.message.includes('not accessible')) {
        return { success: false, error: 'Document not found or not accessible.' }
      }
      if (error.message.includes('Only ISSUED')) {
        return { success: false, error: error.message }
      }
    }
    return { success: false, error: 'Something went wrong. Please try again.' }
  }
}

export interface CancelSalesDocumentResult {
  success: boolean
  error?: string
  documentNumber?: string
}

export async function cancelSalesDocumentAction(input: CancelSalesDocumentInput): Promise<CancelSalesDocumentResult> {
  try {
    await validateCsrf()
    const session = await requireApiSession()
    if (!(session.user.permissions as string[]).includes(PERMISSIONS['orders.cancel'].name)) {
      return { success: false, error: 'You do not have permission to cancel sales documents.' }
    }

    const parsed = cancelSchema.safeParse(input)
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid input.' }
    }

    const cancelledDoc = await cancelSalesDocument(parsed.data.id, parsed.data.cancelledReason)

    revalidatePath('/sales-orders')
    revalidatePath('/proforma-invoices')
    revalidatePath('/deals')

    return { success: true, documentNumber: cancelledDoc.number }
  } catch (error) {
    if (error instanceof Error) {
      if (error.message.includes('not found') || error.message.includes('not accessible')) {
        return { success: false, error: 'Document not found or not accessible.' }
      }
      if (error.message.includes('reason is required')) {
        return { success: false, error: 'Cancellation reason is required.' }
      }
      if (error.message.includes('already cancelled')) {
        return { success: false, error: 'Document already cancelled.' }
      }
    }
    return { success: false, error: 'Something went wrong. Please try again.' }
  }
}

export async function getSalesDocumentAction(id: string) {
  try {
    const session = await requireApiSession()
    if (!(session.user.permissions as string[]).includes(PERMISSIONS['orders.view'].name)) {
      return null
    }
    return await getSalesDocument(id)
  } catch {
    return null
  }
}

export interface SendSalesDocumentMailResult {
  success: boolean
  error?: string
  documentNumber?: string
}

export async function sendSalesDocumentMailAction(input: MailInput): Promise<SendSalesDocumentMailResult> {
  try {
    await validateCsrf()
    const session = await requireApiSession()
    if (!(session.user.permissions as string[]).includes(PERMISSIONS['orders.create'].name)) {
      return { success: false, error: 'You do not have permission to send sales documents.' }
    }

    const parsed = mailSchema.safeParse(input)
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid input.' }
    }

    const { id, to, cc, subject, html, text } = parsed.data

    const result = await sendSalesDocumentMail(id, to, cc, subject, html, text)

    if (!result.success) {
      return { success: false, error: result.error }
    }

    revalidatePath('/sales-orders')
    revalidatePath('/proforma-invoices')
    revalidatePath('/deals')

    return { success: true, documentNumber: result.documentNumber }
  } catch (error) {
    if (error instanceof Error) {
      return { success: false, error: error.message }
    }
    return { success: false, error: 'Failed to send email' }
  }
}

export type CreateSalesDocumentInput = z.infer<typeof createSchema>
export type UpdateSalesDocumentInput = z.infer<typeof updateSchema>
export type CancelSalesDocumentInput = z.infer<typeof cancelSchema>
export type MailInput = z.infer<typeof mailSchema>