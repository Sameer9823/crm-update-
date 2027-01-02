'use client'

import { useEffect, useState, useCallback } from 'react'
import { Input } from '@/components/ui/input'
import { SearchableSelect } from '@/components/crm/searchable-select'
import { Country } from 'country-state-city'

const COUNTRIES = Country.getAllCountries().map((c) => ({ name: c.name, code: c.isoCode }))

interface Props {
  prefix?: string
  values?: {
    country?: string | null
    address?: string | null
    city?: string | null
    state?: string | null
    pinCode?: string | null
  }
  errors?: Record<string, string>
  required?: boolean
  disabled?: boolean
  onChange?: (field: string, value: string) => void
  defaultValue?: {
    country?: string | null
    address?: string | null
    city?: string | null
    state?: string | null
    pinCode?: string | null
  }
}

// In-memory caches for states and cities
const statesCache = new Map<string, { name: string; code: string }[]>()
const citiesCache = new Map<string, string[]>()

export function AddressFields({ prefix = '', values, errors = {}, required = false, disabled = false, onChange, defaultValue }: Props) {
  const n = (field: string) => (prefix ? `${prefix}.${field}` : field)

  const v = (field: string) => {
    if (values) return values[field as keyof typeof values] ?? ''
    if (defaultValue) return defaultValue[field as keyof typeof defaultValue] ?? ''
    return ''
  }

  const e = (field: string) => errors[field]

  const controlled = !!onChange

  const [country, setCountry] = useState(v('country') || '')
  const [state, setState] = useState(v('state') || '')
  const [city, setCity] = useState(v('city') || '')
  const [otherCity, setOtherCity] = useState('')
  const [address, setAddress] = useState(v('address') || '')
  const [pinCode, setPinCode] = useState(v('pinCode') || '')

  const [states, setStates] = useState<{ name: string; code: string }[]>([])
  const [cities, setCities] = useState<string[]>([])
  const [loadingStates, setLoadingStates] = useState(false)
  const [loadingCities, setLoadingCities] = useState(false)

  const [pinVerification, setPinVerification] = useState<{
    status: 'idle' | 'loading' | 'success' | 'not_found' | 'unavailable'
    district?: string
    state?: string
    postOffices?: Array<{ name: string; district: string; state: string; pincode: string }>
    note?: string
  }>({ status: 'idle' })

  // When the parent controls the values (e.g. loading a company's address into
  // the project form), sync them into the local fields. Without this the inputs
  // keep their mount-time values and the fetched location never appears.
  useEffect(() => {
    if (!values) return
    setCountry((prev) => (prev === (values.country ?? '') ? prev : (values.country ?? '')))
    setState((prev) => (prev === (values.state ?? '') ? prev : (values.state ?? '')))
    setCity((prev) => (prev === (values.city ?? '') ? prev : (values.city ?? '')))
    setAddress((prev) => (prev === (values.address ?? '') ? prev : (values.address ?? '')))
    setPinCode((prev) => (prev === (values.pinCode ?? '') ? prev : (values.pinCode ?? '')))
  }, [values?.country, values?.address, values?.city, values?.state, values?.pinCode])

  // Load states when country changes
  const loadStates = useCallback(async (countryName: string) => {
    if (!countryName) {
      setStates([])
      return
    }
    if (statesCache.has(countryName)) {
      setStates(statesCache.get(countryName)!)
      return
    }
    setLoadingStates(true)
    try {
      const res = await fetch(`/api/address/states?country=${encodeURIComponent(countryName)}`)
      const json = await res.json()
      const list = json.states ?? []
      statesCache.set(countryName, list)
      setStates(list)
    } catch {
      setStates([])
    } finally {
      setLoadingStates(false)
    }
  }, [])

  // Load cities when state changes
  const loadCities = useCallback(async (countryName: string, stateName: string) => {
    if (!countryName || !stateName) {
      setCities([])
      return
    }
    const key = `${countryName}|${stateName}`
    if (citiesCache.has(key)) {
      setCities(citiesCache.get(key)!)
      return
    }
    setLoadingCities(true)
    try {
      const res = await fetch(`/api/address/cities?country=${encodeURIComponent(countryName)}&state=${encodeURIComponent(stateName)}`)
      const json = await res.json()
      const list = json.cities ?? []
      citiesCache.set(key, list)
      setCities(list)
    } catch {
      setCities([])
    } finally {
      setLoadingCities(false)
    }
  }, [])

  // Initialize: load states for initial country
  useEffect(() => {
    if (country) {
      loadStates(country)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // When country changes, clear state, city, pinCode and reload states
  const handleCountryChange = (newCountry: string) => {
    setCountry(newCountry)
    setState('')
    setCity('')
    setOtherCity('')
    setPinCode('')
    setPinVerification({ status: 'idle' })
    onChange?.('country', newCountry)
    onChange?.('state', '')
    onChange?.('city', '')
    onChange?.('pinCode', '')
    loadStates(newCountry)
    setCities([])
  }

  // When state changes, clear city and reload cities
  const handleStateChange = (newState: string) => {
    setState(newState)
    setCity('')
    setOtherCity('')
    onChange?.('state', newState)
    onChange?.('city', '')
    loadCities(country, newState)
  }

  const handleCityChange = (newCity: string) => {
    if (newCity === '__other__') {
      setCity('')
      setOtherCity('')
    } else {
      setCity(newCity)
      setOtherCity('')
      onChange?.('city', newCity)
    }
  }

  const handleOtherCityChange = (value: string) => {
    setOtherCity(value)
    onChange?.('city', value)
  }

  const handleAddressChange = (value: string) => {
    setAddress(value)
    onChange?.('address', value)
  }

  const handlePinChange = (value: string) => {
    setPinCode(value)
    onChange?.('pinCode', value)
    setPinVerification({ status: 'idle' })
  }

  const verifyPin = async () => {
    if (!pinCode || !/^\d{6}$/.test(pinCode)) {
      setPinVerification({ status: 'not_found', note: 'Invalid PIN format. India PIN must be 6 digits.' })
      return
    }
    setPinVerification({ status: 'loading' })
    try {
      const res = await fetch(`/api/address/postal-code?pin=${pinCode}`)
      const json = await res.json()
      if (json.status === 'success' && json.postOffices?.length > 0) {
        const po = json.postOffices[0]
        setPinVerification({
          status: 'success',
          district: po.district,
          state: po.state,
          postOffices: json.postOffices,
        })
      } else if (json.status === 'unavailable') {
        setPinVerification({ status: 'unavailable', note: json.note })
      } else {
        setPinVerification({ status: 'not_found', note: 'PIN not found.' })
      }
    } catch {
      setPinVerification({ status: 'unavailable', note: 'Postal code service is currently unavailable. Saved as not verified.' })
    }
  }

  const hasStates = states.length > 0
  const selectedCityIsOther = city === '' && cities.length > 0

  // For countries with no states, relax the state field
  const showState = hasStates || loadingStates

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-x-3 gap-y-2.5">
      {/* Country */}
      <div className="col-span-1">
        <span className="text-xs text-[var(--color-text-muted)] block mb-1">
          Country{required && <span className="text-[var(--color-danger)] ml-0.5">*</span>}
        </span>
        <SearchableSelect
          value={country}
          onChange={handleCountryChange}
          options={COUNTRIES.map((c) => ({ value: c.name, label: c.name }))}
          placeholder="Select country"
          disabled={disabled}
        />
        <input type="hidden" name={n('country')} value={country} />
        {e('country') && <p className="text-xs text-[var(--color-danger)] mt-1">{e('country')}</p>}
      </div>

      {/* State */}
      <div className="col-span-1">
        <span className="text-xs text-[var(--color-text-muted)] block mb-1">
          State / Region{required && hasStates ? <span className="text-[var(--color-danger)] ml-0.5">*</span> : null}
        </span>
        {showState ? (
          <SearchableSelect
            value={state}
            onChange={handleStateChange}
            options={states.map((s) => ({ value: s.name, label: s.name }))}
            placeholder={loadingStates ? 'Loading...' : 'Select state'}
            disabled={disabled || loadingStates || !country}
          />
        ) : (
          <Input
            value={state}
            onChange={(ev) => { setState(ev.target.value); onChange?.('state', ev.target.value) }}
            placeholder="State / Region"
            className="h-9 w-full min-w-0"
            disabled={disabled}
          />
        )}
        <input type="hidden" name={n('state')} value={state} />
        {e('state') && <p className="text-xs text-[var(--color-danger)] mt-1">{e('state')}</p>}
      </div>

      {/* City */}
      <div className="col-span-1">
        <span className="text-xs text-[var(--color-text-muted)] block mb-1">
          City{required && <span className="text-[var(--color-danger)] ml-0.5">*</span>}
        </span>
        {cities.length > 0 ? (
          <SearchableSelect
            value={city}
            onChange={(v) => {
              if (v === '__other__') {
                setCity('')
                setOtherCity('')
              } else {
                setCity(v)
                setOtherCity('')
                onChange?.('city', v)
              }
            }}
            options={cities.map((c) => ({ value: c, label: c }))}
            placeholder={loadingCities ? 'Loading...' : 'Select city'}
            disabled={disabled || loadingCities || !state}
            allowCustom
            customLabel={(t) => `Use "${t}"`}
          />
        ) : (
          <Input
            value={city}
            onChange={(ev) => { setCity(ev.target.value); onChange?.('city', ev.target.value) }}
            placeholder="City"
            className="h-9 w-full min-w-0"
            disabled={disabled}
          />
        )}
        {selectedCityIsOther && (
          <Input
            value={otherCity}
            onChange={(ev) => handleOtherCityChange(ev.target.value)}
            placeholder="Type city name"
            className="h-9 w-full min-w-0 mt-1"
            disabled={disabled}
          />
        )}
        <input type="hidden" name={n('city')} value={city || otherCity} />
        {e('city') && <p className="text-xs text-[var(--color-danger)] mt-1">{e('city')}</p>}
      </div>

      {/* Postal code */}
      <div className="col-span-1">
        <span className="text-xs text-[var(--color-text-muted)] block mb-1">
          Postal code
        </span>
        <div className="flex gap-1">
          <Input
            value={pinCode}
            onChange={(ev) => handlePinChange(ev.target.value)}
            placeholder="Postal code"
            className="h-9 w-full min-w-0"
            disabled={disabled}
          />
          {country === 'India' && pinCode && /^\d{6}$/.test(pinCode) && pinVerification.status === 'idle' && (
            <button type="button" onClick={verifyPin} className="h-9 px-2 text-xs border rounded" disabled={disabled}>
              Verify
            </button>
          )}
        </div>
        <input type="hidden" name={n('pinCode')} value={pinCode} />
        {e('pinCode') && <p className="text-xs text-[var(--color-danger)] mt-1">{e('pinCode')}</p>}
        {pinVerification.status === 'loading' && (
          <p className="text-xs text-[var(--color-text-muted)] mt-1">Verifying...</p>
        )}
        {pinVerification.status === 'success' && (
          <p className="text-xs text-green-600 mt-1">
            Verified: {pinVerification.district}, {pinVerification.state}
            {pinVerification.district && pinVerification.district.toLowerCase() !== city.toLowerCase() && (
              <button type="button" className="ml-1 underline" onClick={() => {
                setCity(pinVerification.district!)
                onChange?.('city', pinVerification.district!)
              }}>
                Use district as city
              </button>
            )}
          </p>
        )}
        {pinVerification.status === 'not_found' && (
          <p className="text-xs text-[var(--color-danger)] mt-1">{pinVerification.note ?? 'PIN not found.'}</p>
        )}
        {pinVerification.status === 'unavailable' && (
          <p className="text-xs text-[var(--color-warning)] mt-1">{pinVerification.note ?? 'Not verified.'}</p>
        )}
      </div>

      {/* Address */}
      <div className="col-span-full">
        <span className="text-xs text-[var(--color-text-muted)] block mb-1">
          Address{required && <span className="text-[var(--color-danger)] ml-0.5">*</span>}
        </span>
        <Input
          value={address}
          onChange={(ev) => handleAddressChange(ev.target.value)}
          placeholder="Street address"
          className="h-9 w-full min-w-0"
          disabled={disabled}
        />
        <input type="hidden" name={n('address')} value={address} />
        {e('address') && <p className="text-xs text-[var(--color-danger)] mt-1">{e('address')}</p>}
      </div>
    </div>
  )
}