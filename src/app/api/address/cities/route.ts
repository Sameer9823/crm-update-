import { NextResponse } from 'next/server'
import { City, State } from 'country-state-city'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const country = searchParams.get('country')
  const state = searchParams.get('state')
  if (!country || !state) {
    return NextResponse.json({ cities: [] })
  }
  const states = State.getStatesOfCountry(country)
  const stateObj = states.find(
    (s) => s.name.toLowerCase() === state.toLowerCase() || s.isoCode.toLowerCase() === state.toLowerCase()
  )
  if (!stateObj) {
    return NextResponse.json({ cities: [] })
  }
  const cities = City.getCitiesOfState(country, stateObj.isoCode).map((c) => c.name)
  return NextResponse.json({ cities })
}