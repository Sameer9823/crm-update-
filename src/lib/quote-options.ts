// Starter values for quotation form options
// MARK: These are starter values - edit as needed

export const CONTRACT_TYPES = [
  { value: 'Spot', label: 'Spot' },
  { value: 'Monthly', label: 'Monthly' },
  { value: 'Annual', label: 'Annual' },
] as const

export const FREIGHT_OPTIONS = [
  { value: 'Paid', label: 'Paid' },
  { value: 'To-Pay', label: 'To-Pay' },
  { value: 'Ex-works', label: 'Ex-works' },
] as const

export const SOURCE_OPTIONS = [
  { value: 'Direct', label: 'Direct' },
  { value: 'Referral', label: 'Referral' },
  { value: 'Website', label: 'Website' },
  { value: 'Exhibition', label: 'Exhibition' },
  { value: 'Cold Call', label: 'Cold Call' },
  { value: 'Email Campaign', label: 'Email Campaign' },
  { value: 'Social Media', label: 'Social Media' },
  { value: 'Other', label: 'Other' },
] as const

export type ContractType = typeof CONTRACT_TYPES[number]['value']
export type FreightOption = typeof FREIGHT_OPTIONS[number]['value']
export type SourceOption = typeof SOURCE_OPTIONS[number]['value']

export const UOM_OPTIONS = [
  'kg', 'g', 'L', 'ml', 'pcs', 'm', 'm2', 'm3', 'ton', 'bag', 'drum', 'box'
] as const

export type UomOption = typeof UOM_OPTIONS[number]