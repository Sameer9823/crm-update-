export function escapeHtml(value: unknown): string {  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}

export function formatDate(value: Date | string | null | undefined): string {
  if (!value) return '-'
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return '-'
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

export function formatDateTime(value: Date | string | null | undefined): string {
  if (!value) return '-'
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return '-'
  return date.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

export function money(value: number | string | null | undefined, currency = 'INR'): string {
  if (value === null || value === undefined || value === '') return '-'
  const amount = Number(value)
  if (!Number.isFinite(amount)) return '-'
  return `₹${amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export interface SampleItemDetails {
  productName: string
  quantity: number | string
  uom: string
  batchCount?: number | string
  price?: number | string | null
  amount?: number | string | null
}

export interface SampleRequestDetails {
  requestId: string
  customerName: string
  customerLocation?: string | null
  customerAddress?: string | null
  contactName?: string | null
  salesPersonName?: string | null
  requestedDate: Date | string
  validityDate: Date | string
  expectedDeliveryDate?: Date | string | null
  items: SampleItemDetails[]
  instructions?: string | null
  deliveryAddress?: string | null
  projectQuantity?: number | string | null
  projectPrice?: number | string | null
  total?: number | string | null
  note?: string | null
  organizationName?: string
}

export function itemsTableHtml(items: SampleItemDetails[], options: { showPrices?: boolean; showTotals?: boolean; columns?: 'full' | 'products-only' } = {}): string {
  const { showPrices = false, showTotals = false, columns = 'full' } = options
  const showMoney = showPrices || showTotals
  const showQtyUom = columns !== 'products-only'

  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:16px 0;font-size:14px;">
      <thead>
        <tr style="background:#F5F1EA;">
          <th align="left" style="padding:10px;border:1px solid #E7DED2;font-size:13px;">Product</th>
          ${showQtyUom ? '<th align="left" style="padding:10px;border:1px solid #E7DED2;font-size:13px;white-space:nowrap;">Qty</th>' : ''}
          ${showQtyUom ? '<th align="left" style="padding:10px;border:1px solid #E7DED2;font-size:13px;white-space:nowrap;">UOM</th>' : ''}
          <th align="left" style="padding:10px;border:1px solid #E7DED2;font-size:13px;white-space:nowrap;">Batches</th>
          ${showPrices ? '<th align="left" style="padding:10px;border:1px solid #E7DED2;font-size:13px;white-space:nowrap;">Price</th>' : ''}
          ${showPrices ? '<th align="left" style="padding:10px;border:1px solid #E7DED2;font-size:13px;white-space:nowrap;">Amount</th>' : ''}
        </tr>
      </thead>
      <tbody>
        ${items.map((item) => `
          <tr>
            <td style="padding:10px;border:1px solid #E7DED2;word-break:break-word;">${escapeHtml(item.productName)}</td>
            ${showQtyUom ? `<td style="padding:10px;border:1px solid #E7DED2;white-space:nowrap;">${escapeHtml(item.quantity)}</td>` : ''}
            ${showQtyUom ? `<td style="padding:10px;border:1px solid #E7DED2;white-space:nowrap;">${escapeHtml(item.uom)}</td>` : ''}
            <td style="padding:10px;border:1px solid #E7DED2;white-space:nowrap;">${escapeHtml(item.batchCount ?? 1)}</td>
            ${showPrices ? `<td style="padding:10px;border:1px solid #E7DED2;white-space:nowrap;">${money(item.price)}</td>` : ''}
            ${showPrices ? `<td style="padding:10px;border:1px solid #E7DED2;white-space:nowrap;">${money(item.amount)}</td>` : ''}
          </tr>
        `).join('') || `<tr><td colspan="${showQtyUom ? (showPrices ? 6 : 4) : (showPrices ? 3 : 2)}" style="padding:12px;border:1px solid #E7DED2;color:#6B5D50;">No items</td></tr>`}
      </tbody>
    </table>
  `
}

export function requestDetailsHtml(details: SampleRequestDetails, options: { showPrices?: boolean; showTotals?: boolean; columns?: 'full' | 'products-only' } = {}): string {
  const { showPrices = false, showTotals = false } = options
  const showMoney = showPrices || showTotals

  return `
    <div style="background:#F5F1EA;border:1px solid #E7DED2;border-radius:8px;padding:20px;margin:24px 0;">
      <p style="margin:0 0 12px;font-size:16px;"><strong>Sample Request ${escapeHtml(details.requestId)}</strong></p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;">
        <tr>
          <td style="padding:6px 0;width:35%;color:#6B5D50;vertical-align:top;">Customer</td>
          <td style="padding:6px 0;font-weight:600;word-break:break-word;">${escapeHtml(details.customerName)}</td>
        </tr>
        <tr>
          <td style="padding:6px 0;color:#6B5D50;vertical-align:top;">Customer address</td>
          <td style="padding:6px 0;word-break:break-word;white-space:pre-wrap;">${escapeHtml(details.customerAddress || details.customerLocation || '-')}</td>
        </tr>
        <tr>
          <td style="padding:6px 0;color:#6B5D50;vertical-align:top;">Contact</td>
          <td style="padding:6px 0;word-break:break-word;">${escapeHtml(details.contactName ?? '-')}</td>
        </tr>
        <tr>
          <td style="padding:6px 0;color:#6B5D50;vertical-align:top;">Sales person</td>
          <td style="padding:6px 0;word-break:break-word;">${escapeHtml(details.salesPersonName ?? '-')}</td>
        </tr>
        <tr>
          <td style="padding:6px 0;color:#6B5D50;vertical-align:top;">Requested date</td>
          <td style="padding:6px 0;">${escapeHtml(formatDate(details.requestedDate))}</td>
        </tr>
        <tr>
          <td style="padding:6px 0;color:#6B5D50;vertical-align:top;">Validity date</td>
          <td style="padding:6px 0;">${escapeHtml(formatDate(details.validityDate))}</td>
        </tr>
        <tr>
          <td style="padding:6px 0;color:#6B5D50;vertical-align:top;">Expected delivery</td>
          <td style="padding:6px 0;">${escapeHtml(formatDate(details.expectedDeliveryDate))}</td>
        </tr>
        ${details.projectQuantity !== null && details.projectQuantity !== undefined ? `<tr><td style="padding:6px 0;color:#6B5D50;vertical-align:top;">Project quantity</td><td style="padding:6px 0;">${escapeHtml(details.projectQuantity)}</td></tr>` : ''}
        ${(showPrices || showTotals) && details.projectPrice !== null && details.projectPrice !== undefined ? `<tr><td style="padding:6px 0;color:#6B5D50;vertical-align:top;">Project price</td><td style="padding:6px 0;">${money(details.projectPrice)}</td></tr>` : ''}
      </table>

      <p style="margin:20px 0 8px;font-size:16px;"><strong>Items</strong></p>
      ${itemsTableHtml(details.items, { showPrices, columns: 'full' })}

      ${details.instructions ? `<p style="margin:16px 0 0;"><strong>Instructions:</strong><br><span style="white-space:pre-wrap;">${escapeHtml(details.instructions)}</span></p>` : ''}
      ${details.deliveryAddress ? `<p style="margin:12px 0 0;"><strong>Delivery address:</strong><br><span style="white-space:pre-wrap;">${escapeHtml(details.deliveryAddress)}</span></p>` : ''}
      ${showTotals && details.total !== null && details.total !== undefined ? `<p style="margin:16px 0 0;font-size:16px;"><strong>Total:</strong> ${money(details.total)}</p>` : ''}
      ${showMoney && details.note ? `<p style="margin:12px 0 0;font-size:14px;color:#6B5D50;"><strong>Note:</strong> ${escapeHtml(details.note)}</p>` : ''}
    </div>
  `
}