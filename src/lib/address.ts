export function formatAddress(parts: {
  address?: string | null
  city?: string | null
  state?: string | null
  country?: string | null
  pinCode?: string | null
} | null | undefined): string {
  if (!parts) return ''
  const lines: string[] = []
  const street = parts.address?.trim()
  if (street) lines.push(street)
  const cityState = [parts.city, parts.state].filter((v) => v && String(v).trim()).map((v) => String(v).trim()).join(', ')
  const pin = parts.pinCode && String(parts.pinCode).trim()
  let cityLine = cityState
  if (pin) {
    cityLine = cityLine ? `${cityLine} - ${pin}` : pin
  }
  if (cityLine) lines.push(cityLine)
  const country = parts.country && String(parts.country).trim()
  if (country) lines.push(country)
  return lines.join('\n')
}
