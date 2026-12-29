import { Country, State } from 'country-state-city'

export function getCountryCode(country: string | null | undefined): string | null {
  if (!country) return null
  const countryObj = Country.getAllCountries().find(
    (c) => c.name.toLowerCase() === country.trim().toLowerCase() || c.isoCode.toLowerCase() === country.trim().toLowerCase()
  )
  return countryObj?.isoCode ?? null
}

export function getStateCode(country: string | null | undefined, stateName: string | null | undefined): string | null {
  if (!country || !stateName) return null
  const countryObj = Country.getAllCountries().find(
    (c) => c.name.toLowerCase() === country.trim().toLowerCase() || c.isoCode.toLowerCase() === country.trim().toLowerCase()
  )
  if (!countryObj) return null
  const state = State.getStatesOfCountry(countryObj.isoCode).find(
    (s) => s.name.toLowerCase() === stateName.trim().toLowerCase() || s.isoCode.toLowerCase() === stateName.trim().toLowerCase()
  )
  return state?.isoCode ?? null
}

export function isIndia(country: string | null | undefined): boolean {
  const code = getCountryCode(country)
  return code === 'IN'
}