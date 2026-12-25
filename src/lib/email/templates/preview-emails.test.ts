import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'vitest'

import { PasswordResetTemplate } from './password-reset'
import { UserInviteTemplate } from './user-invite'
import { LeadAssignedTemplate } from './lead-assigned'
import { DealStageChangedTemplate } from './deal-stage-changed'
import { DailyReportReminderTemplate } from './daily-report-reminder'
import { FieldVisitAssignedTemplate } from './field-visit-assigned'
import { AIReportReadyTemplate } from './ai-report-ready'
import { FileSharedTemplate } from './file-shared'
import { MentionNotificationTemplate } from './mention-notification'
import { IntroductionMailTemplate } from './introduction-mail'
import { SampleRequestApprovalTemplate } from './sample-request-approval'
import { SampleRequestTeamTemplate } from './sample-request-team'
import { SampleRequestRejectedTemplate } from './sample-request-rejected'
import { SampleRequestDispatchedTemplate } from './sample-request-dispatched'
import { QuotationMailTemplate } from './quotation-mail'
import { QuotationApprovalTemplate } from './quotation-approval'
import type { SampleRequestDetails, SampleItemDetails } from './sample-request-utils'

const date = new Date('2026-12-25T10:00:00Z')
const item: SampleItemDetails = {
  productName: 'Industrial Valve DN200',
  quantity: 12,
  uom: 'Nos',
  batchCount: 2,
  price: 12500,
  amount: 150000,
}

const sampleDetails: SampleRequestDetails = {
  requestId: 'SR-2026-0042',
  customerName: 'Acme Manufacturing Pvt Ltd',
  customerLocation: 'Plot 42, Industrial Area, Pune',
  contactName: 'Ramesh Kumar',
  salesPersonName: 'Amit Sharma',
  requestedDate: date,
  validityDate: new Date('2027-01-24T00:00:00Z'),
  expectedDeliveryDate: new Date('2027-01-10T00:00:00Z'),
  items: [item],
  instructions: 'Please deliver to the main gate.',
  deliveryAddress: 'Plot 42, Industrial Area, Pune',
  projectQuantity: 100,
  projectPrice: 1250000,
  total: 150000,
  note: 'Fragile - handle with care.',
  organizationName: 'Kawman ExAct',
}

