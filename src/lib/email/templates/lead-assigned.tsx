import 'server-only'
import { BaseTemplate, TextTemplate } from './base'

export interface LeadAssignedTemplateProps {
  leadName: string
  leadCompany?: string
  assignedByName: string
  leadUrl: string
  organizationName: string
}

export function LeadAssignedTemplate({
  leadName,
  leadCompany,
  assignedByName,
  leadUrl,
  organizationName,
}: LeadAssignedTemplateProps): { html: string; text: string } {
  const companyText = leadCompany ? ` at ${leadCompany}` : ''

  const html = BaseTemplate({
    title: 'New Project Lead Assigned',
    preheader: `${assignedByName} assigned you a new project lead: ${leadName}`,
    children: `
      <p>Hi there,</p>
      <p><strong>${assignedByName}</strong> has assigned you a new project lead in <strong>${organizationName}</strong>.</p>
      
      <div style="background: #F5F1EA; border: 1px solid #E7DED2; border-radius: 8px; padding: 20px; margin: 24px 0;">
        <p style="margin: 0 0 8px; font-size: 15px;"><strong>Project Lead:</strong> ${leadName}${companyText}</p>
        <p style="margin: 0; font-size: 14px; color: #6B5D50;">Assigned by: ${assignedByName}</p>
      </div>
      
      <p>Review the project lead details and start engaging with the prospect.</p>
    `,
    cta: {
      text: 'View Project',
      url: leadUrl,
    },
  })

  const text = TextTemplate({
    title: 'New Project Lead Assigned',
    children: `Hi there,\n\n${assignedByName} has assigned you a new project lead in ${organizationName}.\n\nProject Lead: ${leadName}${companyText}\nAssigned by: ${assignedByName}\n\nReview the project lead details and start engaging.`,
    cta: {
      text: 'View Project',
      url: leadUrl,
    },
  })

  return { html, text }
}