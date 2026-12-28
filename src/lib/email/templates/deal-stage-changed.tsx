import 'server-only'
import { BaseTemplate, TextTemplate } from './base'

export interface DealStageChangedTemplateProps {
  dealName: string
  dealValue?: number
  currency?: string
  fromStage: string
  toStage: string
  changedByName: string
  dealUrl: string
  organizationName: string
}

export function DealStageChangedTemplate({
  dealName,
  dealValue,
  currency = 'INR',
  fromStage,
  toStage,
  changedByName,
  dealUrl,
  organizationName,
}: DealStageChangedTemplateProps): { html: string; text: string } {
  const valueText = dealValue
    ? ` (${currency} ${dealValue.toLocaleString()})`
    : ''

  const stageLabels: Record<string, string> = {
    NEW: 'NEW',
    INTRODUCTION: 'INTRODUCTION',
    PROJECT_OPPORTUNITY: 'PROJECT OPPORTUNITY',
    REQUESTED: 'REQUESTED',
    IN_PROCESS: 'IN PROCESS',
    APPROVED: 'APPROVED',
    WON: 'WON',
    LOST: 'LOST',
    REJECTED: 'REJECTED',
  }

  const fromLabel = stageLabels[fromStage] || fromStage
  const toLabel = stageLabels[toStage] || toStage

  const html = BaseTemplate({
    title: 'Project Stage Updated',
    preheader: `${changedByName} moved "${dealName}" from ${fromLabel} to ${toLabel}`,
    children: `
      <p>Hi there,</p>
      <p><strong>${changedByName}</strong> has updated a project in <strong>${organizationName}</strong>.</p>
      
      <div style="background: #F5F1EA; border: 1px solid #E7DED2; border-radius: 8px; padding: 20px; margin: 24px 0;">
        <p style="margin: 0 0 8px; font-size: 15px;"><strong>Project:</strong> ${dealName}${valueText}</p>
        <p style="margin: 0 0 8px; font-size: 14px;">
          <strong>Stage:</strong> 
          <span style="color: #6B5D50;">${fromLabel}</span> 
          <span style="color: #5A3420; margin: 0 8px;">→</span> 
          <span style="color: #16a34a; font-weight: 600;">${toLabel}</span>
        </p>
        <p style="margin: 0; font-size: 14px; color: #6B5D50;">Updated by: ${changedByName}</p>
      </div>
      
      <p>View the project to see the latest updates and next steps.</p>
    `,
    cta: {
      text: 'View Project',
      url: dealUrl,
    },
  })

  const text = TextTemplate({
    title: 'Project Stage Updated',
    children: `Hi there,\n\n${changedByName} has updated a project in ${organizationName}.\n\nProject: ${dealName}${valueText}\nStage: ${fromLabel} → ${toLabel}\nUpdated by: ${changedByName}\n\nView the project for latest updates.`,
    cta: {
      text: 'View Project',
      url: dealUrl,
    },
  })

  return { html, text }
}