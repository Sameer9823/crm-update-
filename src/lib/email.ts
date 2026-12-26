import 'server-only'

/**
 * Transactional email, abstracted behind one function so call sites never
 * need to know which provider is behind it (audit: "Add Email Service").
 *
 * Provider: SMTP via nodemailer. A single transporter is lazily created
 * and cached for the lifetime of the process. Configure with SMTP_HOST,
 * SMTP_PORT (default 465 — 465 = implicit TLS, 587 = STARTTLS),
 * SMTP_USER, SMTP_PASS and EMAIL_FROM; see .env.example.
 *
 * Fallback: if the SMTP_* vars are missing, emails are logged to the server
 * console instead of failing outright, so every flow that sends mail
 * (password reset, user invites) stays fully testable in dev without an
 * account or without the send actually reaching an address that may not
 * exist.
 */

import nodemailer, { type Transporter } from 'nodemailer'

export interface SendEmailInput {
  to: string
  cc?: string
  from?: string
  replyTo?: string
  attachments?: Array<{ filename: string; path?: string; content?: string | Buffer; contentType?: string }>
  inlineAttachments?: Array<{ filename: string; path?: string; content?: string | Buffer; contentType?: string; cid?: string }>
  subject: string
  html: string
  /** Plain-text fallback; auto-derived from html (very roughly) if omitted. */
  text?: string
}

export function isEmailConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS && process.env.EMAIL_FROM)
}

let cachedTransporter: Transporter | null = null

function getTransporter(): Transporter | null {
  if (cachedTransporter) return cachedTransporter
  const host = process.env.SMTP_HOST
  const user = process.env.SMTP_USER
  const pass = process.env.SMTP_PASS
  if (!host || !user || !pass) return null
  const port = Number(process.env.SMTP_PORT || 465)
  cachedTransporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465, // 465 = implicit TLS, 587 = STARTTLS
    auth: { user, pass },
  })
  return cachedTransporter
}

function stripHtml(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
}

/**
 * Send email directly (synchronous)
 * Use for immediate sends like password reset
 */
export async function sendEmail(input: SendEmailInput): Promise<{ delivered: boolean }> {
  const transporter = getTransporter()
  const from = input.from ?? process.env.EMAIL_FROM

  if (!transporter || !from) {
    const missing = [
      !process.env.SMTP_HOST && 'SMTP_HOST',
      !process.env.SMTP_USER && 'SMTP_USER',
      !process.env.SMTP_PASS && 'SMTP_PASS',
      !from && 'EMAIL_FROM',
    ]
      .filter(Boolean)
      .join(', ')
    // Verbose in dev so the missing-config mode is impossible to miss
    console.warn(
      `[email:dev] ✗ NOT SENT — missing ${missing}. To: ${input.to} | Subject: "${input.subject}" | Mode: dev-log (set SMTP_* + EMAIL_FROM to actually deliver).`
    )
    return { delivered: false }
  }

  try {
    // Auto-inject the Kawman ExAct logo when a template references it via cid.
    const attachments = [...(input.attachments ?? [])]
    const inlineAttachments = [...(input.inlineAttachments ?? [])]
    if (input.html.includes('cid:kawman-logo') && !inlineAttachments.some((a) => a.cid === 'kawman-logo')) {
      const logo = getKawmanLogo()
      if (logo) {
        inlineAttachments.push({
          filename: 'kawman-logo.png',
          content: logo,
          contentType: 'image/png',
          cid: 'kawman-logo',
        })
      }
    }

    await transporter.sendMail({
      from,
      to: input.to,
      cc: input.cc,
      replyTo: input.replyTo,
      attachments: [...attachments, ...inlineAttachments],
      subject: input.subject,
      html: input.html,
      text: input.text ?? stripHtml(input.html),
    })
    console.log(`[email] ✓ Sent via SMTP | To: ${input.to} | CC: ${input.cc ?? '-'} | Attachments: ${input.attachments?.length ?? 0} | Subject: "${input.subject}"`)
    return { delivered: true }
  } catch (err) {
    console.error(
      `[email] ✗ SMTP send failed: ${err instanceof Error ? err.message : String(err)} | To: ${input.to} | CC: ${input.cc ?? '-'} | Attachments: ${input.attachments?.length ?? 0} | Subject: "${input.subject}"`
    )
    return { delivered: false }
  }
}

// ============================================================
// Template System — using React-style templates in templates/
// ============================================================

