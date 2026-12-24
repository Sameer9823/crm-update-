import 'server-only'
import { BaseTemplate, TextTemplate } from './base'
import { requestDetailsHtml, escapeHtml, type SampleRequestDetails } from './sample-request-utils'

export interface SampleRequestRejectedTemplateProps extends SampleRequestDetails {
  rejectedByName: string
  rejectedAt: Date | string
  reason: string
  requestUrl: string
}

export function SampleRequestRejectedTemplate({
  requestId,
  customerName,
  rejectedByName,
  rejectedAt,
  reason,
  requestUrl,
  ...details
}: SampleRequestRejectedTemplateProps): { html: string; text: string } {
  const html = BaseTemplate({
    title: `Rejected: Sample Request ${requestId} - ${customerName}`,
    preheader: `Sample request ${requestId} for ${customerName} was rejected`,
    children: `
      <p>Hello,</p>
      <p>Sample request <strong>${escapeHtml(requestId)}</strong> for <strong>${escapeHtml(customerName)}</strong> was rejected by <strong>${escapeHtml(rejectedByName)}</strong> on <strong>${escapeHtml(new Date(rejectedAt).toLocaleDateString('en-GB'))}</strong>.</p>
      <div style="background:#fef2f2;border:1px solid #fecaca;border-radius:8px;padding:16px;margin:20px 0;">
        <p style="margin:0;"><strong>Reason:</strong> ${escapeHtml(reason)}</p>
      </div>
      ${requestDetailsHtml({ requestId, customerName, ...details })}
    `,
    cta: { text: 'View request', url: requestUrl },
  })

  const text = TextTemplate({
    title: `Rejected: Sample Request ${requestId} - ${customerName}`,
    children: `Hello,\n\nSample request ${requestId} for ${customerName} was rejected by ${rejectedByName} on ${new Date(rejectedAt).toLocaleDateString('en-GB')}.\n\nReason: ${reason}\n\nRequest ID: ${requestId}\nCustomer: ${customerName}\nLocation: ${details.customerLocation || '-'}\nContact: ${details.contactName || '-'}\nSales person: ${details.salesPersonName || '-'}\nRequested: ${new Date(details.requestedDate).toLocaleDateString('en-GB')}\nValidity: ${new Date(details.validityDate).toLocaleDateString('en-GB')}\nExpected delivery: ${details.expectedDeliveryDate ? new Date(details.expectedDeliveryDate).toLocaleDateString('en-GB') : '-'}\n\nItems:\n${details.items.map((item) => `- ${item.productName}: ${item.quantity} ${item.uom} (${item.batchCount ?? 1} batch(es))`).join('\n') || '- No items'}\n\n${details.instructions ? `Instructions: ${details.instructions}\n` : ''}${details.deliveryAddress ? `Delivery address: ${details.deliveryAddress}\n` : ''}`,
    cta: { text: 'View request', url: requestUrl },
  })

  return { html, text }
}