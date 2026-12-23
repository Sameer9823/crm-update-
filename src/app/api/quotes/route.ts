import { createQuotationAction } from '@/app/quotes/actions'

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const result = await createQuotationAction(body)
    return Response.json(result, { status: result.success ? 200 : 400 })
  } catch (err) {
    console.error('[API/QUOTES] Error:', err)
    return Response.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}