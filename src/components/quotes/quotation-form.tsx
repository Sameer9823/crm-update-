'use client'

import { productOptionLabel } from '@/types/sales'
import { findProductByName, projectProductNames } from '@/lib/product-match'
import { useState, useEffect } from 'react'
import { useForm, useFieldArray } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Plus, Trash2, Loader2, X, AlertCircle, CheckCircle, GripVertical } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { DatePicker } from '@/components/ui/date-picker'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import { AddressFields } from '@/components/crm/address-fields'
import { SearchableSelect } from '@/components/crm/searchable-select'
import { formatAddress } from '@/lib/address'
import { format, parseISO } from 'date-fns'
import { TotalsDisplay } from './totals-display'
import { CONTRACT_TYPES, FREIGHT_OPTIONS, SOURCE_OPTIONS, UOM_OPTIONS } from '@/lib/quote-options'
import { recalculateForDb, determineInterState } from '@/lib/quote-calc'
import { getSellerStateAction } from '@/app/quotes/actions'
import { getStateCode } from '@/lib/state-codes'
import { OTHER_PRODUCT_SENTINEL } from '@/lib/sales-money'
import type { Deal } from '@/types/crm'

interface ProductOption {
  id: string
  name: string
  variant: string | null
  category: string | null
  unit: string
  defaultUnitPrice: number | null
  unitCost: number | null
  unitPrice: number | null
}

const itemSchema = z.object({
  id: z.string().optional(),
  productId: z.string().optional(),
  productName: z.string().optional(),
  hsnCode: z.string().optional(),
  quantity: z.coerce.number().gt(0, 'Quantity must be greater than 0'),
  unit: z.string().min(1, 'UOM is required'),
  unitPrice: z.coerce.number().min(0, 'Unit price cannot be negative'),
  gstRate: z.coerce.number().min(0).max(28, 'GST rate must be between 0 and 28'),
}).refine((data) => data.productId || data.productName, {
  message: 'Either product or product name is required',
  path: ['productName'],
})

const createQuotationSchema = z.object({
  dealId: z.string().min(1, 'Deal is required'),
  companyId: z.string().optional(),
  contactId: z.string().optional(),
  customerName: z.string().min(1, 'Customer name is required'),
  customerLocation: z.string().optional(),
  customerGstin: z.string().optional(),
  customerAddress: z.string().optional(),
  customerState: z.string().optional(),
  contactName: z.string().optional(),
  contactEmail: z.string().email('Invalid email').optional().or(z.literal('')),
  contactPhone: z.string().optional(),
  salespersonName: z.string().min(1, 'Salesperson name is required'),
  quotationDate: z.string().min(1, 'Quotation date is required'),
  validityDate: z.string().min(1, 'Validity date is required'),
  deliveryDate: z.string().optional(),
  contractType: z.string().optional(),
  freightLabel: z.string().optional(),
  billingBranchId: z.string().optional(),
  termsTemplateId: z.string().optional(),
  items: z.array(itemSchema).min(1, 'At least one item is required'),
  termsSnapshot: z.string().optional(),
  // Delivery address choice
  deliveryAddressType: z.enum(['COMPANY', 'DIFFERENT']).optional(),
  delivery: z.object({
    country: z.string().optional().or(z.literal('')),
    address: z.string().optional().or(z.literal('')),
    city: z.string().optional().or(z.literal('')),
    state: z.string().optional().or(z.literal('')),
    pinCode: z.string().optional().or(z.literal('')),
  }).optional(),
  deliveryRecipientName: z.string().optional().or(z.literal('')),
  deliveryRecipientPhone: z.string().optional().or(z.literal('')),
}).refine(
  (data) => new Date(data.validityDate) >= new Date(data.quotationDate),
  { message: 'Validity date must not be before quotation date', path: ['validityDate'] }
).refine(
  (data) => {
    if (data.deliveryAddressType === 'DIFFERENT') {
      const d = data.delivery ?? {}
      return Boolean(d.country?.trim()) && Boolean(d.address?.trim()) && Boolean(d.city?.trim())
    }
    return true
  },
  { message: 'Country, address and city are required for a different delivery address', path: ['delivery'] }
)

type FormData = z.infer<typeof createQuotationSchema>

interface ItemFormData {
  id?: string
  productId?: string
  productName?: string
  hsnCode?: string
  quantity: number
  unit: string
  unitPrice: number
  gstRate: number
}

export interface CompanyChoice {
  id: string
  name: string
  address?: string | null
  city?: string | null
  state?: string | null
  country?: string | null
  pinCode?: string | null
  gstin?: string | null
}

