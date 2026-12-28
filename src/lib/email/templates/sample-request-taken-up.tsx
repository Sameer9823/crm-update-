import 'server-only'
import { BaseTemplate, TextTemplate } from './base'
import { requestDetailsHtml, escapeHtml, type SampleRequestDetails } from './sample-request-utils'

export interface SampleRequestTakenUpTemplateProps extends SampleRequestDetails {
  takenUpBy: string
  estimatedDispatchDate: Date | string
  durationLabel: string
  requestUrl: string
}

export function SampleRequestTakenUpTemplate({
  requestId,
  customerName,
  takenUpBy,
  estimatedDispatchDate,
  durationLabel,
  requestUrl,
  ...details
}: SampleRequestTakenUpTemplateProps): { html: string; text: string } {
  const html = BaseTemplate({
    title: `Sample in process: ${requestId} - ${customerName}`,
    preheader: `Sample request ${requestId} for ${customerName} has been taken up`,
    children: `
      <p>Hello,</p>
      <p>Sample request <strong>${escapeHtml(requestId)}</strong> for <strong>${escapeHtml(customerName)}</strong> has been taken up by <strong>${escapeHtml(takenUpBy)}</strong>.</p>
      <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:16px;margin:20px 0;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;">
          <tr><td style="padding:4px 0;color:#6B5D50;">Estimated dispatch date</td><td style="padding:4px 0;font-weight:600;">${escapeHtml(new Date(estimatedDispatchDate).toLocaleDateString('en-GB'))}</td></tr>
          <tr><td style="padding:4px 0;color:#6B5D50;">Duration</td><td style="padding:4px 0;font-weight:600;">${escapeHtml(durationLabel)}</td></tr>
          ${details.note ? `<tr><td style="padding:4px 0;color:#6B5D50;">Remark</td><td style="padding:4px 0;font-weight:600;">${escapeHtml(details.note)}</td></tr>` : ''}
        </table>
      </div>
      ${requestDetailsHtml({ requestId, customerName, ...details })}
    `,
    cta: { text: 'View request', url: requestUrl },
  })

  const text = TextTemplate({
    title: `Sample in process: ${requestId} - ${customerName}`,
    children: `Hello,\n\nSample request ${requestId} for ${customerName} has been taken up by ${takenUpBy}.\n\nEstimated dispatch date: ${new Date(estimatedDispatchDate).toLocaleDateString('en-GB')}\nDuration: ${durationLabel}\n${details.note ? `Remark: ${details.note}\n` : ''}\nRequest ID: ${requestId}\nCustomer: ${customerName}\nLocation: ${details.customerLocation || '-'}\nContact: ${details.contactName || '-'}\nSales person: ${details.salesPersonName || '-'}\nRequested: ${new Date(details.requestedDate).toLocaleDateString('en-GB')}\nValidity: ${new Date(details.validityDate).toLocaleDateString('en-GB')}\nExpected delivery: ${details.expectedDeliveryDate ? new Date(details.expectedDeliveryDate).toLocaleDateString('en-GB') : '-'}\n\nItems:\n${details.items.map((item) => `- ${item.productName}: ${item.quantity} ${item.uom} (${item.batchCount ?? 1} batch(es))`).join('\n') || '- No items'}\n\n${details.instructions ? `Instructions: ${details.instructions}\n` : ''}${details.deliveryAddress ? `Delivery address: ${details.deliveryAddress}\n` : ''}`,
    cta: { text: 'View request', url: requestUrl },
  })

  return { html, text }
}