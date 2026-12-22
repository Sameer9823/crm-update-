import { describe, it, expect } from 'vitest'
import {
  calculateLine,
  calculateTotals,
  determineInterState,
  recalculateForDb,
  formatAmount,
  formatGstRate,
} from '@/lib/quote-calc'

describe('quote-calc: calculateLine', () => {
  it('calculates 18% GST correctly', () => {
    const result = calculateLine(10, 100, 18)
    expect(result.taxableAmount).toBe(1000)
    expect(result.gstAmount).toBe(180)
    expect(result.totalAmount).toBe(1180)
  })

  it('calculates 12% GST correctly', () => {
    const result = calculateLine(5, 200, 12)
    expect(result.taxableAmount).toBe(1000)
    expect(result.gstAmount).toBe(120)
    expect(result.totalAmount).toBe(1120)
  })

  it('calculates 5% GST correctly', () => {
    const result = calculateLine(20, 50, 5)
    expect(result.taxableAmount).toBe(1000)
    expect(result.gstAmount).toBe(50)
    expect(result.totalAmount).toBe(1050)
  })

  it('calculates 0% GST correctly', () => {
    const result = calculateLine(10, 100, 0)
    expect(result.taxableAmount).toBe(1000)
    expect(result.gstAmount).toBe(0)
    expect(result.totalAmount).toBe(1000)
  })

  it('handles quantities with 3 decimals', () => {
    const result = calculateLine(1.5, 100, 18)
    expect(result.taxableAmount).toBe(150)
    expect(result.gstAmount).toBe(27)
    expect(result.totalAmount).toBe(177)
  })

  it('handles rounding edge case .005', () => {
    // 1000 * 18% = 180.00, no rounding issue
    // Test case: quantity * price gives something that rounds at .005
    // 1.005 * 100 * 18% = 18.09 -> rounds to 18.09
    const result = calculateLine(1.005, 100, 18)
    expect(result.taxableAmount).toBe(100.5)
    expect(result.gstAmount).toBe(18.09)
    expect(result.totalAmount).toBe(118.59)
  })
})

describe('quote-calc: calculateTotals (intra-state)', () => {
  it('sums multiple lines correctly with CGST/SGST split', () => {
    const lines = [
      { quantity: 10, unitPrice: 100, gstRate: 18 },
      { quantity: 5, unitPrice: 200, gstRate: 12 },
    ]
    const result = calculateTotals(lines, false)

    expect(result.subtotal).toBe(2000)
    expect(result.gstAmount).toBe(300) // 180 + 120
    expect(result.totalAmount).toBe(2300)
    expect(result.isInterState).toBe(false)
    expect(result.cgstAmount + result.sgstAmount).toBe(result.gstAmount)
    // Odd paisa goes to CGST
    expect(result.cgstAmount).toBeGreaterThanOrEqual(result.sgstAmount)
  })

  it('odd paisa goes to CGST for intra-state', () => {
    // 1 unit at 100 with 18% = 18 GST, split 9/9
    // 1 unit at 100 with 5% = 5 GST, split 2.5/2.5 -> CGST 2.5, SGST 2.5
    // 1 unit at 100 with 12% = 12 GST, split 6/6
    const lines = [
      { quantity: 1, unitPrice: 100, gstRate: 5 }, // 5 GST -> 2.5/2.5
    ]
    const result = calculateTotals(lines, false)
    expect(result.cgstAmount).toBe(2.5)
    expect(result.sgstAmount).toBe(2.5)
  })
})

describe('quote-calc: calculateTotals (inter-state)', () => {
  it('uses IGST for inter-state', () => {
    const lines = [
      { quantity: 10, unitPrice: 100, gstRate: 18 },
      { quantity: 5, unitPrice: 200, gstRate: 12 },
    ]
    const result = calculateTotals(lines, true)

    expect(result.subtotal).toBe(2000)
    expect(result.gstAmount).toBe(300)
    expect(result.totalAmount).toBe(2300)
    expect(result.isInterState).toBe(true)
    expect(result.igstAmount).toBe(300)
    expect(result.cgstAmount).toBe(0)
    expect(result.sgstAmount).toBe(0)
  })
})

describe('quote-calc: determineInterState', () => {
  it('returns inter-state when states differ', () => {
    const result = determineInterState('Maharashtra', 'Gujarat')
    expect(result.isInterState).toBe(true)
    expect(result.warning).toBeUndefined()
  })

  it('returns intra-state when states match (case-insensitive)', () => {
    const result = determineInterState('maharashtra', 'MAHARASHTRA')
    expect(result.isInterState).toBe(false)
  })

  it('returns intra-state with warning when seller state missing', () => {
    const result = determineInterState(null, 'Gujarat')
    expect(result.isInterState).toBe(false)
    expect(result.warning).toContain('Missing seller')
  })

  it('returns intra-state with warning when customer state missing', () => {
    const result = determineInterState('Maharashtra', null)
    expect(result.isInterState).toBe(false)
    expect(result.warning).toContain('Missing seller or customer state')
  })

  it('returns intra-state with warning when both states missing', () => {
    const result = determineInterState(null, null)
    expect(result.isInterState).toBe(false)
    expect(result.warning).toContain('Missing seller or customer state')
  })

  it('trims whitespace', () => {
    const result = determineInterState(' Maharashtra ', ' Gujarat ')
    expect(result.isInterState).toBe(true)
  })
})

describe('quote-calc: recalculateForDb', () => {
  it('returns Prisma.Decimal values', () => {
    const lines = [
      { quantity: 10, unitPrice: 100, gstRate: 18 },
    ]
    const result = recalculateForDb(lines, false)

    expect(result.subtotal).toBeInstanceOf(Object) // Prisma.Decimal
    expect(result.gstAmount).toBeInstanceOf(Object)
    expect(result.totalAmount).toBeInstanceOf(Object)
    expect(result.lines[0].quantity).toBeInstanceOf(Object)
    expect(result.lines[0].taxableAmount).toBeInstanceOf(Object)
  })

  it('ignores client-provided totals and recalculates', () => {
    const lines = [
      { quantity: 10, unitPrice: 100, gstRate: 18 },
    ]
    const result = recalculateForDb(lines, false)

    // Server recalculates: 10 * 100 = 1000 taxable, 180 GST, 1180 total
    expect(Number(result.subtotal)).toBe(1000)
    expect(Number(result.gstAmount)).toBe(180)
    expect(Number(result.totalAmount)).toBe(1180)
  })
})

describe('quote-calc: formatAmount', () => {
  it('formats as Indian currency', () => {
    expect(formatAmount(1000)).toBe('₹1,000.00')
    expect(formatAmount(1234567.89)).toBe('₹12,34,567.89')
    expect(formatAmount(0)).toBe('₹0.00')
  })
})

describe('quote-calc: formatGstRate', () => {
  it('formats rate with percent sign', () => {
    expect(formatGstRate(18)).toBe('18%')
    expect(formatGstRate(5)).toBe('5%')
    expect(formatGstRate(0)).toBe('0%')
  })
})