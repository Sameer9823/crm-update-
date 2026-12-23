import { NextResponse } from 'next/server'
import { requireApiSession } from '@/lib/session'
import { PERMISSIONS } from '@/lib/permissions-data'
import { ownerScopeWhere } from '@/lib/record-scope-helpers'
import { getSalesDocument } from '@/services/sales-document.service'
import { generateDocumentPDF, type PDFDocumentData } from '@/lib/pdf-builder'

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const session = await requireApiSession()

    if (!(session.user.permissions as string[]).includes(PERMISSIONS['orders.view'].name)) {
      return NextResponse.json({ error: 'Insufficient permissions' }, { status: 403 })
    }

    const doc = await getSalesDocument(id)

    if (!doc) {
      return NextResponse.json({ error: 'Document not found' }, { status: 404 })
    }

    const pdfData: PDFDocumentData = {
      type: doc.type,
      number: doc.number,
      docDate: doc.docDate,
      customerName: doc.customerName,
      customerGstin: doc.customerGstin,
      customerAddress: doc.customerAddress,
      customerState: doc.customerState,
      customerPoNumber: doc.customerPoNumber,
      customerPoDate: doc.customerPoDate,
      expectedDeliveryDate: doc.expectedDeliveryDate,
      dueDate: doc.dueDate,
      paymentTerms: doc.paymentTerms,
      deliveryAddress: doc.deliveryAddress,
      freightLabel: doc.freightLabel,
      isInterState: doc.isInterState,
      taxableTotal: doc.taxableTotal,
      gstTotal: doc.gstTotal,
      grandTotal: doc.grandTotal,
      termsSnapshot: doc.termsSnapshot,
      sellerSnapshot: doc.sellerSnapshot,
      dealName: doc.deal?.name,
      quotationNumber: doc.quotation?.quotationNumber,
      items: doc.items.map((item: any) => ({
        productName: item.productName,
        supplierGroup: item.supplierGroup,
        hsnCode: item.hsnCode,
        quantity: item.quantity,
        uom: item.uom,
        unitPrice: item.unitPrice,
        gstRate: item.gstRate,
        taxableAmount: item.taxableAmount,
        gstAmount: item.gstAmount,
        totalAmount: item.totalAmount,
      })),
      organization: {
        name: 'Kawman ExAct',
        logo: undefined,
        address: undefined,
        phone: undefined,
        email: undefined,
        gstin: undefined,
      },
    }

    const pdfBuffer = generateDocumentPDF(pdfData)

    return new NextResponse(Buffer.from(pdfBuffer), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${doc.number}.pdf"`,
        'Cache-Control': 'private, max-age=3600',
      },
    })
  } catch (error) {
    if (error instanceof Error && error.message.includes('not found')) {
      return NextResponse.json({ error: 'Document not found' }, { status: 404 })
    }
    return NextResponse.json({ error: 'Failed to generate PDF' }, { status: 500 })
  }
}