export interface ContactChoice {
  id: string
  name: string
  email?: string | null
  phone?: string | null
  companyId?: string | null
  isPrimary: boolean
}

interface QuotationFormProps {
  companies?: CompanyChoice[]
  contacts?: ContactChoice[]
  deal: Deal
  billingBranches: Array<{ id: string; name: string; state?: string | null }>
  sellerStateFallback?: string
  termsTemplates: Array<{ id: string; name: string; lines: string[]; isDefault: boolean }>
  products: Array<{ id: string; name: string; variant: string | null; category: string | null; unit: string; defaultUnitPrice: number | null; unitCost: number | null; unitPrice: number | null }>
  onSuccess?: () => void
  onClose: () => void
  initialData?: FormData
  quotationId?: string
}

function formatDateForInput(date: Date): string {
  return date.toISOString().split('T')[0]
}

export function QuotationForm({
  deal,
  billingBranches,
  termsTemplates,
  products,
  companies = [],
  contacts = [],
  onSuccess,
  onClose,
  initialData,
  quotationId,
}: QuotationFormProps) {
  const [items, setItems] = useState<ItemFormData[]>([])
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [gstinState, setGstinState] = useState<string | null>(null)
  const [gstinLoading, setGstinLoading] = useState(true)
  const [totals, setTotals] = useState<{
    subtotal: number
    gstAmount: number
    totalAmount: number
    cgstAmount: number
    sgstAmount: number
    igstAmount: number
    isInterState: boolean
  } | null>(null)
  const [gstWarning, setGstWarning] = useState<string | null>(null)

  const isEdit = Boolean(quotationId)

  // New quote: start from the records linked to the deal. The company's primary
  // contact is used only when the deal names no contact of its own.
  const dealCompanyId: string | undefined = (deal as any)?.companyId || undefined
  const dealCompany = companies.find((c) => c.id === dealCompanyId)
  const dealContactId: string | undefined = (deal as any)?.contactId || undefined
  const dealContact = contacts.find((c) => c.id === dealContactId)
  const dealContactFits = !dealContact?.companyId || dealContact.companyId === dealCompanyId
  const primaryContact = dealCompanyId && !dealContactId && !(deal as any)?.contactPerson
    ? contacts.find((c) => c.companyId === dealCompanyId && c.isPrimary)
    : undefined

  // The quote dropdown must never offer the free-text sentinel; legacy lines
  // still render through the "__legacy__" option below.
  const productOptions = products.filter((product) => product.id !== OTHER_PRODUCT_SENTINEL)

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    control,
    formState: { errors },
  } = useForm<FormData>({
    resolver: zodResolver(createQuotationSchema) as any,
    defaultValues: quotationId && initialData
      ? {
          dealId: initialData.dealId ?? deal.id,
          companyId: initialData.companyId ?? undefined,
          contactId: initialData.contactId ?? undefined,
          customerName: initialData.customerName ?? deal.company,
          customerLocation: initialData.customerLocation ?? deal.city ?? undefined,
          customerGstin: initialData.customerGstin ?? undefined,
          customerAddress: initialData.customerAddress ?? (deal as any)?.companyAddress ?? undefined,
          customerState: initialData.customerState ?? (deal as any)?.companyState ?? undefined,
          contactName: initialData.contactName ?? (deal as any)?.contactPerson ?? undefined,
          contactEmail: initialData.contactEmail ?? (deal as any)?.contactEmail ?? undefined,
          contactPhone: initialData.contactPhone ?? (deal as any)?.contactMobile ?? undefined,
          salespersonName: initialData.salespersonName ?? deal.owner ?? 'Sales Person',
          quotationDate: initialData.quotationDate ? new Date(initialData.quotationDate).toISOString().split('T')[0] : formatDateForInput(new Date()),
          validityDate: initialData.validityDate ? new Date(initialData.validityDate).toISOString().split('T')[0] : formatDateForInput(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)),
          deliveryDate: initialData.deliveryDate ? new Date(initialData.deliveryDate).toISOString().split('T')[0] : undefined,
          contractType: initialData.contractType ?? CONTRACT_TYPES[0].value,
          freightLabel: initialData.freightLabel ?? FREIGHT_OPTIONS[0].value,
          billingBranchId: initialData.billingBranchId ?? (billingBranches.length > 0 ? (billingBranches[0]?.id ?? undefined) : undefined),
          termsTemplateId: initialData.termsTemplateId ?? (termsTemplates.length > 0 ? (termsTemplates.find(t => t.isDefault)?.id ?? termsTemplates[0]?.id ?? undefined) : undefined),
          items: [],
          termsSnapshot: initialData.termsSnapshot ?? (termsTemplates.length > 0 ? (termsTemplates.find(t => t.isDefault)?.lines.join('\n') ?? termsTemplates[0]?.lines.join('\n') ?? '') : ''),
          deliveryAddressType: initialData.deliveryAddressType ?? 'COMPANY',
          delivery: {
            country: initialData.delivery?.country ?? undefined,
            address: initialData.delivery?.address ?? undefined,
            city: initialData.delivery?.city ?? undefined,
            state: initialData.delivery?.state ?? undefined,
            pinCode: initialData.delivery?.pinCode ?? undefined,
          },
          deliveryRecipientName: initialData.deliveryRecipientName ?? undefined,
          deliveryRecipientPhone: initialData.deliveryRecipientPhone ?? undefined,
        }
      : {
          dealId: deal.id,
          companyId: dealCompanyId,
          contactId: (dealContactFits ? dealContactId : undefined) ?? primaryContact?.id,
          customerName: deal.company,
          customerLocation: deal.city ?? dealCompany?.city ?? undefined,
          customerGstin: dealCompany?.gstin ?? undefined,
          customerAddress: dealCompany ? formatAddress(dealCompany) || undefined : undefined,
          customerState: dealCompany?.state ?? (deal as any)?.companyState ?? undefined,
          contactName: (deal as any)?.contactPerson ?? primaryContact?.name ?? undefined,
          contactEmail: (deal as any)?.contactEmail ?? primaryContact?.email ?? undefined,
          contactPhone: (deal as any)?.contactMobile ?? primaryContact?.phone ?? undefined,
          salespersonName: deal.owner ?? 'Sales Person',
          quotationDate: formatDateForInput(new Date()),
          validityDate: formatDateForInput(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)),
          deliveryDate: undefined,
          contractType: CONTRACT_TYPES[0].value,
          freightLabel: FREIGHT_OPTIONS[0].value,
          billingBranchId: billingBranches.length > 0 ? (billingBranches[0]?.id ?? undefined) : undefined,
          termsTemplateId: termsTemplates.length > 0 ? (termsTemplates.find(t => t.isDefault)?.id ?? termsTemplates[0]?.id ?? undefined) : undefined,
          items: [],
          termsSnapshot: termsTemplates.length > 0 ? (termsTemplates.find(t => t.isDefault)?.lines.join('\n') ?? termsTemplates[0]?.lines.join('\n') ?? '') : '',
          deliveryAddressType: 'COMPANY',
          delivery: {},
          deliveryRecipientName: undefined,
          deliveryRecipientPhone: undefined,
        },
  })
