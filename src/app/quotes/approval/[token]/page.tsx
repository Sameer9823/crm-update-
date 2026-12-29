import { getQuotationApprovalByToken } from '@/services/quote-approval.service'
import { QuotationApprovalActions } from '@/components/quotes/quotation-approval-actions'
import { PublicLightPage } from '@/components/layout/public-light-page'

export default async function QuotationApprovalPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>
  searchParams: Promise<{ action?: string }>
}) {
  const { token } = await params
  const { action } = await searchParams
  const quotation = await getQuotationApprovalByToken(token)

  if (!quotation) {
    return (
      <PublicLightPage>
        <div className="max-w-xl mx-auto p-6 text-center">
          <h1 className="text-xl font-bold">Invalid or expired link</h1>
          <p className="text-sm text-[var(--color-text-muted)]">
            This approval link is no longer valid. Please ask the sender to send a new approval email.
          </p>
        </div>
      </PublicLightPage>
    )
  }

  return (
    <PublicLightPage>
      <QuotationApprovalActions quotation={quotation} token={token} preSelectAction={action} />
    </PublicLightPage>
  )
}