// Re-export templates
export {
  PasswordResetTemplate,
  UserInviteTemplate,
  LeadAssignedTemplate,
  DealStageChangedTemplate,
  DailyReportReminderTemplate,
  FieldVisitAssignedTemplate,
  AIReportReadyTemplate,
  FileSharedTemplate,
  MentionNotificationTemplate,
  IntroductionMailTemplate,
  SampleRequestApprovalTemplate,
  SampleRequestTeamTemplate,
  SampleRequestRejectedTemplate,
  SampleRequestDispatchedTemplate,
} from './email/templates'

// Re-export types
export type {
  PasswordResetTemplateProps,
  UserInviteTemplateProps,
  LeadAssignedTemplateProps,
  DealStageChangedTemplateProps,
  DailyReportReminderTemplateProps,
  FieldVisitAssignedTemplateProps,
  AIReportReadyTemplateProps,
  FileSharedTemplateProps,
  MentionNotificationTemplateProps,
  IntroductionMailTemplateProps,
} from './email/templates'

export type {
  SampleRequestApprovalTemplateProps,
  SampleRequestTeamTemplateProps,
  SampleRequestRejectedTemplateProps,
  SampleRequestDispatchedTemplateProps,
} from './email/templates'

/**
 * Merge the Kawman ExAct logo into an email's inline attachments so every
 * template header image (`cid:kawman-logo`) resolves. Reads the logo once
 * per process and caches the Buffer.
 */
let cachedKawmanLogo: Buffer | null = null

function getKawmanLogo(): Buffer | null {
  if (cachedKawmanLogo) return cachedKawmanLogo
  try {
    // public/KAWMANLOGO.png is static; require it at build/runtime. We read it
    // via the fs shim so this works in the Next.js server runtime.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const fs = require('node:fs') as typeof import('node:fs')
    const path = require('node:path') as typeof import('node:path')
    const candidates = [
      path.join(process.cwd(), 'public', 'KAWMANLOGO.png'),
      path.join(process.cwd(), 'public', 'logo.png'),
    ]
    for (const candidate of candidates) {
      if (fs.existsSync(/*turbopackIgnore: true*/ candidate)) {
        cachedKawmanLogo = fs.readFileSync(/*turbopackIgnore: true*/ candidate)
        return cachedKawmanLogo
      }
    }
    return null
  } catch {
    return null
  }
}

export function withKawmanLogo<T extends SendEmailInput>(input: T): T {
  const logo = getKawmanLogo()
  if (!logo) return input
  const inline = input.inlineAttachments ?? []
  const already = inline.some((a) => a.cid === 'kawman-logo')
  if (already) return input
  return {
    ...input,
    inlineAttachments: [
      ...inline,
      {
        filename: 'kawman-logo.png',
        content: logo,
        contentType: 'image/png',
        cid: 'kawman-logo',
      },
    ],
  }
}

// ============================================================
// High-level email functions (use templates + sendEmail)
// ============================================================

import { PasswordResetTemplate } from './email/templates/password-reset'
import { UserInviteTemplate } from './email/templates/user-invite'
import { IntroductionMailTemplate } from './email/templates/introduction-mail'

export async function sendPasswordResetEmail(to: string, resetUrl: string, userName?: string) {
  const { html, text } = PasswordResetTemplate({ resetUrl, userName })
  return sendEmail(withKawmanLogo({ to, subject: 'Reset your Kawman ExAct password', html, text }))
}

export async function sendUserInviteEmail(
  to: string,
  name: string,
  tempPassword: string,
  loginUrl: string,
  organizationName: string,
  invitedByName?: string
) {
  const { html, text } = UserInviteTemplate({
    loginUrl,
    userName: name,
    tempPassword,
    organizationName,
    invitedByName,
  })
  return sendEmail(withKawmanLogo({ to, subject: `Welcome to ${organizationName}`, html, text }))
}

export interface SendIntroductionMailInput {
  to: string
  cc?: string[]
  from?: string
  replyTo?: string
  attachments?: Array<{ filename: string; path?: string; content?: string | Buffer; contentType?: string }>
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

export async function sendIntroductionMail(input: SendIntroductionMailInput): Promise<{ delivered: boolean }> {
  const { to, cc, from, replyTo, attachments, customerName, contactName, opportunityName, productName, salespersonName, salespersonEmail, organizationName, customMessage, dealUrl } = input

  const { html, text } = IntroductionMailTemplate({
    customerName,
    contactName,
    opportunityName,
    productName,
    salespersonName,
    salespersonEmail,
    organizationName,
    customMessage,
    dealUrl,
  })

  return sendEmail(
    withKawmanLogo({
      to,
      cc: cc?.join(','),
      from,
      replyTo,
      attachments,
      subject: `Introduction: ${input.opportunityName} - ${input.productName}`,
      html,
      text,
    })
  )
}
