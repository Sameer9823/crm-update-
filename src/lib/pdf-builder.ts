import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import type { Prisma } from '@/generated/prisma'

export type DocumentType = 'QUOTATION' | 'SALES_ORDER' | 'PROFORMA_INVOICE'

export interface PDFDocumentData {
  type: DocumentType
  number: string
  docDate: Date
  customerName: string
  customerGstin?: string | null
  customerAddress?: string | null
  customerState?: string | null
  customerPoNumber?: string | null
  customerPoDate?: Date | null
  expectedDeliveryDate?: Date | null
  dueDate?: Date | null
  paymentTerms?: string | null
  deliveryAddress?: string | null
  freightLabel?: string | null
  isInterState: boolean
  taxableTotal: Prisma.Decimal
  gstTotal: Prisma.Decimal
  grandTotal: Prisma.Decimal
  termsSnapshot?: string | null
  sellerSnapshot?: Prisma.JsonValue | null
  dealName?: string
  quotationNumber?: string
  items: PDFItem[]
  organization: {
    name: string
    logo?: string
    address?: string
    phone?: string
    email?: string
    gstin?: string
  }
}

export interface PDFItem {
  productName: string
  supplierGroup?: string | null
  hsnCode?: string | null
  quantity: Prisma.Decimal
  uom: string
  unitPrice: Prisma.Decimal
  gstRate: Prisma.Decimal
  taxableAmount: Prisma.Decimal
  gstAmount: Prisma.Decimal
  totalAmount: Prisma.Decimal
}

function formatCurrency(amount: Prisma.Decimal | number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(amount))
}

function formatDate(date: Date | string | null | undefined): string {
  if (!date) return ''
  return new Date(date).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

function escapeText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}

