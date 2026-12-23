import { createSampleRequestAction } from '@/app/samples/actions'

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const result = await createSampleRequestAction(body)
    return Response.json(result, { status: result.success ? 200 : 400 })
  } catch (err) {
    console.error('[API/SAMPLES] Error:', err)
    return Response.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}