const entries: Array<[string, { html: string }]> = [
  ['01-password-reset', PasswordResetTemplate({ resetUrl: 'https://crm.example.com/reset?token=abc123', userName: 'Ramesh', expiresInHours: 24 })],
  ['02-user-invite', UserInviteTemplate({ loginUrl: 'https://crm.example.com/login', userName: 'Priya', tempPassword: 'Temp@1234', organizationName: 'Kawman ExAct', invitedByName: 'Amit Sharma' })],
  ['03-lead-assigned', LeadAssignedTemplate({ leadName: 'Acme Manufacturing', leadCompany: 'Acme Manufacturing Pvt Ltd', assignedByName: 'Amit Sharma', leadUrl: 'https://crm.example.com/leads/1', organizationName: 'Kawman ExAct' })],
  ['04-deal-stage-changed', DealStageChangedTemplate({ dealName: 'Acme - Valve Supply', dealValue: 1500000, currency: 'INR', fromStage: 'NEW', toStage: 'INTRODUCTION', changedByName: 'Amit Sharma', dealUrl: 'https://crm.example.com/deals/1', organizationName: 'Kawman ExAct' })],
  ['05-daily-report-reminder', DailyReportReminderTemplate({ userName: 'Priya', date, reportUrl: 'https://crm.example.com/reports/1', organizationName: 'Kawman ExAct' })],
  ['06-field-visit-assigned', FieldVisitAssignedTemplate({ visitTitle: 'Site Inspection - Pune', companyName: 'Acme Manufacturing', address: 'Plot 42, Industrial Area, Pune', scheduledAt: date, assignedByName: 'Amit Sharma', visitUrl: 'https://crm.example.com/visits/1', organizationName: 'Kawman ExAct' })],
  ['07-ai-report-ready', AIReportReadyTemplate({ reportTitle: 'Q4 Sales Performance', reportType: 'sales', generatedByName: 'Kawman ExAct AI', reportUrl: 'https://crm.example.com/reports/q4', organizationName: 'Kawman ExAct', summary: 'Revenue grew 18% quarter over quarter.' })],
  ['08-file-shared', FileSharedTemplate({ fileName: 'Quotation-Q1.pdf', fileType: 'application/pdf', fileSize: 245760, sharedByName: 'Amit Sharma', permission: 'EDITOR', fileUrl: 'https://crm.example.com/files/1', organizationName: 'Kawman ExAct', message: 'Please review the quotation.' })],
  ['09-mention-notification', MentionNotificationTemplate({ mentionedByName: 'Priya', contextType: 'comment', contextTitle: 'Deal: Acme - Valve Supply', contextPreview: 'Could we push the delivery date?', contextUrl: 'https://crm.example.com/deals/1', organizationName: 'Kawman ExAct' })],
  ['10-introduction-mail', IntroductionMailTemplate({ customerName: 'Acme Manufacturing Pvt Ltd', contactName: 'Ramesh Kumar', opportunityName: 'Acme - Valve Supply', productName: 'Industrial Valve DN200', salespersonName: 'Amit Sharma', salespersonEmail: 'amit@kawmanexact.com', organizationName: 'Kawman ExAct', customMessage: 'We are looking for a long-term supply partner.', dealUrl: 'https://crm.example.com/deals/1' })],
  ['11-sample-request-approval', SampleRequestApprovalTemplate({ ...sampleDetails, managerEmail: 'meera@kawmanexact.com', approveUrl: 'https://crm.example.com/approve/sr1', rejectUrl: 'https://crm.example.com/reject/sr1' })],
  ['12-sample-request-team', SampleRequestTeamTemplate({ ...sampleDetails, approverName: 'Meera Patel', approvedAt: date, requestUrl: 'https://crm.example.com/sr/1' })],
  ['13-sample-request-rejected', SampleRequestRejectedTemplate({ ...sampleDetails, rejectedByName: 'Meera Patel', rejectedAt: date, reason: 'Cannot meet the requested delivery date.', requestUrl: 'https://crm.example.com/sr/1' })],
  ['14-sample-request-dispatched', SampleRequestDispatchedTemplate({ ...sampleDetails, courierName: 'Blue Dart', docketNo: 'DKT-12345', transportMode: 'Ground', dispatchedAt: date, requestUrl: 'https://crm.example.com/sr/1' })],
  ['15-quotation-mail', QuotationMailTemplate({ quotationNumber: 'QT-2026-0042', customerName: 'Acme Manufacturing Pvt Ltd', totalAmount: 1500000, message: 'Please review the attached quotation for the valve supply.' })],
  ['16-quotation-approval', QuotationApprovalTemplate({ sellerName: 'Kawman ExAct', sellerAddress: 'Mumbai, India', sellerPhone: '+91 22 0000 0000', sellerEmail: 'sales@kawmanexact.com', sellerGstin: '27AAAAA0000A1Z5', quotationId: 'QT-2026-0042', quotationDate: date, validityDate: new Date('2027-01-24T00:00:00Z'), customerName: 'Acme Manufacturing Pvt Ltd', customerLocation: 'Plot 42, Industrial Area, Pune', customerState: 'Maharashtra', salespersonName: 'Amit Sharma', items: [{ productName: 'Industrial Valve DN200', hsnCode: '84818090', quantity: 12, unit: 'Nos', unitPrice: 12500, gstRate: 18, gstAmount: 45000, totalAmount: 195000 }], subtotal: 150000, gstAmount: 45000, total: 195000, termsSnapshot: 'Delivery within 30 days. Payment 50% advance.', approveUrl: 'https://crm.example.com/approve/qt1', rejectUrl: 'https://crm.example.com/reject/qt1' })],
]

describe('email preview generation', () => {
  it('writes all template HTML files', () => {
    const outDir = path.join(process.cwd(), 'email-preview')
    fs.mkdirSync(outDir, { recursive: true })

    const cards = entries.map(([id, { html }]) => {
      fs.writeFileSync(path.join(outDir, `${id}.html`), html)
      return `<div class="card"><a href="${id}.html" target="_blank">${id}</a></div>`
    }).join('\n')

    const index = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Email Previews</title>
<style>body{font-family:system-ui;background:#F5F1EA;padding:24px;}h1{color:#5A3420;} .card{display:inline-block;margin:8px;padding:12px 16px;background:#fff;border:1px solid #E7DED2;border-radius:6px;} a{color:#5A3420;}</style></head>
<body><h1>Email Previews</h1>${cards}</body></html>`
    fs.writeFileSync(path.join(outDir, 'index.html'), index)

    expect(entries.length).toBe(16)
    expect(fs.readdirSync(outDir).filter((f) => f.endsWith('.html')).length).toBeGreaterThanOrEqual(17)
  })
})