// Handle company selection: fill address, city, state, GST
  const handleCompanyChange = (value: string) => {
    if (value && value === companyValue) return
    const company = companies.find((c) => c.id === value)
    if (company) {
      setValue('companyId', company.id)
      setValue('customerName', company.name, { shouldValidate: true })
      setValue('customerAddress', formatAddress(company))
      setValue('customerLocation', company.city ?? '')
      setValue('customerState', company.state ?? '')
      setValue('customerGstin', company.gstin ?? '')
      fillContact(contacts.find((c) => c.companyId === company.id && c.isPrimary))
      return
    }
    // A new name, or cleared. Details of a previously linked company must go.
    setValue('customerName', value, { shouldValidate: true })
    if (companyId) {
      setValue('companyId', '')
      setValue('customerAddress', '')
      setValue('customerLocation', '')
      setValue('customerState', '')
      setValue('customerGstin', '')
      fillContact()
    }
  }

  // Handle contact selection: fill name, email, phone
  const handleContactChange = (value: string) => {
    const contact = contacts.find((c) => c.id === value)
    if (contact) fillContact(contact)
    // Clearing only removes the link; the typed contact details stay.
    else if (!value) setValue('contactId', '')
  }

  const fillContact = (contact?: ContactChoice) => {
    setValue('contactId', contact?.id ?? '')
    setValue('contactName', contact?.name ?? '')
    setValue('contactEmail', contact?.email ?? '')
    setValue('contactPhone', contact?.phone ?? '')
  }

  const companyId = watch('companyId') || ''
  const contactId = watch('contactId') || ''
  const customerName = watch('customerName') || ''
  const contactName = watch('contactName') || ''
  const selectedCompany = companies.find((c) => c.id === companyId)

  // The current selection is always listed, so a typed name, or a record the
  // user cannot see, shows as its saved name and never as an id.
  const companyOptions = companies.map((c) => ({ value: c.id, label: c.name }))
  const companyValue = companyId || customerName
  if (companyValue && !companies.some((c) => c.id === companyValue)) {
    companyOptions.unshift({ value: companyValue, label: customerName })
  }
  const contactOptions = contacts
    .filter((c) => !companyId || c.companyId === companyId)
    .map((c) => ({ value: c.id, label: c.name }))
  if (contactId && !contactOptions.some((o) => o.value === contactId)) {
    contactOptions.unshift({ value: contactId, label: contactName || 'Linked contact' })
  }

  const watchedItems = watch('items')
  const watchedBillingBranchId = watch('billingBranchId')
  const watchedCustomerState = watch('customerState')
  const watchedDeliveryType = watch('deliveryAddressType')
  const watchedDeliveryState = watch('delivery')?.state

  // Recalculate totals when items or billing branch changes
  useEffect(() => {
    getSellerStateAction().then((s) => {
      setGstinState(s)
      setGstinLoading(false)
    }).catch(() => setGstinLoading(false))
  }, [])

  useEffect(() => {
    if (items.length === 0) {
      setTotals(null)
      return
    }

    // Find selected billing branch
    const billingBranch = billingBranches.find(b => b.id === watchedBillingBranchId)
    const sellerState = billingBranch?.state || billingBranches.find((b) => b.state)?.state || gstinState || undefined
    // GST state: delivery state when a different delivery address is chosen,
    // otherwise the company/customer state.
    const customerState =
      watchedDeliveryType === 'DIFFERENT' && watchedDeliveryState
        ? watchedDeliveryState
        : watchedCustomerState || (deal as any)?.companyState
    const customerCountry =
      watchedDeliveryType === 'DIFFERENT'
        ? (watch('delivery')?.country ?? 'India')
        : (selectedCompany?.country ?? (deal as any)?.companyCountry ?? 'India')

    // Compare state codes, not typed text
    const sellerCode = getStateCode('India', sellerState ?? null)
    const customerCode = getStateCode(customerCountry, customerState ?? null)
    const { isInterState, warning, isExport } = determineInterState(
      sellerCode ?? sellerState,
      customerCode ?? customerState,
      'India',
      customerCountry
    )
    setGstWarning(gstinLoading ? null : (warning ?? null))

    const lineInputs = items.map(item => ({
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      gstRate: item.gstRate,
    }))

    const result = recalculateForDb(lineInputs, isInterState)

    setTotals({
      subtotal: Number(result.subtotal),
      gstAmount: Number(result.gstAmount),
      totalAmount: Number(result.totalAmount),
      cgstAmount: isInterState ? 0 : Number(result.gstAmount) / 2,
      sgstAmount: isInterState ? 0 : Number(result.gstAmount) / 2,
      igstAmount: isInterState ? Number(result.gstAmount) : 0,
      isInterState,
    })
  }, [items, watchedBillingBranchId, watchedCustomerState, watchedDeliveryType, watchedDeliveryState, billingBranches, gstinState, gstinLoading, deal, selectedCompany?.country])

  // Prefill items from deal items (or productsDiscussed/customProductNames fallback)
  useEffect(() => {
    getSellerStateAction().then((s) => {
      setGstinState(s)
      setGstinLoading(false)
    }).catch(() => setGstinLoading(false))
  }, [])

  useEffect(() => {
    if (items.length > 0) return
    const dealItems = (deal as any)?.items ?? []
    const sourceItems = (initialData?.items && initialData.items.length > 0) ? initialData.items : dealItems
    if (sourceItems.length > 0) {
      setItems(sourceItems.map((item: any) => ({
        id: item.id,
        productId: item.productId,
        productName: item.productName || '',
        hsnCode: item.hsnCode,
        quantity: item.quantity,
        unit: item.unit ?? 'kg',
        unitPrice: item.unitPrice,
        gstRate: item.gstRate ?? 18,
      })))
    } else {
      const names = projectProductNames(deal as any)
      if (names.length > 0) {
        const { qtyYr, uom, pricePerQty } = deal as any
        setItems(names.map((name) => {
          const match = findProductByName(products as any[], name) as any
          return {
            productId: match?.id,
            productName: match ? productOptionLabel({ name: match.name, variant: match.variant }) : name,
            quantity: Number(qtyYr) > 0 ? Number(qtyYr) : 1,
            unit: uom?.trim() || match?.unit || 'kg',
            unitPrice: Number(pricePerQty) > 0 ? Number(pricePerQty) : Number(match?.defaultUnitPrice ?? 0),
            gstRate: 18,
          }
        }))
      }
    }
  }, [initialData?.items, (deal as any)?.items, (deal as any)?.productsDiscussed, (deal as any)?.customProductNames, items.length])

  // Sync items state with form
  useEffect(() => {
    getSellerStateAction().then((s) => {
      setGstinState(s)
      setGstinLoading(false)
    }).catch(() => setGstinLoading(false))
  }, [])

  useEffect(() => {
    if (items.length !== watchedItems?.length) {
      setValue('items', items, { shouldValidate: true })
    }
  }, [items, watchedItems, setValue])

  // Sync terms snapshot
  useEffect(() => {
    getSellerStateAction().then((s) => {
      setGstinState(s)
      setGstinLoading(false)
    }).catch(() => setGstinLoading(false))
  }, [])

  useEffect(() => {
    const template = termsTemplates.find(t => t.id === watch('termsTemplateId'))
    if (template && !initialData) {
      setValue('termsSnapshot', template.lines.join('\n'))
    }
  }, [watch('termsTemplateId'), termsTemplates, initialData, setValue, watch])

  const addItem = () => {
    setItems(prev => [...prev, { quantity: 1, unit: 'kg', unitPrice: 0, gstRate: 18 }])
  }

  const removeItem = (index: number) => {
    setItems(prev => prev.filter((_, i) => i !== index))
  }

  const updateItem = (index: number, field: keyof ItemFormData, value: any) => {
    setItems(prev => {
      const next = [...prev]
      next[index] = { ...next[index], [field]: value }
      return next
    })
  }

  const computeAmount = (item: ItemFormData): string => {
    if (item.unitPrice === undefined || item.unitPrice === null) return '—'
    return (item.quantity * item.unitPrice).toFixed(2)
  }

  const onSubmit = async (data: FormData): Promise<void> => {
    setError(null)
    setSuccess(null)
    setIsSubmitting(true)
    // Block saving for Indian customers when GST state is missing
    if (gstWarning && /Missing/.test(gstWarning)) {
      setError(gstWarning)
      setIsSubmitting(false)
      return
    }

    // New lines (no existing id) must use a catalog product. Legacy lines keep
    // their id and may retain a free-text name from an older quotation.
    if (items.some((item) => !item.productId && (!isEdit || !item.id))) {
      setError('Select a catalog product for every line.')
      setIsSubmitting(false)
      return
    }

    try {
      const url = isEdit ? `/api/quotes/${quotationId}` : '/api/quotes'
      const method = isEdit ? 'PATCH' : 'POST'
      const { delivery, deliveryAddressType, ...restData } = data
      const d = delivery ?? {}
      const bodyData = {
        ...restData,
        // An empty id means "not linked": null clears it on edit, omitted on create.
        companyId: restData.companyId || (isEdit ? null : undefined),
        contactId: restData.contactId || (isEdit ? null : undefined),
        deliveryAddressType,
        deliveryAddress: d.address ?? undefined,
        deliveryCity: d.city ?? undefined,
        deliveryState: d.state ?? undefined,
        deliveryCountry: d.country ?? undefined,
        deliveryPinCode: d.pinCode ?? undefined,
        deliveryRecipientName: restData.deliveryRecipientName ?? undefined,
        deliveryRecipientPhone: restData.deliveryRecipientPhone ?? undefined,
        items: items.map(item => ({
          id: item.id,
          productId: item.productId === OTHER_PRODUCT_SENTINEL ? undefined : item.productId,
          productName: item.productName,
          hsnCode: item.hsnCode,
          quantity: item.quantity,
          unit: item.unit,
          unitPrice: item.unitPrice,
          gstRate: item.gstRate,
        })),
      }
      const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyData),
      })

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.error ?? `Failed to ${isEdit ? 'update' : 'create'} quotation`)
      }

      setSuccess(`Quotation ${isEdit ? 'updated' : 'created'} successfully!`)
      setItems([])
      onSuccess?.()

      setTimeout(() => {
        onClose()
      }, 1500)
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to ${isEdit ? 'update' : 'create'} quotation`)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="w-full max-w-5xl max-h-[90vh] overflow-y-auto bg-[var(--color-bg-card)] rounded-xl border border-[var(--color-border)] shadow-xl">
        <form onSubmit={handleSubmit(onSubmit)} className="p-6 space-y-6">
          <div className="flex items-center justify-between">
            <CardTitle className="text-xl">{quotationId ? 'Edit Quotation' : 'Create Quotation'}</CardTitle>
            <Button type="button" variant="ghost" size="icon" onClick={onClose}>
              <X className="h-5 w-5" />
            </Button>
          </div>

          {error && (
            <div className="flex items-center gap-2 p-3 rounded-lg bg-[var(--color-danger)]/10 border border-[var(--color-danger)]/30 text-[var(--color-danger)]">
              <AlertCircle className="h-4 w-4 flex-shrink-0" />
              <span className="text-sm">{error}</span>
            </div>
          )}

          {success && (
            <div className="flex items-center gap-2 p-3 rounded-lg bg-[var(--color-success)]/10 border border-[var(--color-success)]/30 text-[var(--color-success)]">
              <CheckCircle className="h-4 w-4 flex-shrink-0" />
              <span className="text-sm">{success}</span>
            </div>
          )}

          {/* Deal Reference */}
          <Card className="bg-[var(--color-bg-hover)]">
            <CardContent className="pt-4">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                <div>
                  <span className="text-[var(--color-text-muted)]">Deal</span>
                  <p className="font-medium">{deal.name}</p>
                </div>
                <div>
                  <span className="text-[var(--color-text-muted)]">Customer</span>
                  <p className="font-medium">{deal.company}</p>
                </div>
                <div>
                  <span className="text-[var(--color-text-muted)]">Contact</span>
                  <p className="font-medium">{deal.contactPerson ?? '—'}</p>
                </div>
                <div>
                  <span className="text-[var(--color-text-muted)]">Location</span>
                  <p className="font-medium">{deal.city ?? '—'}</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Separator />

          {/* Customer & Contact Info */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1 md:col-span-2">
              <Label>Customer Name *</Label>
              <SearchableSelect
                options={companyOptions}
                value={companyValue}
                onChange={handleCompanyChange}
                placeholder="Select a company or type a new one"
                allowCustom
              />
              {errors.customerName && <p className="text-sm text-[var(--color-danger)]" role="alert">{errors.customerName.message}</p>}
            </div>
            <div className="space-y-1">
              <Label>Customer Location</Label>
              <Input
                id="customerLocation"
                {...register('customerLocation')}
                placeholder="City, State"
              />
            </div>
            <div className="space-y-1">
              <Label>Saved contact</Label>
              <SearchableSelect
                options={contactOptions}
                value={contactId}
                onChange={handleContactChange}
                placeholder="Select a saved contact"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="contactName">Contact Person</Label>
              <Input
                id="contactName"
                {...register('contactName')}
                placeholder="Contact person name"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="contactEmail">Contact Email</Label>
              <Input
                id="contactEmail"
                type="email"
                {...register('contactEmail')}
                placeholder="contact@customer.com"
                aria-invalid={errors.contactEmail ? 'true' : 'false'}
              />
              {errors.contactEmail && <p className="text-sm text-[var(--color-danger)]" role="alert">{errors.contactEmail.message}</p>}
            </div>
            <div className="space-y-1">
              <Label htmlFor="contactPhone">Contact Phone</Label>
              <Input
                id="contactPhone"
                {...register('contactPhone')}
                placeholder="+91-9876543210"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="customerGstin">Customer GSTIN</Label>
              <Input
                id="customerGstin"
                {...register('customerGstin')}
                placeholder="27AAACA1234A1Z5"
                maxLength={15}
              />
            </div>
            <div className="space-y-1 md:col-span-2">
              <Label htmlFor="customerAddress">Customer Address</Label>
              <Input
                id="customerAddress"
                {...register('customerAddress')}
                placeholder="Full address"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="customerState">Customer State</Label>
              <Input
                id="customerState"
                {...register('customerState')}
                placeholder="State (e.g., Maharashtra)"
              />
            </div>
          </div>

          {/* Delivery Address */}
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Delivery Address</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-[var(--color-text-muted)]">Delivery address type</Label>
                <div className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="deliveryAddressType"
                    value="COMPANY"
                    checked={watch('deliveryAddressType') === 'COMPANY' || watch('deliveryAddressType') === undefined}
                    onChange={() => setValue('deliveryAddressType', 'COMPANY')}
                    className="h-4 w-4 text-[var(--color-primary)]"
                  />
                  <Label className="text-sm cursor-pointer select-none">Company address (default)</Label>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="deliveryAddressType"
                    value="DIFFERENT"
                    checked={watch('deliveryAddressType') === 'DIFFERENT'}
                    onChange={() => setValue('deliveryAddressType', 'DIFFERENT')}
                    className="h-4 w-4 text-[var(--color-primary)]"
                  />
                  <Label className="text-sm cursor-pointer select-none">Different address</Label>
                </div>
                {watch('deliveryAddressType') === 'DIFFERENT' && (
                  <div className="pt-2">
                    <Button type="button" size="sm" variant="outline" onClick={() => {
                      const company = (deal as any)?.company
                      if (company) {
                        setValue('delivery.country', company.country ?? '')
                        setValue('delivery.address', company.address ?? '')
                        setValue('delivery.city', company.city ?? '')
                        setValue('delivery.state', company.state ?? '')
                        setValue('delivery.pinCode', company.pinCode ?? '')
                      }
                    }}>
                      Copy company address
                    </Button>
                    <AddressFields
                      prefix="delivery"
                      values={watch('delivery')}
                      onChange={(field, value) => setValue(field as any, value)}
                      required
                    />
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                      <div className="space-y-1">
                        <Label htmlFor="deliveryRecipientName">Recipient Name</Label>
                        <Input
                          id="deliveryRecipientName"
                          {...register('deliveryRecipientName')}
                          placeholder="Recipient name"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="deliveryRecipientPhone">Recipient Phone</Label>
                        <Input
                          id="deliveryRecipientPhone"
                          {...register('deliveryRecipientPhone')}
                          placeholder="+91-9876543210"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
              {gstWarning && (
                <div className="rounded-md border border-[var(--color-danger)]/30 bg-[var(--color-danger)]/10 p-3 text-xs text-[var(--color-danger)]">
                  {gstWarning}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Dates & Sales Person */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="space-y-1">
              <Label htmlFor="salespersonName">Sales Person *</Label>
              <Input
                id="salespersonName"
                {...register('salespersonName')}
                placeholder="Sales person name"
                aria-invalid={errors.salespersonName ? 'true' : 'false'}
              />
              {errors.salespersonName && <p className="text-sm text-[var(--color-danger)]" role="alert">{errors.salespersonName.message}</p>}
            </div>
            <div className="space-y-1">
              <Label htmlFor="quotationDate">Quotation Date *</Label>
              <Input
                id="quotationDate"
                type="date"
                {...register('quotationDate')}
                aria-invalid={errors.quotationDate ? 'true' : 'false'}
              />
              {errors.quotationDate && <p className="text-sm text-[var(--color-danger)]" role="alert">{errors.quotationDate.message}</p>}
            </div>
            <div className="space-y-1">
              <Label htmlFor="validityDate">Validity Till *</Label>
              <Input
                id="validityDate"
                type="date"
                {...register('validityDate')}
                aria-invalid={errors.validityDate ? 'true' : 'false'}
              />
              {errors.validityDate && <p className="text-sm text-[var(--color-danger)]" role="alert">{errors.validityDate.message}</p>}
            </div>
            <div className="space-y-1">
              <Label htmlFor="deliveryDate">Expected Delivery Date</Label>
              <Input
                id="deliveryDate"
                type="date"
                {...register('deliveryDate')}
              />
            </div>
          </div>

          {/* Contract, Freight, Branch, Template */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="space-y-1">
              <Label htmlFor="contractType">Contract Type</Label>
              <Select value={watch('contractType') ?? CONTRACT_TYPES[0].value} onValueChange={v => setValue('contractType', v)}>
                <SelectTrigger><SelectValue placeholder="Contract Type" /></SelectTrigger>
                <SelectContent>
                  {CONTRACT_TYPES.map(opt => <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="freightLabel">Freight</Label>
              <Select value={watch('freightLabel') ?? FREIGHT_OPTIONS[0].value} onValueChange={v => setValue('freightLabel', v)}>
                <SelectTrigger><SelectValue placeholder="Freight" /></SelectTrigger>
                <SelectContent>
                  {FREIGHT_OPTIONS.map(opt => <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            {billingBranches.length > 0 && (
            <div className="space-y-1">
              <Label htmlFor="billingBranchId">Billing Branch</Label>
              <Select value={watch('billingBranchId') ?? ''} onValueChange={v => setValue('billingBranchId', v)}>
                <SelectTrigger><SelectValue placeholder="Select Branch" /></SelectTrigger>
                <SelectContent>
                  {billingBranches.map(b => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            )}
            {termsTemplates.length > 0 && (
            <div className="space-y-1">
              <Label htmlFor="termsTemplateId">Terms Template</Label>
              <Select value={watch('termsTemplateId') ?? ''} onValueChange={v => setValue('termsTemplateId', v)}>
                <SelectTrigger><SelectValue placeholder="Select Template" /></SelectTrigger>
                <SelectContent>
                  {termsTemplates.map(t => <SelectItem key={t.id} value={t.id}>{t.name}{t.isDefault ? ' (Default)' : ''}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            )}
          </div>

          <Separator />

          {/* Items Table */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-lg">Quotation Items</CardTitle>
              <Button type="button" variant="outline" size="sm" onClick={addItem}>
                <Plus className="h-4 w-4 mr-1" /> Add Item
              </Button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[var(--color-border)] text-left">
                    <th className="pb-2 pr-4">Product</th>
                    <th className="pb-2 pr-4">HSN/SAC</th>
                    <th className="pb-2 pr-4 text-right">Qty</th>
                    <th className="pb-2 pr-4">UOM</th>
                    <th className="pb-2 pr-4 text-right">Rate</th>
                    <th className="pb-2 pr-4 text-right">GST%</th>
                    <th className="pb-2 pr-4 text-right">Amount</th>
                    <th className="pb-2 w-10"></th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item, index) => (
                    <tr key={index} className="border-b border-[var(--color-border)]/50">
                      <td className="py-2 pr-4">
                        <Select
                          value={item.productId === OTHER_PRODUCT_SENTINEL || (!item.productId && item.productName) ? '__legacy__' : (item.productId ?? '')}
                          onValueChange={(v) => {
                            if (v === '__legacy__') {
                              // Keep legacy product name, don't change
                              return
                            }
                            updateItem(index, 'productId', v)
                            const p = productOptions.find((p: any) => p.id === v)
                            if (p) {
                              updateItem(index, 'productName', p.name + (p.variant ? ` (${p.variant})` : ''))
                              updateItem(index, 'unit', p.unit ?? 'kg')
                              updateItem(index, 'unitPrice', p.defaultUnitPrice ?? 0)
                            }
                          }}
                        >
                          <SelectTrigger className="w-full"><SelectValue placeholder="Select product" /></SelectTrigger>
                          <SelectContent>
                            {productOptions.map((p: any) => (
                              <SelectItem key={p.id} value={p.id}>{p.name}{p.variant ? ` (${p.variant})` : ''}</SelectItem>
                            ))}
                            {(item.productName && (!item.productId || item.productId === OTHER_PRODUCT_SENTINEL)) && (
                              <SelectItem value="__legacy__">Legacy: {item.productName}</SelectItem>
                            )}
                          </SelectContent>
                        </Select>
                      </td>
                      <td className="py-2 pr-4">
                        <Input
                          value={item.hsnCode ?? ''}
                          onChange={e => updateItem(index, 'hsnCode', e.target.value)}
                          placeholder="HSN/SAC"
                          className="w-full"
                        />
                      </td>
                      <td className="py-2 pr-4 text-right">
                        <Input
                          type="number"
                          step="0.001"
                          min="0.001"
                          value={item.quantity}
                          onChange={e => updateItem(index, 'quantity', Number(e.target.value))}
                          className="w-20 text-right"
                        />
                      </td>
                      <td className="py-2 pr-4">
                        <Select value={item.unit} onValueChange={v => updateItem(index, 'unit', v)}>
                          <SelectTrigger className="w-24"><SelectValue placeholder="UOM" /></SelectTrigger>
                          <SelectContent>
                            {UOM_OPTIONS.map(uom => <SelectItem key={uom} value={uom}>{uom}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </td>
                      <td className="py-2 pr-4 text-right">
                        <Input
                          type="number"
                          step="0.01"
                          min="0"
                          value={item.unitPrice}
                          onChange={e => updateItem(index, 'unitPrice', e.target.value ? Number(e.target.value) : 0)}
                          placeholder="0.00"
                          className="w-24 text-right"
                        />
                      </td>
                      <td className="py-2 pr-4 text-right">
                        <Input
                          type="number"
                          step="0.01"
                          min="0"
                          max="28"
                          value={item.gstRate}
                          onChange={e => updateItem(index, 'gstRate', e.target.value ? Number(e.target.value) : 0)}
                          placeholder="0"
                          className="w-16 text-right"
                        />
                      </td>
                      <td className="py-2 pr-4 text-right font-mono text-[var(--color-text-muted)]">
                        {computeAmount(item)}
                      </td>
                      <td className="py-2">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => removeItem(index)}
                          className="text-[var(--color-danger)] hover:bg-[var(--color-danger)]/10"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                  {items.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-[var(--color-text-muted)]">
                        No items added yet. Click "Add Item" to start.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {errors.items && <p className="text-sm text-[var(--color-danger)]" role="alert">{errors.items.message}</p>}
          </div>

          {/* Live Totals */}
          {totals && (
            <Card className="bg-[var(--color-bg-hover)]">
              <CardContent className="pt-4">
                <div className="flex justify-end">
                  <TotalsDisplay totals={totals} />
                </div>
              </CardContent>
            </Card>
          )}

          {/* Terms & Conditions */}
          <div className="space-y-1">
            <Label htmlFor="termsSnapshot">Terms & Conditions</Label>
            <Textarea
              id="termsSnapshot"
              {...register('termsSnapshot')}
              placeholder="Terms and conditions..."
              rows={4}
            />
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-[var(--color-border)]">
            <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  {quotationId ? 'Updating...' : 'Creating...'}
                </>
              ) : (
                quotationId ? 'Update Quotation' : 'Create Quotation'
              )}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}