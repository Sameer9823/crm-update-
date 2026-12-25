import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import fs from 'fs'
import path from 'path'
import type { QuotationWithRelations } from '@/services/quote.service'
import type { BillingBranch } from '@/generated/prisma'

export interface QuotePDFOrg {
  name?: string | null
  logo?: string | null
  address?: string | null
  phone?: string | null
  email?: string | null
  gstin?: string | null
  bankAccountName?: string | null
  bankName?: string | null
  bankBranch?: string | null
  bankAccountNo?: string | null
  bankIfsc?: string | null
}

export interface QuotePDFOptions {
  quotation: QuotationWithRelations
  organization: QuotePDFOrg
  billingBranch?: BillingBranch | null
  termsSnapshot?: string | null
}

function formatCurrency(amount: number): string {
  return `Rs. ${new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)}`
}

function formatDate(date: Date | string): string {
  return new Date(date).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

function getLogoDataUrl(logo?: string | null): string | null {
  if (logo) return logo
  try {
    const publicDir = path.join(process.cwd(), 'public')
    const logoPath = path.join(publicDir, 'KAWMANLOGO.png')
    if (fs.existsSync(logoPath)) {
      const fileBuffer = fs.readFileSync(logoPath)
      const base64 = fileBuffer.toString('base64')
      return `data:image/png;base64,${base64}`
    }
  } catch {
    // Ignore logo errors
  }
  return null
}

export function generateQuotePDF(options: QuotePDFOptions): Uint8Array {
  const { quotation, organization, billingBranch, termsSnapshot } = options
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()
  const margin = 15
  let y = margin

  // Colors (KAWMAN brown theme)
  const primaryColor: [number, number, number] = [90, 52, 32] // #5A3420
  const secondaryColor: [number, number, number] = [139, 90, 43] // #8B5A2B
  const textColor: [number, number, number] = [15, 23, 42] // #0f172a
  const lightTextColor: [number, number, number] = [71, 85, 105] // #475569
  const borderColor: [number, number, number] = [203, 213, 225] // #cbd5e1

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

  const seller = organization
  const sellerName = seller.name ?? 'Kawman ExAct'
  const sellerAddress = seller.address ?? ''
  const sellerPhone = seller.phone ?? ''
  const sellerEmail = seller.email ?? ''
  const sellerGstin = seller.gstin ?? ''
  const hasSellerAddress = Boolean(sellerAddress)
  const hasSellerPhone = Boolean(sellerPhone)
  const hasSellerEmail = Boolean(sellerEmail)
  const hasSellerGstin = Boolean(sellerGstin)
  const hasBank = Boolean(seller.bankAccountName || seller.bankName || seller.bankBranch || seller.bankAccountNo || seller.bankIfsc)
  const hasPaymentTerm = Boolean(termsSnapshot)
  const hasSupplier = quotation.items.some((i) => Boolean(i.supplierGroup))

  const cgst = Number(quotation.gstAmount) / 2
  const sgst = Number(quotation.gstAmount) / 2

  // --- HEADER SECTION ---
  const logoUrl = getLogoDataUrl(seller.logo)
  if (logoUrl) {
    try {
      doc.addImage(logoUrl, 'PNG', margin, y, 30, 15)
    } catch {
      // Ignore logo errors
    }
  }

  // Organisation name (left, beside logo)
  doc.setFontSize(22)
  doc.setTextColor(...primaryColor)
  doc.setFont('helvetica', 'bold')
  doc.text(sellerName, margin + 35, y + 10)

  // QUOTATION title + details (right)
  doc.setFontSize(20)
  doc.setTextColor(...primaryColor)
  doc.setFont('helvetica', 'bold')
  doc.text('QUOTATION', pageWidth - margin, y + 10, { align: 'right' })

  doc.setFontSize(13)
  doc.setTextColor(...textColor)
  doc.setFont('helvetica', 'bold')
  doc.text(`# QN: ${quotation.quotationNumber}`, pageWidth - margin, y + 17, { align: 'right' })

  doc.setFontSize(9)
  doc.setTextColor(...lightTextColor)
  doc.setFont('helvetica', 'normal')
  doc.text(`Date: ${formatDate(quotation.quotationDate)}`, pageWidth - margin, y + 24, { align: 'right' })
  doc.text(`Validity: ${formatDate(quotation.validityDate)}`, pageWidth - margin, y + 30, { align: 'right' })

  y += 40

  // Organisation details under name (left)
  doc.setFontSize(9)
  doc.setTextColor(...lightTextColor)
  doc.setFont('helvetica', 'normal')
  let orgY = y
  if (hasSellerAddress) { addText(sellerAddress, margin, orgY); orgY += 5 }
  const orgContactLine = [hasSellerPhone ? sellerPhone : '', hasSellerEmail ? sellerEmail : ''].filter(Boolean).join('  ·  ')
  if (orgContactLine) { addText(orgContactLine, margin, orgY); orgY += 5 }
  if (hasSellerGstin) { addText(`GSTIN: ${sellerGstin}`, margin, orgY); orgY += 5 }

  y = Math.max(y, orgY) + 10
  drawLine(y, primaryColor)
  y += 8

  // --- QUOTE TO BLOCK (left) ---
  doc.setFontSize(11)
  doc.setTextColor(...primaryColor)
  doc.setFont('helvetica', 'bold')
  addText('Quote To', margin, y)
  y += 7

  doc.setFontSize(10)
  doc.setTextColor(...textColor)
  doc.setFont('helvetica', 'normal')
  addText(quotation.customerName, margin, y); y += 5
  if (quotation.contactName) { addText(quotation.contactName, margin, y); y += 5 }
  if (quotation.customerAddress) { addText(quotation.customerAddress, margin, y); y += 5 }
  if (quotation.contactPhone) { addText(`Phone: ${quotation.contactPhone}`, margin, y); y += 5 }
  if (quotation.customerGstin) { addText(`GSTIN: ${quotation.customerGstin}`, margin, y); y += 5 }

  // Right column: dates / payment term
  let rightY = y - 30
  doc.setFontSize(9)
  doc.setTextColor(...lightTextColor)
  doc.setFont('helvetica', 'normal')
  if (quotation.salespersonName) {
    addText(`Salesperson: ${quotation.salespersonName}`, pageWidth - margin, rightY, { align: 'right' }); rightY += 5
  }
  if (quotation.customerState) {
    addText(`State: ${quotation.customerState}`, pageWidth - margin, rightY, { align: 'right' }); rightY += 5
  }

  y = Math.max(y, rightY) + 8
  drawLine(y)
  y += 7

  // --- ITEMS TABLE ---
  const tableData = quotation.items.map((item, index) => [
    (index + 1).toString(),
    item.productName,
    hasSupplier ? (item.supplierGroup ?? '—') : '',
    item.hsnCode ?? '—',
    Number(item.quantity).toLocaleString('en-IN', { minimumFractionDigits: 3, maximumFractionDigits: 3 }),
    item.unit,
    formatCurrency(Number(item.unitPrice)),
    `${item.gstRate}%`,
    formatCurrency(Number(item.gstAmount)),
    formatCurrency(Number(item.totalAmount)),
  ])

  const head = ['S.No', 'Product', ...(hasSupplier ? ['Supplier'] : []), 'HSN/SAC', 'Qty', 'UOM', 'Rate', 'GST%', 'GST Amt', 'Amount']

  const columnStyles: Record<number, { cellWidth: number; halign: 'left' | 'center' | 'right' }> = {}
  if (hasSupplier) {
    columnStyles[0] = { cellWidth: 8, halign: 'center' }
    columnStyles[1] = { cellWidth: 24, halign: 'left' }
    columnStyles[2] = { cellWidth: 16, halign: 'left' }
    columnStyles[3] = { cellWidth: 14, halign: 'center' }
    columnStyles[4] = { cellWidth: 10, halign: 'center' }
    columnStyles[5] = { cellWidth: 8, halign: 'center' }
    columnStyles[6] = { cellWidth: 20, halign: 'right' }
    columnStyles[7] = { cellWidth: 8, halign: 'center' }
    columnStyles[8] = { cellWidth: 20, halign: 'right' }
    columnStyles[9] = { cellWidth: 20, halign: 'right' }
  } else {
    columnStyles[0] = { cellWidth: 8, halign: 'center' }
    columnStyles[1] = { cellWidth: 28, halign: 'left' }
    columnStyles[2] = { cellWidth: 16, halign: 'center' }
    columnStyles[3] = { cellWidth: 12, halign: 'center' }
    columnStyles[4] = { cellWidth: 10, halign: 'center' }
    columnStyles[5] = { cellWidth: 22, halign: 'right' }
    columnStyles[6] = { cellWidth: 10, halign: 'center' }
    columnStyles[7] = { cellWidth: 22, halign: 'right' }
    columnStyles[8] = { cellWidth: 22, halign: 'right' }
  }

  autoTable(doc, {
    startY: y,
    head: [head],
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

  // --- TOTALS SECTION (right aligned) ---
  const rightX = pageWidth - margin
  const labelX = rightX - 60

  doc.setFontSize(10)
  doc.setTextColor(...textColor)
  doc.setFont('helvetica', 'normal')
  addText('Subtotal', labelX, y, { align: 'right' })
  addText(formatCurrency(Number(quotation.subtotal)), rightX, y, { align: 'right' })
  y += 6

  if (quotation.isInterState) {
    addText('IGST', labelX, y, { align: 'right' })
    addText(formatCurrency(Number(quotation.gstAmount)), rightX, y, { align: 'right' })
    y += 6
  } else {
    addText('CGST', labelX, y, { align: 'right' })
    addText(formatCurrency(cgst), rightX, y, { align: 'right' })
    y += 6
    addText('SGST', labelX, y, { align: 'right' })
    addText(formatCurrency(sgst), rightX, y, { align: 'right' })
    y += 6
  }

  if (quotation.freightLabel) {
    addText('Freight', labelX, y, { align: 'right' })
    addText(quotation.freightLabel, rightX, y, { align: 'right' })
    y += 6
  }

  drawLine(y - 2, primaryColor)
  y += 4

  doc.setFontSize(12)
  doc.setTextColor(...primaryColor)
  doc.setFont('helvetica', 'bold')
  addText('Grand Total', labelX, y, { align: 'right' })
  addText(formatCurrency(Number(quotation.totalAmount)), rightX, y, { align: 'right' })
  y += 12

  // --- BANK DETAILS ---
  if (hasBank) {
    drawLine(y, primaryColor)
    y += 5

    doc.setFontSize(11)
    doc.setTextColor(...primaryColor)
    doc.setFont('helvetica', 'bold')
    addText('Bank Details', margin, y)
    y += 7

    doc.setFontSize(9)
    doc.setTextColor(...textColor)
    doc.setFont('helvetica', 'normal')

    if (seller.bankAccountName) { addText(`Account Name: ${seller.bankAccountName}`, margin, y); y += 5 }
    if (seller.bankName) { addText(`Bank: ${seller.bankName}`, margin, y); y += 5 }
    if (seller.bankBranch) { addText(`Branch: ${seller.bankBranch}`, margin, y); y += 5 }
    if (seller.bankAccountNo) { addText(`A/c No: ${seller.bankAccountNo}`, margin, y); y += 5 }
    if (seller.bankIfsc) { addText(`IFSC: ${seller.bankIfsc}`, margin, y); y += 5 }

    y += 5
    drawLine(y, primaryColor)
    y += 5
  }

  // --- TERMS AND CONDITIONS ---
  if (hasPaymentTerm && termsSnapshot) {
    doc.setFontSize(11)
    doc.setTextColor(...primaryColor)
    doc.setFont('helvetica', 'bold')
    addText('Terms and Conditions', margin, y)
    y += 7

    doc.setFontSize(9)
    doc.setTextColor(...textColor)
    doc.setFont('helvetica', 'normal')

    for (const line of termsSnapshot.split('\n')) {
      if (line.trim()) {
        const splitLines = doc.splitTextToSize(line.trim(), pageWidth - 2 * margin - 10)
        for (const splitLine of splitLines) {
          if (y > pageHeight - 30) {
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

  // --- FOOTER (printed once) ---
  y += 6
  doc.setFontSize(8)
  doc.setTextColor(...lightTextColor)
  doc.setFont('helvetica', 'normal')
  addText('Looking forward for your business.', margin, y)
  y += 5
  doc.setFont('helvetica', 'italic')
  addText('This is a digitally generated document. No signature required.', margin, y)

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
  return { success: true }
}