export function generateDocumentPDF(data: PDFDocumentData): Uint8Array {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()
  const margin = 15
  let y = margin

  const primaryColor: [number, number, number] = [101, 67, 33]
  const secondaryColor: [number, number, number] = [139, 90, 43]
  const textColor: [number, number, number] = [51, 51, 51]
  const lightTextColor: [number, number, number] = [102, 102, 102]
  const borderColor: [number, number, number] = [200, 200, 200]

  const addText = (text: string, x: number, y: number, options?: { size?: number; color?: [number, number, number]; bold?: boolean; align?: 'left' | 'center' | 'right' }) => {
    doc.setFontSize(options?.size ?? 10)
    doc.setTextColor(...(options?.color ?? textColor))
    doc.setFont('helvetica', options?.bold ? 'bold' : 'normal')
    doc.text(text, x, y, { align: options?.align ?? 'left' })
  }

  const drawLine = (y: number, color: [number, number, number] = borderColor) => {
    doc.setDrawColor(...color)
    doc.setLineWidth(0.3)
    doc.line(margin, y, pageWidth - margin, y)
  }

  const getTitle = () => {
    switch (data.type) {
      case 'SALES_ORDER': return 'SALES ORDER'
      case 'PROFORMA_INVOICE': return 'PROFORMA INVOICE'
      default: return 'QUOTATION'
    }
  }

  const getPrefix = () => {
    switch (data.type) {
      case 'SALES_ORDER': return 'SO'
      case 'PROFORMA_INVOICE': return 'PI'
      default: return 'QT'
    }
  }

  const getHeaderLabel = () => {
    switch (data.type) {
      case 'SALES_ORDER': return 'BILL TO'
      case 'PROFORMA_INVOICE': return 'BILL TO'
      default: return 'QUOTE TO'
    }
  }

  const showCustomerPO = data.type === 'SALES_ORDER' || data.type === 'PROFORMA_INVOICE'
  const showDeliveryDate = data.type === 'SALES_ORDER'
  const showDueDate = data.type === 'PROFORMA_INVOICE'
  const showPaymentTerms = data.type === 'PROFORMA_INVOICE'
  const showBankDetails = data.type === 'PROFORMA_INVOICE'

  // --- HEADER SECTION ---
  if (data.organization.logo) {
    try {
      doc.addImage(data.organization.logo, 'PNG', margin, y, 30, 15)
    } catch {
      // Ignore logo errors
    }
  }

  // Company name
  doc.setFontSize(22)
  doc.setTextColor(...primaryColor)
  doc.setFont('helvetica', 'bold')
  addText(data.organization.name, margin + 35, y + 10)

  // Document type label
  doc.setFontSize(16)
  doc.setTextColor(...secondaryColor)
  doc.setFont('helvetica', 'bold')
  addText(getTitle(), pageWidth - margin, y + 8, { align: 'right' })

  y += 20

  // Document number and dates
  doc.setFontSize(9)
  doc.setTextColor(...lightTextColor)
  doc.setFont('helvetica', 'normal')
  addText(`${getPrefix()} No: ${data.number}`, pageWidth - margin, y, { align: 'right' })
  y += 5
  addText(`Date: ${formatDate(data.docDate)}`, pageWidth - margin, y, { align: 'right' })
  y += 5

  if (showCustomerPO && data.customerPoNumber) {
    addText(`Customer PO: ${escapeText(data.customerPoNumber)}`, pageWidth - margin, y, { align: 'right' })
    y += 5
  }
  if (showCustomerPO && data.customerPoDate) {
    addText(`PO Date: ${formatDate(data.customerPoDate)}`, pageWidth - margin, y, { align: 'right' })
    y += 5
  }
  if (showDeliveryDate && data.expectedDeliveryDate) {
    addText(`Delivery Date: ${formatDate(data.expectedDeliveryDate)}`, pageWidth - margin, y, { align: 'right' })
    y += 5
  }
  if (showDueDate && data.dueDate) {
    addText(`Due Date: ${formatDate(data.dueDate)}`, pageWidth - margin, y, { align: 'right' })
    y += 5
  }
  if (data.type === 'QUOTATION') {
    addText(`Validity: ${formatDate((data as any).validityDate)}`, pageWidth - margin, y, { align: 'right' })
    y += 5
  }

  y += 8
  drawLine(y, primaryColor)
  y += 5

  // --- CUSTOMER BLOCK ---
  doc.setFontSize(11)
  doc.setTextColor(...primaryColor)
  doc.setFont('helvetica', 'bold')
  addText(getHeaderLabel(), margin, y)
  y += 7

  doc.setFontSize(10)
  doc.setTextColor(...textColor)
  doc.setFont('helvetica', 'normal')
  addText(escapeText(data.customerName), margin, y)
  y += 5
  if (data.customerGstin) {
    addText(`GSTIN: ${escapeText(data.customerGstin)}`, margin, y)
    y += 5
  }
  if (data.customerAddress) {
    addText(`Address: ${escapeText(data.customerAddress)}`, margin, y)
    y += 5
  }
  if (data.customerState) {
    addText(`State: ${escapeText(data.customerState)}`, margin, y)
    y += 5
  }

  y += 5
  drawLine(y)
  y += 5

  // --- REFERENCE ---
  doc.setFontSize(11)
  doc.setTextColor(...primaryColor)
  doc.setFont('helvetica', 'bold')
  addText('REFERENCE', margin, y)
  y += 7

  doc.setFontSize(10)
  doc.setTextColor(...textColor)
  doc.setFont('helvetica', 'normal')

  if (data.dealName) {
    addText(`Deal: ${escapeText(data.dealName)}`, margin, y)
    y += 5
  }
  if (data.quotationNumber) {
    addText(`From Quotation: ${escapeText(data.quotationNumber)}`, margin, y)
    y += 5
  }
  if (data.type === 'QUOTATION') {
    addText(`Sales Person: ${escapeText((data as any).salespersonName)}`, margin, y)
    y += 5
    if ((data as any).contractType) {
      addText(`Contract Type: ${escapeText((data as any).contractType)}`, margin, y)
      y += 5
    }
  }
  if (data.freightLabel) {
    addText(`Freight: ${escapeText(data.freightLabel)}`, margin, y)
    y += 5
  }
  if (showPaymentTerms && data.paymentTerms) {
    addText(`Payment Terms: ${escapeText(data.paymentTerms)}`, margin, y)
    y += 5
  }
  if (showDeliveryDate && data.expectedDeliveryDate) {
    addText(`Delivery Date: ${formatDate(data.expectedDeliveryDate)}`, margin, y)
    y += 5
  }
  if (data.sellerSnapshot && typeof data.sellerSnapshot === 'object' && data.sellerSnapshot !== null) {
    const seller = data.sellerSnapshot as { name?: string; bankName?: string }
    if (seller.name) {
      addText(`Billing Branch: ${escapeText(seller.name)}`, margin, y)
      y += 5
    }
  }

  y += 5
  drawLine(y)
  y += 5

  // --- ITEMS TABLE ---
  const tableData = data.items.map((item, index) => [
    (index + 1).toString(),
    escapeText(item.productName),
    escapeText(item.supplierGroup ?? (data.type === 'QUOTATION' ? item.supplierGroup ?? '—' : '—')),
    escapeText(item.hsnCode ?? '—'),
    Number(item.quantity).toLocaleString('en-IN', { minimumFractionDigits: 3, maximumFractionDigits: 3 }),
    escapeText(item.uom),
    formatCurrency(item.unitPrice),
    `${item.gstRate}%`,
    formatCurrency(item.taxableAmount),
    formatCurrency(item.gstAmount),
    formatCurrency(item.totalAmount),
  ])

  const headColumns = data.type === 'QUOTATION'
    ? ['SNo', 'Product', 'Supplier', 'HSN/SAC', 'Qty', 'UOM', 'Rate', 'GST%', 'Taxable', 'GST Amt', 'Amount']
    : ['SNo', 'Product', 'HSN/SAC', 'Qty', 'UOM', 'Rate', 'GST%', 'Taxable', 'GST Amt', 'Amount']

  const columnStyles: Record<number, { cellWidth: number; halign: 'left' | 'center' | 'right' }> = data.type === 'QUOTATION'
    ? {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 35, halign: 'left' },
        2: { cellWidth: 20, halign: 'left' },
        3: { cellWidth: 20, halign: 'center' },
        4: { cellWidth: 15, halign: 'center' },
        5: { cellWidth: 15, halign: 'center' },
        6: { cellWidth: 20, halign: 'right' },
        7: { cellWidth: 15, halign: 'center' },
        8: { cellWidth: 22, halign: 'right' },
        9: { cellWidth: 22, halign: 'right' },
        10: { cellWidth: 22, halign: 'right' },
      }
    : {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 45, halign: 'left' },
        2: { cellWidth: 20, halign: 'center' },
        3: { cellWidth: 15, halign: 'center' },
        4: { cellWidth: 15, halign: 'center' },
        5: { cellWidth: 20, halign: 'right' },
        6: { cellWidth: 15, halign: 'center' },
        7: { cellWidth: 22, halign: 'right' },
        8: { cellWidth: 22, halign: 'right' },
        9: { cellWidth: 22, halign: 'right' },
      }

  autoTable(doc, {
    startY: y,
    head: [headColumns],
    body: tableData,
    theme: 'striped',
    headStyles: {
      fillColor: primaryColor,
      textColor: [255, 255, 255],
      fontSize: 8,
      fontStyle: 'bold',
      halign: 'center',
    },
    bodyStyles: {
      fontSize: 7.5,
      textColor: textColor,
      halign: 'center',
      cellPadding: 2,
    },
    columnStyles,
    margin: { left: margin, right: margin },
    tableLineColor: borderColor,
    tableLineWidth: 0.2,
    didDrawPage: (data) => {
      const pageCount = doc.getNumberOfPages()
      for (let i = 1; i <= pageCount; i++) {
        doc.setPage(i)
        doc.setFontSize(7)
        doc.setTextColor(...lightTextColor)
        doc.text(
          'This is a digitally generated document',
          pageWidth / 2,
          pageHeight - 10,
          { align: 'center' }
        )
        doc.text(
          `Page ${i} of ${pageCount}`,
          pageWidth - margin,
          pageHeight - 10,
          { align: 'right' }
        )
      }
    },
  })

  y = (doc as any).lastAutoTable.finalY + 10

  // --- TOTALS SECTION ---
  const rightX = pageWidth - margin
  const labelX = rightX - 60

  // Taxable Total
  doc.setFontSize(10)
  doc.setTextColor(...textColor)
  doc.setFont('helvetica', 'normal')
  addText('Taxable Total', labelX, y, { align: 'right' })
  addText(formatCurrency(data.taxableTotal), rightX, y, { align: 'right' })
  y += 6

  // CGST/SGST or IGST
  if (data.isInterState) {
    addText('IGST', labelX, y, { align: 'right' })
    addText(formatCurrency(data.gstTotal), rightX, y, { align: 'right' })
    y += 6
  } else {
    const halfGst = Number(data.gstTotal) / 2
    const cgst = Math.floor(halfGst * 100) / 100
    const sgst = Number(data.gstTotal.toFixed(2)) - cgst
    addText('CGST', labelX, y, { align: 'right' })
    addText(formatCurrency(cgst), rightX, y, { align: 'right' })
    y += 6
    addText('SGST', labelX, y, { align: 'right' })
    addText(formatCurrency(sgst), rightX, y, { align: 'right' })
    y += 6
  }

  // Freight
  if (data.freightLabel) {
    addText('Freight', labelX, y, { align: 'right' })
    addText(escapeText(data.freightLabel), rightX, y, { align: 'right' })
    y += 6
  }

  drawLine(y - 2, primaryColor)
  y += 4

  // Grand Total
  doc.setFontSize(12)
  doc.setTextColor(...primaryColor)
  doc.setFont('helvetica', 'bold')
  addText('GRAND TOTAL', labelX, y, { align: 'right' })
  addText(formatCurrency(data.grandTotal), rightX, y, { align: 'right' })
  y += 12

  // --- BANK DETAILS (Proforma Invoice only) ---
  if (showBankDetails && data.sellerSnapshot && typeof data.sellerSnapshot === 'object' && data.sellerSnapshot !== null) {
    const seller = data.sellerSnapshot as { bankName?: string; bankBranch?: string; bankAccountNo?: string; bankIfsc?: string; bankAccountName?: string }
    if (seller.bankName || seller.bankAccountNo) {
      drawLine(y, primaryColor)
      y += 5

      doc.setFontSize(11)
      doc.setTextColor(...primaryColor)
      doc.setFont('helvetica', 'bold')
      addText('BANK DETAILS', margin, y)
      y += 7

      doc.setFontSize(9)
      doc.setTextColor(...textColor)
      doc.setFont('helvetica', 'normal')

      if (seller.bankAccountName) {
        addText(`Account Name: ${escapeText(seller.bankAccountName)}`, margin, y)
        y += 5
      }
      if (seller.bankName) {
        addText(`Bank: ${escapeText(seller.bankName)}`, margin, y)
        y += 5
      }
      if (seller.bankBranch) {
        addText(`Branch: ${escapeText(seller.bankBranch)}`, margin, y)
        y += 5
      }
      if (seller.bankAccountNo) {
        addText(`A/c No: ${escapeText(seller.bankAccountNo)}`, margin, y)
        y += 5
      }
      if (seller.bankIfsc) {
        addText(`IFSC: ${escapeText(seller.bankIfsc)}`, margin, y)
        y += 5
      }

      y += 5
      drawLine(y, primaryColor)
      y += 5
    }
  }

  // --- TERMS AND CONDITIONS ---
  if (data.termsSnapshot) {
    drawLine(y, primaryColor)
    y += 5
    doc.setFontSize(11)
    doc.setTextColor(...primaryColor)
    doc.setFont('helvetica', 'bold')
    addText('TERMS AND CONDITIONS', margin, y)
    y += 7

    const termsLines = data.termsSnapshot.split('\n')
    doc.setFontSize(9)
    doc.setTextColor(...textColor)
    doc.setFont('helvetica', 'normal')

    for (const line of termsLines) {
      if (line.trim()) {
        const splitLines = doc.splitTextToSize(line.trim(), pageWidth - 2 * margin - 10)
        for (const splitLine of splitLines) {
          if (y > pageHeight - 20) {
            doc.addPage()
            y = margin
          }
          addText(splitLine, margin + 5, y)
          y += 5
        }
      }
    }

    y += 5
    drawLine(y, primaryColor)
    y += 5
  }

  // --- FOOTER ---
  const pageCount = doc.getNumberOfPages()
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i)
    doc.setFontSize(7)
    doc.setTextColor(...lightTextColor)
    doc.setFont('helvetica', 'italic')
    doc.text('This is a digitally generated document', pageWidth / 2, pageHeight - 10, { align: 'center' })
  }

  return new Uint8Array(doc.output('arraybuffer'))
}