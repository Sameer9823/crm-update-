import 'server-only'
import { BaseTemplate, TextTemplate } from './base'
import { escapeHtml, type SampleRequestDetails } from './sample-request-utils'

export interface SampleRequestDispatchedTemplateProps extends SampleRequestDetails {
  courierName: string
  docketNo: string
  transportMode: string
  dispatchedAt: Date | string
  deliveryAddress?: string | null
  salesPersonPhone?: string | null
  salesPersonEmail?: string | null
}

export function SampleRequestDispatchedTemplate({
  requestId,
  customerName,
  contactName,
  courierName,
  docketNo,
  transportMode,
  dispatchedAt,
  items,
  salesPersonName,
  salesPersonPhone,
  salesPersonEmail,
  deliveryAddress,
}: SampleRequestDispatchedTemplateProps): { html: string; text: string } {
  const contact = contactName || customerName
  const salesPerson = salesPersonName || '-'
  const contactLine = [salesPerson, salesPersonPhone, salesPersonEmail].filter(Boolean).join(', ')

  const itemsHtml = items.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:16px 0;font-size:14px;">
        <thead><tr style="background:#F5F1EA;">
          <th align="left" style="padding:8px;border:1px solid #E7DED2;">Product</th>
          <th align="left" style="padding:8px;border:1px solid #E7DED2;">Qty</th>
          <th align="left" style="padding:8px;border:1px solid #E7DED2;">UOM</th>
        </tr></thead>
        <tbody>${items.map((item) => `<tr>
          <td style="padding:8px;border:1px solid #E7DED2;">${escapeHtml(item.productName)}</td>
          <td style="padding:8px;border:1px solid #E7DED2;">${escapeHtml(item.quantity)}</td>
          <td style="padding:8px;border:1px solid #E7DED2;">${escapeHtml(item.uom)}</td>
        </tr>`).join('')}</tbody>
      </table>`
    : '<p style="color:#6B5D50;">No items</p>'

  const html = BaseTemplate({
    title: `Your sample has been dispatched - ${requestId} | Kawman ExAct`,
    preheader: `Sample request ${requestId} has been dispatched`,
    children: `
      <p>Dear ${escapeHtml(contact)},</p>
      <p>We are pleased to inform you that the sample you requested has been dispatched. The details are given below.</p>
      ${itemsHtml}
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;margin:16px 0;">
        <tr><td style="padding:4px 0;color:#6B5D50;width:40%;">Dispatch date</td><td style="padding:4px 0;font-weight:600;">${escapeHtml(new Date(dispatchedAt).toLocaleDateString('en-GB'))}</td></tr>
        <tr><td style="padding:4px 0;color:#6B5D50;">Courier</td><td style="padding:4px 0;font-weight:600;">${escapeHtml(courierName)}</td></tr>
        <tr><td style="padding:4px 0;color:#6B5D50;">Docket number</td><td style="padding:4px 0;font-weight:600;">${escapeHtml(docketNo)}</td></tr>
        <tr><td style="padding:4px 0;color:#6B5D50;">Transport mode</td><td style="padding:4px 0;font-weight:600;">${escapeHtml(transportMode)}</td></tr>
        ${deliveryAddress ? `<tr><td style="padding:4px 0;color:#6B5D50;">Delivery address</td><td style="padding:4px 0;font-weight:600;white-space:pre-wrap;">${escapeHtml(deliveryAddress)}</td></tr>` : ''}
      </table>
      <p>Kindly confirm once you receive the sample. We look forward to your feedback. Please contact ${escapeHtml(contactLine)} for any queries.</p>
      <p>Warm regards,<br>Kawman ExAct Ingredients Pvt Ltd</p>
    `,
  })

  const text = TextTemplate({
    title: `Your sample has been dispatched - ${requestId} | Kawman ExAct`,
    children: `Dear ${contact},\n\nWe are pleased to inform you that the sample you requested has been dispatched. The details are given below.\n\nProducts:\n${items.map((item) => `- ${item.productName}: ${item.quantity} ${item.uom}`).join('\n') || '- No items'}\n\nDispatch date: ${new Date(dispatchedAt).toLocaleDateString('en-GB')}\nCourier: ${courierName}\nDocket number: ${docketNo}\nTransport mode: ${transportMode}\n${deliveryAddress ? `Delivery address: ${deliveryAddress}\n` : ''}\nKindly confirm once you receive the sample. We look forward to your feedback. Please contact ${contactLine} for any queries.\n\nWarm regards,\nKawman ExAct Ingredients Pvt Ltd`,
  })

  return { html, text }
}