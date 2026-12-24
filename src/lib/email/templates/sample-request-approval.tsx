import 'server-only'
import { BaseTemplate, TextTemplate } from './base'
import { requestDetailsHtml, money, type SampleRequestDetails } from './sample-request-utils'

export interface SampleRequestApprovalTemplateProps extends SampleRequestDetails {
  managerEmail: string
  approveUrl: string
  rejectUrl: string
}

export function SampleRequestApprovalTemplate({
  requestId,
  customerName,
  managerEmail,
  approveUrl,
  rejectUrl,
  ...details
}: SampleRequestApprovalTemplateProps): { html: string; text: string } {
  const html = BaseTemplate({
    title: `Approval needed: Sample Request ${requestId} - ${customerName}`,
    preheader: `Please approve or reject sample request ${requestId} for ${customerName}`,
    children: `
      <p>Hello,</p>
      <p>A sample request needs your approval. Please review the details below and choose <strong>Approve</strong> or <strong>Reject</strong>.</p>
      ${requestDetailsHtml({ requestId, customerName, ...details }, { showPrices: true, showTotals: true })}
      <p style="font-size:14px;color:#475569;">This link expires in 7 days and can be used once. If you did not expect this request, you can ignore this email.</p>
    `,
    cta: { text: 'Approve request', url: approveUrl },
    secondaryCta: { text: 'Reject request', url: rejectUrl },
  })

  const itemsText = details.items
    .map((item) => `- ${item.productName}: ${item.quantity} ${item.uom} (${item.batchCount ?? 1} batch(es))${item.price != null || item.amount != null ? ` — ${money(item.price)} / ${money(item.amount)}` : ''}`)
    .join('\n') || '- No items'

  const text = TextTemplate({
    title: `Approval needed: Sample Request ${requestId} - ${customerName}`,
    children: `Hello,\n\nA sample request needs your approval. Please review the details below and choose Approve or Reject.\n\nRequest ID: ${requestId}\nCustomer: ${customerName}\nLocation: ${details.customerLocation || '-'}\nContact: ${details.contactName || '-'}\nSales person: ${details.salesPersonName || '-'}\nRequested: ${new Date(details.requestedDate).toLocaleDateString('en-GB')}\nValidity: ${new Date(details.validityDate).toLocaleDateString('en-GB')}\nExpected delivery: ${details.expectedDeliveryDate ? new Date(details.expectedDeliveryDate).toLocaleDateString('en-GB') : '-'}\n\nItems:\n${itemsText}\n\nTotal: ${money(details.total)}\n\n${details.instructions ? `Instructions: ${details.instructions}\n` : ''}${details.deliveryAddress ? `Delivery address: ${details.deliveryAddress}\n` : ''}`,
    cta: { text: 'Approve request', url: approveUrl },
  })

  return { html, text }
}