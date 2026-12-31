import { Readable } from 'stream'
import ExcelJS from 'exceljs'

export type ProductImportRowStatus = 'new' | 'duplicate' | 'invalid'

export interface ProductImportRow {
  row: number
  name: string
  sku?: string
  category?: string
  grade?: string
  variant?: string
  unit: string
  defaultUnitPrice?: number
  unitCost?: number
  unitPrice?: number
  description?: string
  isActive: boolean
  status: ProductImportRowStatus
  reason?: string
}

type CanonicalField =
  | 'name'
  | 'sku'
  | 'category'
  | 'grade'
  | 'variant'
  | 'unit'
  | 'defaultUnitPrice'
  | 'unitCost'
  | 'unitPrice'
  | 'fallbackPrice'
  | 'description'
  | 'isActive'

// Headers are normalized (trimmed + lowercased) before lookup, so both
// "defaultUnitPrice" and "defaultunitprice" resolve to the same column.
const HEADER_ALIASES: Record<string, CanonicalField> = {
  name: 'name',
  productname: 'name',
  product: 'name',
  sku: 'sku',
  productcode: 'sku',
  code: 'sku',
  category: 'category',
  grade: 'grade',
  variant: 'variant',
  unit: 'unit',
  uom: 'unit',
  defaultunitprice: 'defaultUnitPrice',
  defaultprice: 'defaultUnitPrice',
  listprice: 'defaultUnitPrice',
  unitcost: 'unitCost',
  cost: 'unitCost',
  unitprice: 'unitPrice',
  price: 'fallbackPrice',
  description: 'description',
  isactive: 'isActive',
  active: 'isActive',
}

const FIELD_PRIORITY: CanonicalField[] = [
  'name',
  'sku',
  'category',
  'grade',
  'variant',
  'unit',
  'defaultUnitPrice',
  'unitCost',
  'unitPrice',
  'fallbackPrice',
  'description',
  'isActive',
]

function normalizeKey(value: unknown): string {
  return String(value ?? '').trim().replace(/\s+/g, ' ').toLowerCase()
}

export function productImportKey(name: string, grade?: string | null, variant?: string | null): string {
  return [normalizeKey(name), normalizeKey(grade), normalizeKey(variant)].join('|')
}

function text(value: unknown): string {
  if (value === undefined || value === null) return ''
  return String(value).trim()
}

function optionalText(value: unknown): string | null {
  const trimmed = text(value)
  return trimmed === '' ? null : trimmed
}

type XlsxLoadBuffer = Parameters<ExcelJS.Workbook['xlsx']['load']>[0]

function parseNumber(value: unknown, field: string): { ok: true; value?: number } | { ok: false; reason: string } {
  if (value === undefined || value === null) return { ok: true, value: undefined }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return { ok: false, reason: `Invalid number for ${field}` }
    if (value < 0) return { ok: false, reason: `${field} cannot be negative` }
    return { ok: true, value }
  }
  if (typeof value === 'boolean' || value instanceof Date) {
    return { ok: false, reason: `Invalid number for ${field}` }
  }
  const trimmed = String(value).trim()
  if (trimmed === '') return { ok: true, value: undefined }
  const parsed = Number(trimmed)
  if (!Number.isFinite(parsed)) return { ok: false, reason: `Invalid number for ${field}` }
  if (parsed < 0) return { ok: false, reason: `${field} cannot be negative` }
  return { ok: true, value: parsed }
}

function parseIsActive(value: unknown): { ok: true; value: boolean } | { ok: false; reason: string } {
  if (value === undefined || value === null) return { ok: true, value: true }
  if (typeof value === 'boolean') return { ok: true, value }
  if (typeof value === 'number') {
    if (value === 1) return { ok: true, value: true }
    if (value === 0) return { ok: true, value: false }
    return { ok: false, reason: 'Invalid value for isActive' }
  }
  const trimmed = String(value).trim().toLowerCase()
  if (trimmed === '') return { ok: true, value: true }
  if (['true', 'yes', 'y', '1', 'active'].includes(trimmed)) return { ok: true, value: true }
  if (['false', 'no', 'n', '0', 'inactive'].includes(trimmed)) return { ok: true, value: false }
  return { ok: false, reason: 'Invalid value for isActive' }
}

function invalidRow(
  rowNumber: number,
  values: Map<CanonicalField, unknown>,
  reason: string
): ProductImportRow {
  return {
    row: rowNumber,
    name: text(values.get('name')),
    sku: optionalText(values.get('sku')) ?? undefined,
    category: optionalText(values.get('category')) ?? undefined,
    grade: optionalText(values.get('grade')) ?? undefined,
    variant: optionalText(values.get('variant')) ?? undefined,
    unit: text(values.get('unit')) || 'kg',
    isActive: true,
    status: 'invalid',
    reason,
  }
}

