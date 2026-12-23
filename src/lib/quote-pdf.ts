import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import type { QuotationWithRelations } from '@/services/quote.service'
import type { BillingBranch } from '@/generated/prisma'

export interface QuotePDFOptions {
  quotation: QuotationWithRelations
  organization: {
    name: string
    logo?: string
    address?: string
    phone?: string
    email?: string
    gstin?: string
  }
  billingBranch?: BillingBranch | null
  termsSnapshot?: string | null
}

function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)
}

function formatDate(date: Date | string): string {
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

export function generateQuotePDF(options: QuotePDFOptions): Uint8Array {
  const { quotation, organization, billingBranch, termsSnapshot } = options
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()
  const margin = 15
  let y = margin

  // Colors (KAWMAN brown theme)
  const primaryColor: [number, number, number] = [101, 67, 33] // #654321
  const secondaryColor: [number, number, number] = [139, 90, 43] // #8B5A2B
  const textColor: [number, number, number] = [51, 51, 51]
  const lightTextColor: [number, number, number] = [102, 102, 102]
  const borderColor: [number, number, number] = [200, 200, 200]

  // Helper to add text
  const addText = (text: string, x: number, y: number, options?: { size?: number; color?: [number, number, number]; bold?: boolean; align?: 'left' | 'center' | 'right' }) => {
    doc.setFontSize(options?.size ?? 10)
    doc.setTextColor(...(options?.color ?? textColor))
    doc.setFont('helvetica', options?.bold ? 'bold' : 'normal')
    doc.text(text, x, y, { align: options?.align ?? 'left' })
  }

  // Draw a horizontal line
  const drawLine = (y: number, color: [number, number, number] = borderColor) => {
    doc.setDrawColor(...color)
    doc.setLineWidth(0.3)
    doc.line(margin, y, pageWidth - margin, y)
  }

  // Draw a box
  const drawBox = (x: number, y: number, width: number, height: number, fillColor?: [number, number, number]) => {
    if (fillColor) {
      doc.setFillColor(...fillColor)
      doc.rect(x, y, width, height, 'F')
    }
    doc.setDrawColor(...borderColor)
    doc.setLineWidth(0.3)
    doc.rect(x, y, width, height, 'D')
  }

  // --- HEADER SECTION ---
  // Organization logo placeholder
  if (organization.logo) {
    try {
      doc.addImage(organization.logo, 'PNG', margin, y, 30, 15)
    } catch {
      // Ignore logo errors
    }
  }

  // Company name
  doc.setFontSize(22)
  doc.setTextColor(...primaryColor)
  doc.setFont('helvetica', 'bold')
  addText(organization.name, margin + 35, y + 10)

  // QUOTATION label
  doc.setFontSize(16)
  doc.setTextColor(...secondaryColor)
  doc.setFont('helvetica', 'bold')
  addText('QUOTATION', pageWidth - margin, y + 8, { align: 'right' })

  y += 20

  // Quote number and dates
  doc.setFontSize(9)
  doc.setTextColor(...lightTextColor)
  doc.setFont('helvetica', 'normal')
  addText(`Quote No: ${quotation.quotationNumber}`, pageWidth - margin, y, { align: 'right' })
  y += 5
  addText(`Date: ${formatDate(quotation.quotationDate)}`, pageWidth - margin, y, { align: 'right' })
  y += 5
  addText(`Validity: ${formatDate(quotation.validityDate)}`, pageWidth - margin, y, { align: 'right' })

  y += 8
  drawLine(y, primaryColor)
  y += 5

  // --- QUOTE TO BLOCK ---
  doc.setFontSize(11)
  doc.setTextColor(...primaryColor)
  doc.setFont('helvetica', 'bold')
  addText('QUOTE TO', margin, y)
  y += 7

  doc.setFontSize(10)
  doc.setTextColor(...textColor)
  doc.setFont('helvetica', 'normal')
  addText(escapeText(quotation.customerName), margin, y)
  y += 5
  if (quotation.contactName) {
    addText(escapeText(quotation.contactName), margin, y)
    y += 5
  }
  if (quotation.customerLocation) {
    addText(escapeText(quotation.customerLocation), margin, y)
    y += 5
  }
  if (quotation.contactPhone) {
    addText(`Phone: ${escapeText(quotation.contactPhone)}`, margin, y)
    y += 5
  }
  if (quotation.contactEmail) {
    addText(`Email: ${escapeText(quotation.contactEmail)}`, margin, y)
    y += 5
  }
  if (quotation.customerGstin) {
    addText(`GSTIN: ${escapeText(quotation.customerGstin)}`, margin, y)
    y += 5
  }
  if (quotation.customerAddress) {
    addText(`Address: ${escapeText(quotation.customerAddress)}`, margin, y)
    y += 5
  }
  if (quotation.customerState) {
    addText(`State: ${escapeText(quotation.customerState)}`, margin, y)
    y += 5
  }

  y += 5
  drawLine(y)
  y += 5

  // --- SALES PERSON & REFERENCE ---
  doc.setFontSize(11)
  doc.setTextColor(...primaryColor)
  doc.setFont('helvetica', 'bold')
  addText('REFERENCE', margin, y)
  y += 7

  doc.setFontSize(10)
  doc.setTextColor(...textColor)
  doc.setFont('helvetica', 'normal')
  addText(`Sales Person: ${escapeText(quotation.salespersonName)}`, margin, y)
  y += 5
  if (quotation.contractType) {
    addText(`Contract Type: ${escapeText(quotation.contractType)}`, margin, y)
    y += 5
  }
  if (quotation.freightLabel) {
    addText(`Freight: ${escapeText(quotation.freightLabel)}`, margin, y)
    y += 5
  }
  if (quotation.deliveryDate) {
    addText(`Delivery Date: ${formatDate(quotation.deliveryDate)}`, margin, y)
    y += 5
  }
  if (billingBranch) {
    addText(`Billing Branch: ${escapeText(billingBranch.name)}`, margin, y)
    y += 5
  }

  y += 5
  drawLine(y)
  y += 5

  // --- ITEMS TABLE ---
  const tableData = quotation.items.map((item, index) => [
    (index + 1).toString(),
    escapeText(item.productName),
    escapeText(item.supplierGroup ?? '—'),
    escapeText(item.hsnCode ?? '—'),
    Number(item.quantity).toLocaleString('en-IN', { minimumFractionDigits: 3, maximumFractionDigits: 3 }),
    escapeText(item.unit),
    formatCurrency(Number(item.unitPrice)),
    `${item.gstRate}%`,
    formatCurrency(Number(item.taxableAmount)),
    formatCurrency(Number(item.gstAmount)),
    formatCurrency(Number(item.totalAmount)),
  ])

  autoTable(doc, {
    startY: y,
    head: [['SNo', 'Product', 'Supplier', 'HSN/SAC', 'Qty', 'UOM', 'Rate', 'GST%', 'Taxable', 'GST Amt', 'Amount']],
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
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' }, // SNo
      1: { cellWidth: 35, halign: 'left' }, // Product
      2: { cellWidth: 20, halign: 'left' }, // Supplier
      3: { cellWidth: 20, halign: 'center' }, // HSN
      4: { cellWidth: 15, halign: 'center' }, // Qty
      5: { cellWidth: 15, halign: 'center' }, // UOM
      6: { cellWidth: 20, halign: 'right' }, // Rate
      7: { cellWidth: 15, halign: 'center' }, // GST%
      8: { cellWidth: 22, halign: 'right' }, // Taxable
      9: { cellWidth: 22, halign: 'right' }, // GST Amt
      10: { cellWidth: 22, halign: 'right' }, // Amount
    },
    margin: { left: margin, right: margin },
    tableLineColor: borderColor,
    tableLineWidth: 0.2,
    didDrawPage: (data) => {
      // Add footer on each page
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

  // Subtotal
  doc.setFontSize(10)
  doc.setTextColor(...textColor)
  doc.setFont('helvetica', 'normal')
  addText('Subtotal', labelX, y, { align: 'right' })
  addText(formatCurrency(Number(quotation.subtotal)), rightX, y, { align: 'right' })
  y += 6

  // CGST/SGST or IGST
  if (quotation.isInterState) {
    addText('IGST', labelX, y, { align: 'right' })
    addText(formatCurrency(Number(quotation.gstAmount)), rightX, y, { align: 'right' })
    y += 6
  } else {
    addText('CGST', labelX, y, { align: 'right' })
    addText(formatCurrency(Number(quotation.cgstAmount ?? quotation.gstAmount / 2)), rightX, y, { align: 'right' })
    y += 6
    addText('SGST', labelX, y, { align: 'right' })
    addText(formatCurrency(Number(quotation.sgstAmount ?? quotation.gstAmount / 2)), rightX, y, { align: 'right' })
    y += 6
  }

  // Freight
  if (quotation.freightLabel) {
    addText('Freight', labelX, y, { align: 'right' })
    addText(escapeText(quotation.freightLabel), rightX, y, { align: 'right' })
    y += 6
  }

  drawLine(y - 2, primaryColor)
  y += 4

  // Grand Total
  doc.setFontSize(12)
  doc.setTextColor(...primaryColor)
  doc.setFont('helvetica', 'bold')
  addText('GRAND TOTAL', labelX, y, { align: 'right' })
  addText(formatCurrency(Number(quotation.totalAmount)), rightX, y, { align: 'right' })
  y += 12

  // --- BANK DETAILS ---
  if (billingBranch && (billingBranch.bankName || billingBranch.bankAccountNo)) {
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

    if (billingBranch.bankAccountName) {
      addText(`Account Name: ${escapeText(billingBranch.bankAccountName)}`, margin, y)
      y += 5
    }
    if (billingBranch.bankName) {
      addText(`Bank: ${escapeText(billingBranch.bankName)}`, margin, y)
      y += 5
    }
    if (billingBranch.bankBranch) {
      addText(`Branch: ${escapeText(billingBranch.bankBranch)}`, margin, y)
      y += 5
    }
    if (billingBranch.bankAccountNo) {
      addText(`A/c No: ${escapeText(billingBranch.bankAccountNo)}`, margin, y)
      y += 5
    }
    if (billingBranch.bankIfsc) {
      addText(`IFSC: ${escapeText(billingBranch.bankIfsc)}`, margin, y)
      y += 5
    }

    y += 5
    drawLine(y, primaryColor)
    y += 5
  }

  // --- TERMS AND CONDITIONS ---
  if (termsSnapshot) {
    doc.setFontSize(11)
    doc.setTextColor(...primaryColor)
    doc.setFont('helvetica', 'bold')
    addText('TERMS AND CONDITIONS', margin, y)
    y += 7

    const termsLines = termsSnapshot.split('\n')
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
  doc.setFontSize(7)
  doc.setTextColor(...lightTextColor)
  doc.setFont('helvetica', 'italic')
  addText('This is a digitally generated document', pageWidth / 2, pageHeight - 10, { align: 'center' })

  // Return PDF as Uint8Array
  return new Uint8Array(doc.output('arraybuffer'))
}

export async function sendQuoteEmail(
  pdfBuffer: Uint8Array,
  quotation: QuotationWithRelations,
  actorName: string,
  organizationName: string,
  toEmail: string,
  ccEmails?: string[]
): Promise<{ success: boolean; error?: string }> {
  // This would integrate with your email service
  // For now, return success - the actual sending is done in the service layer
  return { success: true }
}