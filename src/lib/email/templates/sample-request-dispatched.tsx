import 'server-only'
import { BaseTemplate, TextTemplate } from './base'
import { requestDetailsHtml, escapeHtml, type SampleRequestDetails } from './sample-request-utils'

export interface SampleRequestDispatchedTemplateProps extends SampleRequestDetails {
  courierName: string
  docketNo: string
  transportMode: string
  dispatchedAt: Date | string
  requestUrl: string
}

export function SampleRequestDispatchedTemplate({
  requestId,
  customerName,
  courierName,
  docketNo,
  transportMode,
  dispatchedAt,
  requestUrl,
  ...details
}: SampleRequestDispatchedTemplateProps): { html: string; text: string } {
  const html = BaseTemplate({
    title: `Sample dispatched: ${requestId} - ${customerName}`,
    preheader: `Sample request ${requestId} for ${customerName} was dispatched via ${courierName}`,
    children: `
      <p>Hello,</p>
      <p>Sample request <strong>${escapeHtml(requestId)}</strong> for <strong>${escapeHtml(customerName)}</strong> has been dispatched.</p>
      <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:16px;margin:20px 0;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;">
          <tr><td style="padding:4px 0;color:#6B5D50;">Courier</td><td style="padding:4px 0;font-weight:600;">${escapeHtml(courierName)}</td></tr>
          <tr><td style="padding:4px 0;color:#6B5D50;">Docket number</td><td style="padding:4px 0;font-weight:600;">${escapeHtml(docketNo)}</td></tr>
          <tr><td style="padding:4px 0;color:#6B5D50;">Transport mode</td><td style="padding:4px 0;font-weight:600;">${escapeHtml(transportMode)}</td></tr>
          <tr><td style="padding:4px 0;color:#6B5D50;">Dispatched at</td><td style="padding:4px 0;font-weight:600;">${escapeHtml(new Date(dispatchedAt).toLocaleString('en-GB'))}</td></tr>
        </table>
      </div>
      ${requestDetailsHtml({ requestId, customerName, ...details })}
    `,
    cta: { text: 'View request', url: requestUrl },
  })

  const text = TextTemplate({
    title: `Sample dispatched: ${requestId} - ${customerName}`,
    children: `Hello,\n\nSample request ${requestId} for ${customerName} has been dispatched.\n\nCourier: ${courierName}\nDocket number: ${docketNo}\nTransport mode: ${transportMode}\nDispatched at: ${new Date(dispatchedAt).toLocaleString('en-GB')}\n\nRequest ID: ${requestId}\nCustomer: ${customerName}\nLocation: ${details.customerLocation || '-'}\nContact: ${details.contactName || '-'}\nSales person: ${details.salesPersonName || '-'}\nRequested: ${new Date(details.requestedDate).toLocaleDateString('en-GB')}\nValidity: ${new Date(details.validityDate).toLocaleDateString('en-GB')}\nExpected delivery: ${details.expectedDeliveryDate ? new Date(details.expectedDeliveryDate).toLocaleDateString('en-GB') : '-'}\n\nItems:\n${details.items.map((item) => `- ${item.productName}: ${item.quantity} ${item.uom} (${item.batchCount ?? 1} batch(es))`).join('\n') || '- No items'}\n\n${details.instructions ? `Instructions: ${details.instructions}\n` : ''}${details.deliveryAddress ? `Delivery address: ${details.deliveryAddress}\n` : ''}`,
    cta: { text: 'View request', url: requestUrl },
  })

  return { html, text }
}