import 'server-only'
import { BaseTemplate, TextTemplate } from './base'
import { requestDetailsHtml, type SampleRequestDetails, escapeHtml } from './sample-request-utils'

export interface SampleRequestTeamTemplateProps extends SampleRequestDetails {
  approverName: string
  approvedAt: Date | string
  requestUrl: string
}

export function SampleRequestTeamTemplate({
  requestId,
  customerName,
  approverName,
  approvedAt,
  requestUrl,
  ...details
}: SampleRequestTeamTemplateProps): { html: string; text: string } {
  const html = BaseTemplate({
    title: `Approved: prepare Sample Request ${requestId} - ${customerName}`,
    preheader: `Sample request ${requestId} for ${customerName} was approved by ${approverName}`,
    children: `
      <p>Hello team,</p>
      <p><strong>${escapeHtml(approverName)}</strong> approved sample request <strong>${escapeHtml(requestId)}</strong> for <strong>${escapeHtml(customerName)}</strong> on <strong>${escapeHtml(new Date(approvedAt).toLocaleDateString('en-GB'))}</strong>.</p>
      <p>Please prepare the sample and move the request to in-process when you are ready.</p>
      ${requestDetailsHtml({ requestId, customerName, ...details })}
    `,
    cta: { text: 'View request', url: requestUrl },
  })

  const text = TextTemplate({
    title: `Approved: prepare Sample Request ${requestId} - ${customerName}`,
    children: `Hello team,\n\n${approverName} approved sample request ${requestId} for ${customerName} on ${new Date(approvedAt).toLocaleDateString('en-GB')};\n\nPlease prepare the sample and move the request to in-process when you are ready.\n\nRequest ID: ${requestId}\nCustomer: ${customerName}\nLocation: ${details.customerLocation || '-'}\nContact: ${details.contactName || '-'}\nSales person: ${details.salesPersonName || '-'}\nRequested: ${new Date(details.requestedDate).toLocaleDateString('en-GB')}\nValidity: ${new Date(details.validityDate).toLocaleDateString('en-GB')}\nExpected delivery: ${details.expectedDeliveryDate ? new Date(details.expectedDeliveryDate).toLocaleDateString('en-GB') : '-'}\n\nItems:\n${details.items.map((item) => `- ${item.productName}: ${item.quantity} ${item.uom} (${item.batchCount ?? 1} batch(es))`).join('\n') || '- No items'}\n\n${details.instructions ? `Instructions: ${details.instructions}\n` : ''}${details.deliveryAddress ? `Delivery address: ${details.deliveryAddress}\n` : ''}`,
    cta: { text: 'View request', url: requestUrl },
  })

  return { html, text }
}