import 'server-only'
import { BaseTemplate, TextTemplate } from './base'

function money(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === '') return '-'
  const amount = Number(value)
  if (!Number.isFinite(amount)) return '-'
  return `₹${amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export interface QuotationApprovalTemplateProps {
  sellerName: string
  sellerAddress?: string
  sellerPhone?: string
  sellerEmail?: string
  sellerGstin?: string
  quotationId: string
  quotationDate?: Date | string | null
  validityDate?: Date | string | null
  customerName: string
  customerLocation?: string | null
  customerState?: string | null
  quoteTo?: string | null
  deliverTo?: string | null
  salespersonName?: string | null
  items: Array<{
    productName: string
    hsnCode?: string | null
    quantity: number | string
    unit?: string | null
    unitPrice?: number | string | null
    gstRate?: number | string | null
    gstAmount?: number | string | null
    totalAmount?: number | string | null
  }>
  subtotal: number | string | null
  gstAmount?: number | string | null
  total: number | string | null
  termsSnapshot?: string | null
  approveUrl: string
  rejectUrl: string
}

function fmtDate(d: Date | string | null | undefined): string {
  if (!d) return '-'
  const date = d instanceof Date ? d : new Date(d)
  if (Number.isNaN(date.getTime())) return '-'
  return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

export function QuotationApprovalTemplate({
  sellerName,
  sellerAddress,
  sellerPhone,
  sellerEmail,
  sellerGstin,
  quotationId,
  quotationDate,
  validityDate,
  customerName,
  customerLocation,
  customerState,
  quoteTo,
  deliverTo,
  salespersonName,
  items,
  subtotal,
  gstAmount,
  total,
  termsSnapshot,
  approveUrl,
  rejectUrl,
}: QuotationApprovalTemplateProps): { html: string; text: string } {
  const rows = items
    .map(
      (item, index) => `
        <tr>
          <td style="padding:8px 6px;font-size:13px;text-align:center;border-bottom:1px solid #E7DED2;">${index + 1}</td>
          <td style="padding:8px 6px;font-size:13px;border-bottom:1px solid #E7DED2;">${escapeHtml(item.productName)}</td>
          <td style="padding:8px 6px;font-size:13px;text-align:center;border-bottom:1px solid #E7DED2;">${escapeHtml(item.hsnCode ?? '—')}</td>
          <td style="padding:8px 6px;font-size:13px;text-align:center;border-bottom:1px solid #E7DED2;">${escapeHtml(item.quantity)}</td>
          <td style="padding:8px 6px;font-size:13px;text-align:center;border-bottom:1px solid #E7DED2;">${escapeHtml(item.unit ?? '—')}</td>
          <td style="padding:8px 6px;font-size:13px;text-align:right;border-bottom:1px solid #E7DED2;">${money(item.unitPrice)}</td>
          <td style="padding:8px 6px;font-size:13px;text-align:center;border-bottom:1px solid #E7DED2;">${item.gstRate != null ? Number(item.gstRate) : '-'}%</td>
          <td style="padding:8px 6px;font-size:13px;text-align:right;border-bottom:1px solid #E7DED2;">${money(item.gstAmount)}</td>
          <td style="padding:8px 6px;font-size:13px;text-align:right;border-bottom:1px solid #E7DED2;">${money(item.totalAmount)}</td>
        </tr>
      `
    )
    .join('')

  const html = BaseTemplate({
    title: `Approval needed: Quotation ${escapeHtml(quotationId)} - ${escapeHtml(customerName)}`,
    preheader: `Please approve or reject quotation ${escapeHtml(quotationId)} for ${escapeHtml(customerName)}`,
    children: `
      <p style="margin:0 0 16px;">Hello,</p>
      <p style="margin:0 0 16px;">A quotation needs your approval. Please review the details below and choose <strong>Approve</strong> or <strong>Reject</strong>.</p>

      <div style="background:#F5F1EA;border:1px solid #E7DED2;border-radius:8px;padding:20px;margin:24px 0;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;">
          <tr><td style="padding:4px 0;color:#6B5D50;width:35%;">Quotation</td><td style="padding:4px 0;font-weight:600;">${escapeHtml(quotationId)}</td></tr>
          <tr><td style="padding:4px 0;color:#6B5D50;">Date</td><td style="padding:4px 0;">${escapeHtml(fmtDate(quotationDate))}</td></tr>
          <tr><td style="padding:4px 0;color:#6B5D50;">Validity</td><td style="padding:4px 0;">${escapeHtml(fmtDate(validityDate))}</td></tr>
          <tr><td style="padding:4px 0;color:#6B5D50;">Customer</td><td style="padding:4px 0;font-weight:600;">${escapeHtml(customerName)}</td></tr>
           ${customerLocation ? `<tr><td style="padding:4px 0;color:#6B5D50;">Location</td><td style="padding:4px 0;">${escapeHtml(customerLocation)}</td></tr>` : ''}
           ${customerState ? `<tr><td style="padding:4px 0;color:#6B5D50;">State</td><td style="padding:4px 0;">${escapeHtml(customerState)}</td></tr>` : ''}
           ${quoteTo ? `<tr><td style="padding:4px 0;color:#6B5D50;">Quote To</td><td style="padding:4px 0;white-space:pre-line;">${escapeHtml(quoteTo)}</td></tr>` : ''}
           ${deliverTo ? `<tr><td style="padding:4px 0;color:#6B5D50;">Deliver To</td><td style="padding:4px 0;white-space:pre-line;">${escapeHtml(deliverTo)}</td></tr>` : ''}
           ${salespersonName ? `<tr><td style="padding:4px 0;color:#6B5D50;">Salesperson</td><td style="padding:4px 0;">${escapeHtml(salespersonName)}</td></tr>` : ''}
        </table>
      </div>

      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:16px 0;font-size:13px;">
        <thead>
          <tr style="background:#5A3420;">
            <th align="center" style="padding:8px 6px;color:#ffffff;font-size:11px;font-weight:bold;text-transform:uppercase;border:1px solid #5A3420;">S.No</th>
            <th align="left" style="padding:8px 6px;color:#ffffff;font-size:11px;font-weight:bold;text-transform:uppercase;border:1px solid #5A3420;">Product</th>
            <th align="center" style="padding:8px 6px;color:#ffffff;font-size:11px;font-weight:bold;text-transform:uppercase;border:1px solid #5A3420;">HSN/SAC</th>
            <th align="center" style="padding:8px 6px;color:#ffffff;font-size:11px;font-weight:bold;text-transform:uppercase;border:1px solid #5A3420;">Qty</th>
            <th align="center" style="padding:8px 6px;color:#ffffff;font-size:11px;font-weight:bold;text-transform:uppercase;border:1px solid #5A3420;">UOM</th>
            <th align="right" style="padding:8px 6px;color:#ffffff;font-size:11px;font-weight:bold;text-transform:uppercase;border:1px solid #5A3420;">Rate</th>
            <th align="center" style="padding:8px 6px;color:#ffffff;font-size:11px;font-weight:bold;text-transform:uppercase;border:1px solid #5A3420;">GST %</th>
            <th align="right" style="padding:8px 6px;color:#ffffff;font-size:11px;font-weight:bold;text-transform:uppercase;border:1px solid #5A3420;">GST Amt</th>
            <th align="right" style="padding:8px 6px;color:#ffffff;font-size:11px;font-weight:bold;text-transform:uppercase;border:1px solid #5A3420;">Amount</th>
          </tr>
        </thead>
        <tbody>${rows || `<tr><td colspan="9" style="padding:12px;text-align:center;color:#6B5D50;">No items</td></tr>`}</tbody>
      </table>

      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:20px;">
        <tr>
          <td width="70%"></td>
          <td width="30%" style="text-align:right;">
            <table cellpadding="0" cellspacing="0" border="0">
              <tr><td style="padding:4px 0;font-size:13px;color:#6B5D50;">Subtotal</td><td style="padding:4px 0;font-size:13px;text-align:right;">${money(subtotal)}</td></tr>
              <tr><td style="padding:4px 0;font-size:13px;color:#6B5D50;">GST</td><td style="padding:4px 0;font-size:13px;text-align:right;">${money(gstAmount)}</td></tr>
              <tr style="border-top:1px solid #5A3420;font-weight:bold;"><td style="padding:4px 0;font-size:14px;color:#5A3420;">Grand Total</td><td style="padding:4px 0;font-size:14px;text-align:right;color:#5A3420;font-weight:bold;">${money(total)}</td></tr>
            </table>
          </td>
        </tr>
      </table>

      ${termsSnapshot ? `
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:20px;border:1px solid #E7DED2;border-radius:6px;">
        <tr><td style="padding:16px;">
          <div style="font-size:13px;font-weight:bold;color:#5A3420;">Terms and Conditions</div>
          <div style="font-size:13px;color:#6B5D50;margin-top:8px;">${escapeHtml(termsSnapshot)}</div>
        </td></tr>
      </table>` : ''}

      <p style="margin:24px 0 0;font-size:14px;color:#6B5D50;">This link expires in 7 days and can be used once. If you did not expect this approval request, you can ignore this email.</p>
    `,
    cta: { text: 'Approve quotation', url: approveUrl },
    secondaryCta: { text: 'Reject quotation', url: rejectUrl },
  })

  const text = TextTemplate({
    title: `Approval needed: Quotation ${quotationId} - ${customerName}`,
    children: `Hello,\n\nA quotation needs your approval. Please review the details below and choose Approve or Reject.\n\nQuotation: ${quotationId}\nDate: ${fmtDate(quotationDate)}\nValidity: ${fmtDate(validityDate)}\nCustomer: ${customerName}\n${customerLocation ? `Location: ${customerLocation}\n` : ''}${customerState ? `State: ${customerState}\n` : ''}${salespersonName ? `Salesperson: ${salespersonName}\n` : ''}\nItems:\n${items.map((item, i) => `${i + 1}. ${item.productName} (HSN ${item.hsnCode ?? '—'}) — ${item.quantity} ${item.unit ?? ''} @ ${money(item.unitPrice)}, GST ${item.gstRate != null ? Number(item.gstRate) : '-'}%, amount ${money(item.totalAmount)}`).join('\n') || '- No items'}\n\nSubtotal: ${money(subtotal)}\nGST: ${money(gstAmount)}\nGrand Total: ${money(total)}\n\n${termsSnapshot ? `Terms and Conditions: ${termsSnapshot}\n\n` : ''}This link expires in 7 days and can be used once.`,
    cta: { text: 'Approve quotation', url: approveUrl },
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
