import 'server-only'
import { BaseTemplate, TextTemplate } from './base'
import { requestDetailsHtml, escapeHtml, type SampleRequestDetails } from './sample-request-utils'

export interface SampleRequestDispatchDateChangedTemplateProps extends SampleRequestDetails {
  changedBy: string
  oldEstimatedDispatchDate: Date | string | null
  newEstimatedDispatchDate: Date | string
  remark: string | null
  requestUrl: string
}

function formatDate(value: Date | string | null): string {
  if (!value) return 'Not set'
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return 'Not set'
  return date.toLocaleDateString('en-GB')
}

export function SampleRequestDispatchDateChangedTemplate({
  requestId,
  customerName,
  changedBy,
  oldEstimatedDispatchDate,
  newEstimatedDispatchDate,
  remark,
  requestUrl,
  ...details
}: SampleRequestDispatchDateChangedTemplateProps): { html: string; text: string } {
  const html = BaseTemplate({
    title: `Sample dispatch date updated: ${requestId} - ${customerName}`,
    preheader: `Estimated dispatch date for sample request ${requestId} has been updated`,
    children: `
      <p>Hello,</p>
      <p>The estimated dispatch date for sample request <strong>${escapeHtml(requestId)}</strong> for <strong>${escapeHtml(customerName)}</strong> was changed by <strong>${escapeHtml(changedBy)}</strong>.</p>
      <div style="background:#fffbeb;border:1px solid #fde68a;border-radius:8px;padding:16px;margin:20px 0;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;">
          <tr><td style="padding:4px 0;color:#6B5D50;">Previous estimated dispatch date</td><td style="padding:4px 0;font-weight:600;">${escapeHtml(formatDate(oldEstimatedDispatchDate))}</td></tr>
          <tr><td style="padding:4px 0;color:#6B5D50;">New estimated dispatch date</td><td style="padding:4px 0;font-weight:600;">${escapeHtml(formatDate(newEstimatedDispatchDate))}</td></tr>
          ${remark ? `<tr><td style="padding:4px 0;color:#6B5D50;">Remark</td><td style="padding:4px 0;font-weight:600;">${escapeHtml(remark)}</td></tr>` : ''}
        </table>
      </div>
      ${requestDetailsHtml({ requestId, customerName, ...details })}
    `,
    cta: { text: 'View request', url: requestUrl },
  })

  const text = TextTemplate({
    title: `Sample dispatch date updated: ${requestId} - ${customerName}`,
    children: `Hello,\n\nThe estimated dispatch date for sample request ${requestId} for ${customerName} was changed by ${changedBy}.\n\nPrevious estimated dispatch date: ${formatDate(oldEstimatedDispatchDate)}\nNew estimated dispatch date: ${formatDate(newEstimatedDispatchDate)}\n${remark ? `Remark: ${remark}\n` : ''}\nRequest ID: ${requestId}\nCustomer: ${customerName}\nLocation: ${details.customerLocation || '-'}\nContact: ${details.contactName || '-'}\nSales person: ${details.salesPersonName || '-'}\nRequested: ${new Date(details.requestedDate).toLocaleDateString('en-GB')}\nValidity: ${new Date(details.validityDate).toLocaleDateString('en-GB')}\nExpected delivery: ${details.expectedDeliveryDate ? new Date(details.expectedDeliveryDate).toLocaleDateString('en-GB') : '-'}\n\nItems:\n${details.items.map((item) => `- ${item.productName}: ${item.quantity} ${item.uom} (${item.batchCount ?? 1} batch(es))`).join('\n') || '- No items'}\n\n${details.instructions ? `Instructions: ${details.instructions}\n` : ''}${details.deliveryAddress ? `Delivery address: ${details.deliveryAddress}\n` : ''}`,
    cta: { text: 'View request', url: requestUrl },
  })

  return { html, text }
}