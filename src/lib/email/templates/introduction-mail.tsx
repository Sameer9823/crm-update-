import 'server-only'
import { BaseTemplate, TextTemplate } from './base'

export interface IntroductionMailTemplateProps {
  customerName: string
  contactName: string
  opportunityName: string
  productName: string
  salespersonName: string
  salespersonEmail: string
  organizationName: string
  customMessage?: string
  dealUrl: string
}

export function IntroductionMailTemplate({
  customerName,
  contactName,
  opportunityName,
  productName,
  salespersonName,
  salespersonEmail,
  organizationName,
  customMessage,
  dealUrl,
}: IntroductionMailTemplateProps): { html: string; text: string } {
  const html = BaseTemplate({
    title: 'Product Introduction',
    preheader: `Introduction from ${salespersonName} at ${organizationName}`,
    children: `
      <p>Dear ${contactName},</p>
      
      <p>Thank you for your interest in our products. <strong>${salespersonName}</strong> from <strong>${organizationName}</strong> is introducing our product range to <strong>${customerName}</strong>.</p>
      
      <div style="background: #F5F1EA; border: 1px solid #E7DED2; border-radius: 8px; padding: 20px; margin: 24px 0;">
        <p style="margin: 0 0 12px; font-size: 16px;"><strong>Opportunity:</strong> ${opportunityName}</p>
        <p style="margin: 0 0 8px; font-size: 14px;"><strong>Product of Interest:</strong> ${productName}</p>
        ${customMessage ? `
        <p style="margin: 0 0 16px; font-size: 14px;"><strong>Additional Notes:</strong></p>
        <p style="margin: 0; font-size: 14px; color: #6B5D50;">${customMessage}</p>
        ` : ''}
        <p style="margin: 0 0 8px; font-size: 14px;"><strong>Company:</strong> ${organizationName}</p>
        <p style="margin: 0; font-size: 14px;"><strong>Contact:</strong> ${salespersonName} (${salespersonEmail})</p>
      </div>
      
      <p>We would welcome the opportunity to discuss how our products can meet your requirements. Please feel free to reach out with any questions.</p>
      
      <p>Best regards,<br>
      ${salespersonName}<br>
      ${organizationName}</p>
    `,
    cta: {
      text: 'View Opportunity',
      url: dealUrl,
    },
    footer: 'This email was sent from Kawman ExAct CRM. Please do not reply directly to this email.'
  })

  const text = TextTemplate({
    title: 'Product Introduction',
    children: `Dear ${contactName},\n\nThank you for your interest in our products. ${salespersonName} from ${organizationName} is introducing our product range to ${customerName}.\n\nOpportunity: ${opportunityName}\nProduct of Interest: ${productName}\n${customMessage ? `Additional Notes: ${customMessage}\n` : ''}Company: ${organizationName}\nContact: ${salespersonName} (${salespersonEmail})\n\nWe would welcome the opportunity to discuss how our products can meet your requirements. Please feel free to reach out with any questions.\n\nBest regards,\n${salespersonName}\n${organizationName}`,
    cta: {
      text: 'View Opportunity',
      url: dealUrl,
    },
  })

  return { html, text }
}