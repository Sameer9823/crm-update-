import { describe, it, expect } from 'vitest'
import { generateQuotePDF } from '@/lib/quote-pdf'

describe('quote-pdf', () => {
  it('generates a PDF buffer that starts with %PDF', () => {
    const mockQuotation = {
      id: 'q-1',
      seq: 1,
      quotationNumber: 'QN-000001',
      customerName: 'Test Customer Pvt Ltd',
      customerLocation: 'Mumbai, Maharashtra',
      contactName: 'John Doe',
      contactEmail: 'john@test.com',
      contactPhone: '+91-9876543210',
      salespersonName: 'Jane Smith',
      quotationDate: new Date('2024-01-15'),
      validityDate: new Date('2024-02-15'),
      deliveryDate: new Date('2024-02-01'),
      contractType: 'Annual',
      freightLabel: 'Paid',
      customerGstin: '27AAACA1234A1Z5',
      customerAddress: '123 Test Street, Mumbai',
      customerState: 'Maharashtra',
      salespersonName: 'Jane Smith',
      isInterState: false,
      subtotal: 10000,
      gstAmount: 1800,
      cgstAmount: 900,
      sgstAmount: 900,
      totalAmount: 11800,
      freightLabel: 'Paid',
      items: [
        {
          id: 'qi-1',
          quotationId: 'q-1',
          productId: 'p-1',
          productName: 'Test Product A',
          supplierGroup: 'Group A',
          hsnCode: '9987',
          quantity: 10,
          unit: 'kg',
          unitPrice: 1000,
          gstRate: 18,
          taxableAmount: 10000,
          gstAmount: 1800,
          totalAmount: 11800,
          sort: 0,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ],
      organizationId: 'org-1',
      dealId: 'deal-1',
      companyId: null,
      contactId: null,
      createdById: 'user-1',
      billingBranchId: null,
      termsTemplateId: null,
      termsSnapshot: null,
      customerGstin: '27AAACA1234A1Z5',
      customerAddress: '123 Test Street, Mumbai',
      customerState: 'Maharashtra',
      isInterState: false,
      sellerSnapshot: null,
      requestedAt: new Date(),
      approvedById: null,
      approvedAt: null,
      rejectedById: null,
      rejectedAt: null,
      rejectedReason: null,
      requestedAt: new Date(),
      sentAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    }

    const mockOrganization = {
      name: 'Kawman ExAct Pvt Ltd',
      address: '456 Business Park, Delhi',
      phone: '+91-11-23456789',
      email: 'info@kawman.com',
      gstin: '07AAACA1234A1Z5',
    }

    const pdfBuffer = generateQuotePDF({
      quotation: mockQuotation as any,
      organization: mockOrganization,
      billingBranch: null,
      termsSnapshot: 'Terms and conditions apply.\nPayment due within 30 days.',
    })

    expect(pdfBuffer).toBeInstanceOf(Uint8Array)
    expect(pdfBuffer.length).toBeGreaterThan(1000)
    // PDF files start with %PDF
    const header = String.fromCharCode(...pdfBuffer.slice(0, 5))
    expect(header).toBe('%PDF-')
  })

  it('handles inter-state quotations with IGST', () => {
    const mockQuotation = {
      id: 'q-2',
      seq: 2,
      quotationNumber: 'QN-000002',
      customerName: 'Inter State Customer',
      customerLocation: 'Bangalore, Karnataka',
      contactName: 'Bob Wilson',
      contactEmail: 'bob@interstate.com',
      contactPhone: '+91-9876543211',
      salespersonName: 'Jane Smith',
      quotationDate: new Date('2024-01-15'),
      validityDate: new Date('2024-02-15'),
      isInterState: true,
      subtotal: 50000,
      gstAmount: 9000,
      cgstAmount: 0,
      sgstAmount: 0,
      totalAmount: 59000,
      items: [
        {
          id: 'qi-2',
          quotationId: 'q-2',
          productId: 'p-2',
          productName: 'Inter State Product',
          supplierGroup: 'Group B',
          hsnCode: '9988',
          quantity: 100,
          unit: 'pcs',
          unitPrice: 500,
          gstRate: 18,
          taxableAmount: 50000,
          gstAmount: 9000,
          totalAmount: 59000,
          sort: 0,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ],
      organizationId: 'org-1',
      dealId: 'deal-2',
      companyId: null,
      contactId: null,
      createdById: 'user-1',
      billingBranchId: null,
      termsTemplateId: null,
      termsSnapshot: null,
      customerGstin: '29AAACA5678B2Z6',
      customerAddress: '456 Inter State Ave, Bangalore',
      customerState: 'Karnataka',
      isInterState: true,
      sellerSnapshot: null,
      requestedAt: new Date(),
      approvedById: null,
      approvedAt: null,
      rejectedById: null,
      rejectedAt: null,
      rejectedReason: null,
      requestedAt: new Date(),
      sentAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    }

    const mockOrganization = {
      name: 'Kawman ExAct Pvt Ltd',
      address: '456 Business Park, Delhi',
      phone: '+91-11-23456789',
      email: 'info@kawman.com',
      gstin: '07AAACA1234A1Z5',
    }

    const pdfBuffer = generateQuotePDF({
      quotation: mockQuotation as any,
      organization: mockOrganization,
      billingBranch: null,
      termsSnapshot: null,
    })

    expect(pdfBuffer).toBeInstanceOf(Uint8Array)
    expect(pdfBuffer.length).toBeGreaterThan(1000)
    const header = String.fromCharCode(...pdfBuffer.slice(0, 5))
    expect(header).toBe('%PDF-')
  })
})