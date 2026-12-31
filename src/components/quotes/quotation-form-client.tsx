'use client'

import { useRouter } from 'next/navigation'
import { QuotationForm } from '@/components/quotes/quotation-form'
import type { Deal } from '@/types/crm'

interface QuotationFormClientProps {
  deal: Deal
  billingBranches: Array<{ id: string; name: string; state?: string | null }>
  termsTemplates: Array<{ id: string; name: string; lines: string[]; isDefault: boolean }>
  products: Array<{ id: string; name: string; variant: string | null; category: string | null; unit: string; defaultUnitPrice: number | null; unitCost: number | null; unitPrice: number | null }>
  dealId: string
  quotationId?: string
  initialData?: any
  sellerStateFallback?: string
}

export function QuotationFormClient({
  deal,
  billingBranches,
  termsTemplates,
  products,
  dealId,
  quotationId,
  initialData,
  sellerStateFallback,
}: QuotationFormClientProps) {
  const router = useRouter()

  return (
    <QuotationForm
      deal={deal as any}
      billingBranches={billingBranches as any[]}
      termsTemplates={termsTemplates as any[]}
      products={products as any[]}
      quotationId={quotationId}
      initialData={initialData}
      sellerStateFallback={sellerStateFallback}
      onSuccess={() => router.push('/quotes')}
      onClose={() => router.push(`/deals/${dealId}`)}
    />
  )
}
