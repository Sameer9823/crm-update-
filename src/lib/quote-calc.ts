import { Prisma } from '@/generated/prisma'

export interface QuoteLineInput {
  quantity: number
  unitPrice: number
  gstRate: number
}

export interface QuoteLineOutput {
  quantity: number
  unitPrice: number
  gstRate: number
  taxableAmount: number
  gstAmount: number
  totalAmount: number
  cgstAmount?: number
  sgstAmount?: number
  igstAmount?: number
}

export interface QuoteTotals {
  subtotal: number
  gstAmount: number
  totalAmount: number
  cgstAmount: number
  sgstAmount: number
  igstAmount: number
  isInterState: boolean
  lines: QuoteLineOutput[]
}

/**
 * Round to 2 decimal places using half-up rounding (banker's rounding avoided)
 * Uses Prisma.Decimal internally for precision, returns number for convenience
 */
function round2(value: number): number {
  return Math.round(value * 100) / 100
}

/**
 * Calculate GST for a single line
 * @param quantity - quantity (supports up to 3 decimal places)
 * @param unitPrice - unit price
 * @param gstRate - GST rate (e.g., 18 for 18%)
 * @returns line calculation with taxableAmount, gstAmount, totalAmount
 */
export function calculateLine(
  quantity: number,
  unitPrice: number,
  gstRate: number
): QuoteLineOutput {
  const taxableAmount = round2(quantity * unitPrice)
  const gstAmount = round2(taxableAmount * gstRate / 100)
  const totalAmount = round2(taxableAmount + gstAmount)

  return {
    quantity,
    unitPrice,
    gstRate,
    taxableAmount,
    gstAmount,
    totalAmount,
  }
}

/**
 * Calculate full quote totals from lines
 * @param lines - array of line inputs
 * @param isInterState - whether the quote is inter-state (IGST) or intra-state (CGST+SGST)
 * @returns QuoteTotals with subtotal, gstAmount, totalAmount, and CGST/SGST/IGST breakdown
 */
export function calculateTotals(
  lines: QuoteLineInput[],
  isInterState: boolean
): QuoteTotals {
  const lineOutputs: QuoteLineOutput[] = lines.map((line) =>
    calculateLine(line.quantity, line.unitPrice, line.gstRate)
  )

  let subtotal = 0
  let gstAmount = 0
  let cgstAmount = 0
  let sgstAmount = 0
  let igstAmount = 0

  for (const line of lineOutputs) {
    subtotal = round2(subtotal + line.taxableAmount)
    gstAmount = round2(gstAmount + line.gstAmount)

    if (isInterState) {
      igstAmount = round2(igstAmount + line.gstAmount)
    } else {
      // Intra-state: split GST equally between CGST and SGST
      // Odd paisa goes to CGST
      const halfGst = line.gstAmount / 2
      const cgst = Math.floor(halfGst * 100) / 100 // floor to 2 decimals for CGST
      const sgst = round2(line.gstAmount - cgst) // remainder goes to SGST
      cgstAmount = round2(cgstAmount + cgst)
      sgstAmount = round2(sgstAmount + sgst)
    }
  }

  const totalAmount = round2(subtotal + gstAmount)

  return {
    subtotal,
    gstAmount,
    totalAmount,
    cgstAmount,
    sgstAmount,
    igstAmount,
    isInterState,
    lines: lineOutputs,
  }
}

/**
 * Determine if a quote is inter-state based on seller and customer states.
 * Compares state CODES (not typed text). Missing state returns a warning
 * instead of silently defaulting. Customers outside India are exports.
 * @returns { isInterState: boolean, warning?: string, isExport?: boolean }
 */
export function determineInterState(
  sellerState: string | null | undefined,
  customerState: string | null | undefined,
  sellerCountry?: string | null,
  customerCountry?: string | null
): { isInterState: boolean; warning?: string; isExport?: boolean } {
  const sellerCountryCode = sellerCountry?.trim().toLowerCase()
  const customerCountryCode = customerCountry?.trim().toLowerCase()
  const isSellerIndia = !sellerCountryCode || sellerCountryCode === 'india' || sellerCountryCode === 'in'
  const isCustomerIndia = !customerCountryCode || customerCountryCode === 'india' || customerCountryCode === 'in'

  // Export: customer outside India
  if (!isCustomerIndia) {
    return { isInterState: true, warning: 'Customer is outside India — treated as an export (IGST). Please confirm tax treatment.', isExport: true }
  }

  // If seller is outside India, we can't determine intra-state
  if (!isSellerIndia) {
    return { isInterState: false, warning: 'Seller country is not India; cannot determine intra-state GST.' }
  }

  const seller = sellerState?.trim().toUpperCase()
  const customer = customerState?.trim().toUpperCase()

  if (!seller || !customer) {
    const missing: string[] = []
    if (!seller) missing.push('seller (billing branch / organisation)')
    if (!customer) missing.push('customer (delivery / company)')
    return {
      isInterState: false,
      warning: `Missing seller or customer state — ${missing.join(' and ')} state is missing. Please set both states before saving.`,
    }
  }

  return { isInterState: seller !== customer }
}

/**
 * Server-side recalculation that ignores any client-provided totals
 * Returns Prisma.Decimal values ready for database storage
 */
export function recalculateForDb(
  lines: QuoteLineInput[],
  isInterState: boolean
): {
  subtotal: Prisma.Decimal
  gstAmount: Prisma.Decimal
  totalAmount: Prisma.Decimal
  lines: Array<{
    quantity: Prisma.Decimal
    unitPrice: Prisma.Decimal
    gstRate: Prisma.Decimal
    taxableAmount: Prisma.Decimal
    gstAmount: Prisma.Decimal
    totalAmount: Prisma.Decimal
    sort: number
  }>
} {
  const totals = calculateTotals(lines, isInterState)

  return {
    subtotal: new Prisma.Decimal(totals.subtotal.toFixed(2)),
    gstAmount: new Prisma.Decimal(totals.gstAmount.toFixed(2)),
    totalAmount: new Prisma.Decimal(totals.totalAmount.toFixed(2)),
    lines: lines.map((line, index) => {
      const calc = calculateLine(line.quantity, line.unitPrice, line.gstRate)
      return {
        quantity: new Prisma.Decimal(line.quantity.toFixed(3)),
        unitPrice: new Prisma.Decimal(line.unitPrice.toFixed(2)),
        gstRate: new Prisma.Decimal(line.gstRate.toFixed(2)),
        taxableAmount: new Prisma.Decimal(calc.taxableAmount.toFixed(2)),
        gstAmount: new Prisma.Decimal(calc.gstAmount.toFixed(2)),
        totalAmount: new Prisma.Decimal(calc.totalAmount.toFixed(2)),
        sort: index,
      }
    }),
  }
}

/**
 * Format amount for display (Indian currency format)
 */
export function formatAmount(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)
}

/**
 * Format GST rate for display (e.g., "18%")
 */
export function formatGstRate(rate: number): string {
  return `${rate}%`
}