function parseRow(
  rowNumber: number,
  values: Map<CanonicalField, unknown>,
  seenKeys: Set<string>
): ProductImportRow {
  const name = text(values.get('name'))
  if (!name) return invalidRow(rowNumber, values, 'Product name is required')

  const isActiveResult = parseIsActive(values.get('isActive'))
  if (!isActiveResult.ok) return invalidRow(rowNumber, values, isActiveResult.reason)

  const priceFields: Array<[CanonicalField, string]> = [
    ['defaultUnitPrice', 'defaultUnitPrice'],
    ['unitCost', 'unitCost'],
    ['unitPrice', 'unitPrice'],
    // "price" is the fallback for the default selling price, not the sale-line
    // price. Keep it separate so an explicit unitPrice always wins.
    ['fallbackPrice', 'fallbackPrice'],
  ]
  const prices: Record<string, number | undefined> = {}
  for (const [field, label] of priceFields) {
    const parsed = parseNumber(values.get(field), label)
    if (!parsed.ok) return invalidRow(rowNumber, values, parsed.reason)
    // A later alias (e.g. "price") must not overwrite an explicit unitPrice.
    if (prices[label] === undefined) prices[label] = parsed.value
  }

  const grade = optionalText(values.get('grade'))
  const variant = optionalText(values.get('variant'))
  const key = productImportKey(name, grade, variant)
  if (seenKeys.has(key)) {
    return {
      row: rowNumber,
      name,
      sku: optionalText(values.get('sku')) ?? undefined,
      category: optionalText(values.get('category')) ?? undefined,
      grade: grade ?? undefined,
      variant: variant ?? undefined,
      unit: text(values.get('unit')) || 'kg',
      defaultUnitPrice: prices.defaultUnitPrice ?? prices.fallbackPrice,
      unitCost: prices.unitCost,
      unitPrice: prices.unitPrice,
      description: optionalText(values.get('description')) ?? undefined,
      isActive: isActiveResult.value,
      status: 'duplicate',
      reason: 'Duplicate within file (same name, grade, variant ignoring case/whitespace)',
    }
  }
  seenKeys.add(key)

  return {
    row: rowNumber,
    name,
    sku: optionalText(values.get('sku')) ?? undefined,
    category: optionalText(values.get('category')) ?? undefined,
    grade: grade ?? undefined,
    variant: variant ?? undefined,
    unit: text(values.get('unit')) || 'kg',
    defaultUnitPrice: prices.defaultUnitPrice ?? prices.fallbackPrice,
    unitCost: prices.unitCost,
    unitPrice: prices.unitPrice,
    description: optionalText(values.get('description')) ?? undefined,
    isActive: isActiveResult.value,
    status: 'new',
  }
}

/**
 * Parse a product CSV/XLSX upload using a real spreadsheet reader so quoted
 * commas, numeric cells and camelCase headers all behave correctly.
 *
 * Header matching is case-insensitive and tolerates common aliases. Rows are
 * returned in file order; duplicates inside the file are marked `duplicate`,
 * and invalid numbers/name/active flags are marked `invalid`.
 */
export async function parseProductFile(file: { name: string; arrayBuffer(): Promise<ArrayBuffer> }): Promise<ProductImportRow[]> {
  const buffer = Buffer.from(await file.arrayBuffer()) as Buffer
  const workbook = new ExcelJS.Workbook()
  const lowerName = file.name.toLowerCase()

  let worksheet: ExcelJS.Worksheet
  if (lowerName.endsWith('.csv')) {
    // ExcelJS coerces numeric-looking CSV cells by default ("00123" -> 123,
    // "1.50" -> 1.5). Return the raw text so SKU/grade/variant keep their
    // exact formatting; prices are still parsed numerically below.
    worksheet = await workbook.csv.read(Readable.from(buffer), { map: (datum) => datum })
  } else {
    await workbook.xlsx.load(buffer as unknown as XlsxLoadBuffer)
    worksheet = workbook.worksheets[0]
    if (!worksheet) return []
  }

  const headerIndexes = new Map<CanonicalField, number[]>()
  worksheet.getRow(1).eachCell((cell, columnNumber) => {
    const header = String(cell.value ?? '').trim().toLowerCase()
    const field = HEADER_ALIASES[header]
    if (!field) return
    const indexes = headerIndexes.get(field) ?? []
    indexes.push(columnNumber)
    headerIndexes.set(field, indexes)
  })

  const valuesFor = (row: ExcelJS.Row): Map<CanonicalField, unknown> => {
    const values = new Map<CanonicalField, unknown>()
    for (const field of FIELD_PRIORITY) {
      const indexes = headerIndexes.get(field)
      if (!indexes) continue
      for (const columnNumber of indexes) {
        const value = row.getCell(columnNumber).value
        if (value !== undefined && value !== null && String(value).trim() !== '') {
          values.set(field, value)
          break
        }
      }
    }
    return values
  }

  const rows: ProductImportRow[] = []
  const seenKeys = new Set<string>()
  worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber === 1) return
    rows.push(parseRow(rowNumber, valuesFor(row), seenKeys))
  })

  return rows
}