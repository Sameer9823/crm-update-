import { NextResponse } from 'next/server'
import { Country, State } from 'country-state-city'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const country = searchParams.get('country')
  if (!country) {
    return NextResponse.json({ states: [] })
  }
  const countryObj = Country.getAllCountries().find(
    (c) => c.name.toLowerCase() === country.toLowerCase() || c.isoCode.toLowerCase() === country.toLowerCase()
  )
  if (!countryObj) {
    return NextResponse.json({ states: [] })
  }
  const states = State.getStatesOfCountry(countryObj.isoCode).map((s) => ({
    name: s.name,
    code: s.isoCode,
  }))
  return NextResponse.json({ states, countryCode: countryObj.isoCode })
}