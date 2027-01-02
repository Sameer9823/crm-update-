import { decideApproval } from '@/services/sample-approval.service'

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}

function page(content: string, status = 200) {
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Sample request approval</title></head><body style="font-family:system-ui,sans-serif;background:#f8fafc;color:#0f172a;margin:0"><main style="max-width:640px;margin:40px auto;padding:24px">${content}</main></body></html>`,
    { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } }
  )
}

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const form = await request.formData()
  const decision = String(form.get('decision') ?? '')
  const reason = form.get('reason') ? String(form.get('reason')) : undefined
  const wantsJson = (request.headers.get('accept') ?? '').includes('application/json')

  if (decision !== 'approve' && decision !== 'reject') {
    if (wantsJson) return Response.json({ error: 'Invalid decision.' }, { status: 400 })
    return page('<h1 style="font-size:20px">Invalid request</h1><p>The approval request could not be processed.</p>', 400)
  }

  const result = await decideApproval(token, decision, reason)
  if (!result.success) {
    if (wantsJson) return Response.json({ error: result.error }, { status: 400 })
    return page(
      `<h1 style="font-size:20px">We could not record that decision</h1><p style="color:#b91c1c">${escapeHtml(result.error)}</p><p><a href="/approval/${encodeURIComponent(token)}">Return to the approval page</a></p>`,
      400
    )
  }

  const title = result.status === 'REQUESTED' ? 'Request approved' : 'Request rejected'
  const message = result.status === 'REQUESTED'
    ? 'The sample request is now marked as requested. The team has been notified.'
    : 'The sample request has been rejected. The sales person has been notified.'
  const warning = result.warning ? `<p style="color:#92400e">${escapeHtml(result.warning)}</p>` : ''

  if (wantsJson) {
    return Response.json({ success: true, status: result.status, warning: result.warning ?? null })
  }

  return page(
    `<h1 style="font-size:22px">${title}</h1><p>${message}</p>${warning}<p><a href="/samples">Open Sample Requests</a></p>`
  )
}

export async function GET() {
  return new Response('Method not allowed', { status: 405, headers: { allow: 'POST' } })
}