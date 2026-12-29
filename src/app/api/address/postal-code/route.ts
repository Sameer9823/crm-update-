import { NextResponse } from 'next/server'

// Simple in-memory cache for postal code lookups
const cache = new Map<string, { data: any; ts: number }>()
const CACHE_TTL = 24 * 60 * 60 * 1000 // 24 hours

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const pin = searchParams.get('pin')
  if (!pin || !/^\d{6}$/.test(pin)) {
    return NextResponse.json({ error: 'Invalid pin code' }, { status: 400 })
  }

  // Check cache
  const cached = cache.get(pin)
  if (cached && Date.now() - cached.ts < CACHE_TTL) {
    return NextResponse.json(cached.data)
  }

  try {
    const res = await fetch(`https://api.postalpincode.in/pincode/${pin}`, {
      signal: AbortSignal.timeout(5000),
    })
    const json = await res.json()
    const entry = Array.isArray(json) ? json[0] : null
    const data = {
      status: entry?.Status === 'Success' ? 'success' : 'not_found',
      postOffices: (entry?.PostOffice ?? []).map((po: any) => ({
        name: po.Name,
        district: po.District,
        state: po.State,
        pincode: po.Pincode,
      })),
      verified: entry?.Status === 'Success',
    }
    cache.set(pin, { data, ts: Date.now() })
    return NextResponse.json(data)
  } catch (err) {
    // Service down - allow saving with "Not verified" note
    return NextResponse.json({
      status: 'unavailable',
      postOffices: [],
      verified: false,
      note: 'Postal code service is currently unavailable. Saved as not verified.',
    })
  }
}