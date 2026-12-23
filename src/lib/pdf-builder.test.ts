import { describe, it, expect, vi } from 'vitest'
import { generateDocumentPDF, type PDFDocumentData } from '@/lib/pdf-builder'

const mockDecimal = (value: string | number) => ({
  value: String(value),
  toString() { return this.value },
  toFixed() { return this.value },
})

function createBaseData(type: 'SALES_ORDER' | 'PROFORMA_INVOICE'): PDFDocumentData {
  return {
    type,
    number: type === 'SALES_ORDER' ? 'SO-000001' : 'PI-000001',
    docDate: new Date('2026-01-15'),
    customerName: 'Acme Corporation',
    customerGstin: '27ABCDE1234F1Z5',
    customerAddress: '123 Main Street, Mumbai, Maharashtra 400001',
    customerState: 'Maharashtra',
    customerPoNumber: type === 'SALES_ORDER' ? 'PO-12345' : undefined,
    customerPoDate: type === 'SALES_ORDER' ? new Date('2026-01-10') : undefined,
    expectedDeliveryDate: type === 'SALES_ORDER' ? new Date('2026-02-15') : undefined,
    dueDate: type === 'PROFORMA_INVOICE' ? new Date('2026-02-15') : undefined,
    paymentTerms: type === 'PROFORMA_INVOICE' ? 'Net 30 days' : undefined,
    deliveryAddress: '123 Main Street, Mumbai, Maharashtra 400001',
    freightLabel: 'Freight Included',
    isInterState: false,
    taxableTotal: mockDecimal('100000.00'),
    gstTotal: mockDecimal('18000.00'),
    grandTotal: mockDecimal('118000.00'),
    termsSnapshot: '1. Payment within 30 days\n2. Goods sold are non-returnable\n3. Jurisdiction: Mumbai',
    sellerSnapshot: {
      name: 'Kawman ExAct',
      bankName: 'HDFC Bank',
      bankBranch: 'Andheri East',
      bankAccountNo: '50200012345678',
      bankIfsc: 'HDFC0001234',
    },
    dealName: 'Project Alpha',
    quotationNumber: 'QT-00123',
    items: [
      {
        productName: 'Industrial Chemical A',
        supplierGroup: 'Chemicals',
        hsnCode: '2905',
        quantity: mockDecimal('50.000'),
        uom: 'kg',
        unitPrice: mockDecimal('2000.00'),
        gstRate: mockDecimal('18.00'),
        taxableAmount: mockDecimal('100000.00'),
        gstAmount: mockDecimal('18000.00'),
        totalAmount: mockDecimal('118000.00'),
      },
    ],
    organization: {
      name: 'Kawman ExAct',
      logo: undefined,
      address: undefined,
      phone: undefined,
      email: undefined,
      gstin: undefined,
    },
  }
}

describe('PDF Builder - Sales Order', () => {
  it('generates PDF with SALES ORDER title', () => {
    const pdf = generateDocumentPDF(createBaseData('SALES_ORDER'))
    expect(pdf).toBeInstanceOf(Uint8Array)
    expect(pdf.length).toBeGreaterThan(1000)

    const text = new TextDecoder().decode(pdf)
    expect(text).toContain('SALES ORDER')
    expect(text).toContain('SO-000001')
    expect(text).toContain('Acme Corporation')
    expect(text).toContain('Customer PO: PO-12345')
    expect(text).toContain('Delivery Date')
    expect(text).toContain('123 Main Street') // Customer address
    expect(text).not.toContain('Due Date')
    expect(text).not.toContain('Payment Terms')
    expect(text).not.toContain('BANK DETAILS')
    expect(text).toContain('This is a digitally generated document')
  })

  it('shows CGST and SGST for intra-state', () => {
    const pdf = generateDocumentPDF(createBaseData('SALES_ORDER'))
    const text = new TextDecoder().decode(pdf)
    expect(text).toContain('CGST')
    expect(text).toContain('SGST')
    expect(text).not.toContain('IGST')
  })

  it('shows IGST for inter-state', () => {
    const data = createBaseData('SALES_ORDER')
    data.isInterState = true
    data.customerState = 'Gujarat'
    const pdf = generateDocumentPDF(data)
    const text = new TextDecoder().decode(pdf)
    expect(text).toContain('IGST')
    expect(text).not.toContain('CGST')
    expect(text).not.toContain('SGST')
  })
})

describe('PDF Builder - Proforma Invoice', () => {
  it('generates PDF with PROFORMA INVOICE title', () => {
    const pdf = generateDocumentPDF(createBaseData('PROFORMA_INVOICE'))
    expect(pdf).toBeInstanceOf(Uint8Array)

    const text = new TextDecoder().decode(pdf)
    expect(text).toContain('PROFORMA INVOICE')
    expect(text).toContain('PI-000001')
    expect(text).toContain('Acme Corporation')
    expect(text).toContain('Due Date')
    expect(text).toContain('Payment Terms')
    expect(text).toContain('BANK DETAILS')
    expect(text).toContain('HDFC Bank')
    expect(text).not.toContain('Customer PO')
    expect(text).not.toContain('Delivery Date')
    expect(text).toContain('This is a digitally generated document')
  })

  it('shows bank details from seller snapshot', () => {
    const pdf = generateDocumentPDF(createBaseData('PROFORMA_INVOICE'))
    const text = new TextDecoder().decode(pdf)
    expect(text).toContain('BANK DETAILS')
    expect(text).toContain('HDFC Bank')
    expect(text).toContain('Andheri East')
    expect(text).toContain('50200012345678')
    expect(text).toContain('HDFC0001234')
  })

  it('shows CGST and SGST for intra-state', () => {
    const pdf = generateDocumentPDF(createBaseData('PROFORMA_INVOICE'))
    const text = new TextDecoder().decode(pdf)
    expect(text).toContain('CGST')
    expect(text).toContain('SGST')
    expect(text).not.toContain('IGST')
  })

  it('shows IGST for inter-state', () => {
    const data = createBaseData('PROFORMA_INVOICE')
    data.isInterState = true
    data.customerState = 'Gujarat'
    const pdf = generateDocumentPDF(data)
    const text = new TextDecoder().decode(pdf)
    expect(text).toContain('IGST')
    expect(text).not.toContain('CGST')
    expect(text).not.toContain('SGST')
  })
})

describe('PDF Builder - Quotation (unchanged)', () => {
  it('generates PDF with QUOTATION title', () => {
    const data = createBaseData('SALES_ORDER')
    data.type = 'QUOTATION'
    data.number = 'QT-00123'
    ;(data as any).validityDate = new Date('2026-02-15')
    ;(data as any).salespersonName = 'John Doe'
    delete data.customerPoNumber
    delete data.customerPoDate
    delete data.expectedDeliveryDate
    delete data.dueDate
    delete data.paymentTerms

    const pdf = generateDocumentPDF(data)
    const text = new TextDecoder().decode(pdf)
    expect(text).toContain('QUOTATION')
    expect(text).toContain('QT-00123')
    expect(text).toContain('Validity')
    expect(text).toContain('Sales Person: John Doe')
  })
})