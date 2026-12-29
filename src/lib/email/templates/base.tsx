import 'server-only'

const BROWN = '#5A3420'
const BROWN_HOVER = '#452718'
const CREAM = '#F5F1EA'
const BORDER = '#E7DED2'
const TEXT = '#2B2118'
const MUTED = '#6B5D50'
const GREEN = '#2E7D32'
const RED = '#C62828'

export interface BaseTemplateProps {
  title: string
  preheader?: string
  children: React.ReactNode
  cta?: { text: string; url: string }
  secondaryCta?: { text: string; url: string }
  footer?: string
}

function ctaButton(text: string, url: string, bg = BROWN, color = '#ffffff', border?: string): string {
  const borderStyle = border ? `border:1px solid ${border};` : ''
  return `<a href="${url}" style="display:inline-block;background:${bg};color:${color};${borderStyle}padding:14px 28px;border-radius:8px;text-decoration:none;font-size:15px;font-weight:600;">${text}</a>`
}

export function BaseTemplate({ title, preheader, children, cta, secondaryCta, footer }: BaseTemplateProps): string {
  const buttons = [cta, secondaryCta].filter(Boolean) as Array<{ text: string; url: string }>
  const ctaHtml = buttons.length
    ? `<p style="margin:24px 0;text-align:center;">
        <span style="display:inline-block;margin:0 8px;">${ctaButton(buttons[0].text, buttons[0].url)}</span>
        ${buttons[1] ? `<span style="display:inline-block;margin:0 8px;">${ctaButton(buttons[1].text, buttons[1].url, '#ffffff', '#B91C1C', '#B91C1C')}</span>` : ''}
      </p>`
    : ''

  const footerText = footer ?? 'Kawman ExAct · Enterprise Workspace Platform'

  return `
    <!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>${title}</title>
        ${preheader ? `<meta name="preheader" content="${preheader}">` : ''}
      </head>
      <body style="margin:0;padding:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;background-color:${CREAM};color:${TEXT};">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:${CREAM};padding:24px 16px;">
          <tr>
            <td align="center">
              <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border:1px solid ${BORDER};border-radius:8px;overflow:hidden;">
                <!-- Header: logo only -->
                <tr>
                  <td style="background:#ffffff;padding:20px 32px 16px;text-align:center;">
                    <img src="cid:kawman-logo" alt="Kawman ExAct" width="200" height="60" style="display:block;max-width:200px;height:auto;">
                  </td>
                </tr>
                <!-- Brown line -->
                <tr>
                  <td style="background:${BROWN};height:4px;padding:0;"></td>
                </tr>
                <!-- Content -->
                <tr>
                  <td style="padding:32px;color:${TEXT};font-size:15px;line-height:1.6;">
                    <h1 style="margin:0 0 16px;font-size:22px;font-weight:700;color:${BROWN};">${title}</h1>
                    <div style="font-size:15px;line-height:1.6;">${children}</div>
                    ${ctaHtml}
                  </td>
                </tr>
                <!-- Footer -->
                <tr>
                  <td style="background:${CREAM};padding:16px 32px;border-top:1px solid ${BORDER};text-align:center;font-size:12px;color:${MUTED};">
                    ${footerText}
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </body>
    </html>
  `
}

export function TextTemplate({ title, children, cta }: BaseTemplateProps): string {
  let text = `${title}\n\n${children}\n\n`
  if (cta) text += `${cta.text}: ${cta.url}\n\n`
  text += 'Kawman ExAct · Enterprise Workspace Platform'
  return text
}
