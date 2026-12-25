import { updateQuotationAction } from '@/app/quotes/actions'

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const body = await request.json()
    const result = await updateQuotationAction(id, body)
    return Response.json(result, { status: result.success ? 200 : 400 })
  } catch (err) {
    console.error('[API/QUOTES/[ID]] Error:', err)
    return Response.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
