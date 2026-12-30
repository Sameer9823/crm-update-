import { NextResponse } from 'next/server'
import { requireApiSession } from '@/lib/session'
import { PERMISSIONS } from '@/lib/permissions-data'
import { getQuotationById } from '@/services/quote.service'
import { generateQuotePDF } from '@/lib/quote-pdf'

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const session = await requireApiSession()

    if (!(session.user.permissions as string[]).includes(PERMISSIONS['quotes.view'].name)) {
      return NextResponse.json({ error: 'Insufficient permissions' }, { status: 403 })
    }

    const quotation = await getQuotationById(id, {
      organizationId: session.user.organizationId,
      id: session.user.id,
      roles: session.user.roles,
    })
    if (!quotation) {
      return NextResponse.json({ error: 'Quotation not found' }, { status: 404 })
    }

    const seller = quotation.sellerSnapshot ?? (quotation as any).organization ?? {}

    const pdfBuffer = await generateQuotePDF({
      quotation,
      organization: {
        name: seller.name ?? null,
        logo: seller.logo ?? null,
        address: seller.address ?? null,
        phone: seller.phone ?? null,
        email: seller.email ?? null,
        gstin: seller.gstin ?? null,
        bankAccountName: seller.bankAccountName ?? null,
        bankName: seller.bankName ?? null,
        bankBranch: seller.bankBranch ?? null,
        bankAccountNo: seller.bankAccountNo ?? null,
        bankIfsc: seller.bankIfsc ?? null,
      },
      termsSnapshot: quotation.termsSnapshot ?? null,
    })

    return new NextResponse(Buffer.from(pdfBuffer), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${quotation.quotationNumber}.pdf"`,
        'Cache-Control': 'private, max-age=3600',
      },
    })
  } catch (error) {
    if (error instanceof Error && (error.message.includes('Not authenticated') || error.message.includes('session') || error.message.includes('No session'))) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    return NextResponse.json({ error: 'Failed to generate PDF' }, { status: 500 })
  }
}
