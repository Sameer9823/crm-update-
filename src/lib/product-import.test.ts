import { describe, expect, it, vi } from 'vitest'
vi.unmock('exceljs')
import ExcelJS from 'exceljs'
import { parseProductFile } from '@/lib/product-import'

const file = (name: string, content: Buffer | string) => ({
  name,
  arrayBuffer: async () =>
    content instanceof Buffer ? content.buffer.slice(content.byteOffset, content.byteOffset + content.byteLength) : Buffer.from(content),
})

describe('parseProductFile', () => {
  it('reads camelCase headers, quoted commas, numeric values, duplicates and bad numbers', async () => {
    const csv = [
      'name,sku,category,grade,variant,unit,defaultUnitPrice,unitCost,unitPrice,description,isActive',
      '"AlphaExAct™ 75%","SKU,001","Nutraceutical","Food Grade","75%","kg",100.5,40.25,80.75,"Quoted, comma",true',
      '"Beta Product","SKU002","Nutraceutical","Pharma Grade","1%","kg",250,180,300,"Vitamin B12",false',
      '"AlphaExAct™ 75%","SKU003","Nutraceutical","Food Grade","75%","kg",111,55,99,"Duplicate",true',
      '"Bad Price","SKU004","Nutraceutical","Food Grade","75%","kg",not-a-number,0,0,"Bad",true',
      ',"SKU005","Nutraceutical","Food Grade","75%","kg",10,5,9,"Missing name",true',
    ].join('\n')

    const rows = await parseProductFile(file('products.csv', csv))

    expect(rows).toHaveLength(5)
    expect(rows[0]).toMatchObject({
      row: 2,
      name: 'AlphaExAct™ 75%',
      sku: 'SKU,001',
      category: 'Nutraceutical',
      grade: 'Food Grade',
      variant: '75%',
      unit: 'kg',
      defaultUnitPrice: 100.5,
      unitCost: 40.25,
      unitPrice: 80.75,
      description: 'Quoted, comma',
      isActive: true,
      status: 'new',
    })

    expect(rows[1]).toMatchObject({
      name: 'Beta Product',
      defaultUnitPrice: 250,
      unitCost: 180,
      unitPrice: 300,
      isActive: false,
      status: 'new',
    })

    expect(rows[2]).toMatchObject({
      name: 'AlphaExAct™ 75%',
      status: 'duplicate',
      reason: expect.stringContaining('Duplicate within file'),
    })

    expect(rows[3]).toMatchObject({
      name: 'Bad Price',
      status: 'invalid',
      reason: expect.stringContaining('defaultUnitPrice'),
    })

    expect(rows[4]).toMatchObject({
      name: '',
      status: 'invalid',
      reason: 'Product name is required',
    })
  })

  it('reads numeric xlsx cells and boolean isActive', async () => {
    const workbook = new ExcelJS.Workbook()
    const worksheet = workbook.addWorksheet('Products')
    worksheet.addRow(['name', 'sku', 'category', 'grade', 'variant', 'unit', 'defaultUnitPrice', 'unitCost', 'unitPrice', 'description', 'isActive'])
    worksheet.addRow(['Numeric Product', 'S1', null, null, null, 'kg', 123.45, 50, 99.99, null, false])

    const buffer = await workbook.xlsx.writeBuffer()

    const rows = await parseProductFile(file('products.xlsx', buffer))
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      name: 'Numeric Product',
      sku: 'S1',
      unit: 'kg',
      defaultUnitPrice: 123.45,
      unitCost: 50,
      unitPrice: 99.99,
      isActive: false,
      status: 'new',
    })
  })

  it('maps the price column to defaultUnitPrice, not unitPrice', async () => {
    const rows = await parseProductFile(
      file('products.csv', 'name,sku,price\nPriced Product,00456,99.50\n')
    )

    expect(rows[0]).toMatchObject({
      name: 'Priced Product',
      sku: '00456',
      defaultUnitPrice: 99.5,
      unitPrice: undefined,
      status: 'new',
    })
  })

  it('keeps sku, grade and variant exactly as typed with real exceljs', async () => {
    const rows = await parseProductFile(
      file('products.csv', 'name,sku,grade,variant\nExact Product,00123,1.50,1.50\n')
    )

    expect(rows[0]).toMatchObject({
      name: 'Exact Product',
      sku: '00123',
      grade: '1.50',
      variant: '1.50',
      status: 'new',
    })
  })

  it('defaults missing prices and isActive to empty/true', async () => {
    const rows = await parseProductFile(
      file('products.csv', 'name,sku\nMinimal Product,M1\n')
    )
    expect(rows[0]).toMatchObject({
      name: 'Minimal Product',
      sku: 'M1',
      unit: 'kg',
      defaultUnitPrice: undefined,
      unitCost: undefined,
      unitPrice: undefined,
      isActive: true,
      status: 'new',
    })
  })
})