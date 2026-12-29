import 'server-only'
import { BaseTemplate, TextTemplate } from './base'

function money(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === '') return '-'
  const amount = Number(value)
  if (!Number.isFinite(amount)) return '-'
  return `₹${amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export interface QuotationMailTemplateProps {
  quotationNumber: string
  customerName: string
  totalAmount: number | string | null
  message?: string | null
  quoteTo?: string | null
  deliverTo?: string | null
}

export function QuotationMailTemplate({
  quotationNumber,
  customerName,
  totalAmount,
  message,
  quoteTo,
  deliverTo,
}: QuotationMailTemplateProps): { html: string; text: string } {
  const safeMessage = String(message ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/\n/g, '<br>')

  const html = BaseTemplate({
    title: `Quotation ${escapeHtml(quotationNumber)}`,
    preheader: `Quotation ${escapeHtml(quotationNumber)} for ${escapeHtml(customerName)}`,
    children: `
      <p style="margin:0 0 16px;">Dear ${escapeHtml(customerName)},</p>
      <p style="margin:0 0 16px;">${safeMessage || 'Please find the quotation attached for your review.'}</p>
      <div style="background:#F5F1EA;border:1px solid #E7DED2;border-radius:8px;padding:20px;margin:24px 0;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;">
          <tr><td style="padding:4px 0;color:#6B5D50;width:35%;">Quotation</td><td style="padding:4px 0;font-weight:600;">${escapeHtml(quotationNumber)}</td></tr>
          <tr><td style="padding:4px 0;color:#6B5D50;">Customer</td><td style="padding:4px 0;font-weight:600;">${escapeHtml(customerName)}</td></tr>
          ${quoteTo ? `<tr><td style="padding:4px 0;color:#6B5D50;">Quote To</td><td style="padding:4px 0;white-space:pre-line;">${escapeHtml(quoteTo)}</td></tr>` : ''}
          ${deliverTo ? `<tr><td style="padding:4px 0;color:#6B5D50;">Deliver To</td><td style="padding:4px 0;white-space:pre-line;">${escapeHtml(deliverTo)}</td></tr>` : ''}
          <tr><td style="padding:4px 0;color:#6B5D50;">Total</td><td style="padding:4px 0;font-weight:600;color:#5A3420;">${money(totalAmount)}</td></tr>
        </table>
      </div>
      <p style="margin:0;font-size:14px;color:#6B5D50;">The full quotation, including line items and terms, is attached as a PDF.</p>
    `,
  })

  const text = TextTemplate({
    title: `Quotation ${quotationNumber}`,
    children: `Dear ${customerName},\n\n${safeMessage.replace(/<[^>]+>/g, ' ') || 'Please find the quotation attached for your review.'}\n\nQuotation: ${quotationNumber}\nCustomer: ${customerName}\n${quoteTo ? `Quote To: ${quoteTo}\n` : ''}${deliverTo ? `Deliver To: ${deliverTo}\n` : ''}Total: ${money(totalAmount)}\n\nThe full quotation, including line items and terms, is attached as a PDF.`,
  })

  return { html, text }
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}
