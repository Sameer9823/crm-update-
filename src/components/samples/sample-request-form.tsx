'use client'

import { useState } from 'react'
import { useForm, useFieldArray } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { X, Plus, Trash2, Loader2, AlertCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { AddressFields } from '@/components/crm/address-fields'
import { SearchableSelect } from '@/components/crm/searchable-select'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Label } from '@/components/ui/label'
import { format } from 'date-fns'
import { createSampleRequestAction, updateSampleRequestAction } from '@/app/samples/actions'
import { toast } from 'sonner'

const itemSchema = z.object({
    id: z.string().optional(),
    productId: z.string().optional(),
    productName: z.string().optional(),
    quantity: z.coerce.number().gt(0, 'Quantity must be greater than 0'),
    uom: z.string().min(1, 'UOM is required'),
    batchCount: z.coerce.number().int().min(1).default(1),
    price: z.coerce.number().min(0).optional(),
  }).refine((data) => data.productId || data.productName, {
    message: 'Either product ID or product name is required',
    path: ['productName'],
  })

const baseSchema = z.object({
  dealId: z.string().min(1, 'Deal is required'),
  companyId: z.string().optional(),
  contactId: z.string().optional(),
  customerName: z.string().min(1, 'Customer name is required'),
  customerLocation: z.string().optional(),
  contactName: z.string().optional(),
  salesPersonId: z.string().optional(),
  requestedDate: z.string().min(1, 'Requested date is required'),
  validityDate: z.string().min(1, 'Validity date is required'),
  expectedDeliveryDate: z.string().optional(),
  instructions: z.string().optional(),
  deliveryAddress: z.string().optional(),
  deliveryAddressType: z.string().default('COMPANY'),
  deliveryRecipientName: z.string().optional(),
  deliveryRecipientPhone: z.string().optional(),
  deliveryCountry: z.string().optional(),
  deliveryState: z.string().optional(),
  deliveryCity: z.string().optional(),
  deliveryPinCode: z.string().optional(),
  selfDelivery: z.boolean().default(false),
  projectQuantity: z.coerce.number().min(0).optional(),
  projectPrice: z.coerce.number().min(0).optional(),
  items: z.array(itemSchema).min(1, 'At least one item is required'),
})

const formSchema = baseSchema.refine(
  (data) => new Date(data.validityDate) >= new Date(data.requestedDate),
  { message: 'Validity date must not be before requested date', path: ['validityDate'] }
)

export type SampleRequestFormValues = z.infer<typeof formSchema>

export interface SampleRequestFormProps {
  mode: 'create' | 'edit'
  prefill: any
  request?: any
  onSuccess?: () => void
  onClose: () => void
  disabled?: boolean
}

const UOM_OPTIONS = ['kg', 'g', 'L', 'ml', 'pcs', 'm', 'm2', 'm3', 'ton', 'bag', 'drum', 'box']

function toDateInput(value?: string | Date | null): string {
  if (!value) return ''
  const d = new Date(value)
  return isNaN(d.getTime()) ? '' : d.toISOString().split('T')[0]
}

function defaultItems(prefill: any, request?: any): any[] {
  // Saved lines win: the deal's products are only a starting point for a new request.
  if (request?.items?.length) return request.items
  if (prefill?.items?.length) return prefill.items
  return [{ quantity: 1, uom: 'kg', batchCount: 1 }]
}

export function SampleRequestForm({ mode, prefill, request, onSuccess, onClose, disabled = false }: SampleRequestFormProps) {
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const {
    register,
    control,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm<SampleRequestFormValues>({
    resolver: zodResolver(formSchema) as any,
    defaultValues: {
      dealId: request?.dealId ?? prefill?.dealId ?? '',
      companyId: request?.companyId ?? prefill?.companyId ?? '',
      contactId: request?.contactId ?? prefill?.contactId ?? '',
      customerName: request?.customerName ?? prefill?.customerName ?? '',
      customerLocation: request?.customerLocation ?? prefill?.customerLocation ?? '',
      contactName: request?.contactName ?? prefill?.contactName ?? '',
      salesPersonId: request?.salesPersonId ?? prefill?.salesPersonId ?? '',
      requestedDate: toDateInput(request?.requestedDate ?? prefill?.requestedDate) || toDateInput(new Date()),
      validityDate: toDateInput(request?.validityDate ?? prefill?.validityDate) || toDateInput(new Date(Date.now() + 30 * 86400000)),
      expectedDeliveryDate: toDateInput(request?.expectedDeliveryDate ?? prefill?.expectedDeliveryDate),
      instructions: request?.instructions ?? prefill?.instructions ?? '',
      deliveryAddress: request?.deliveryAddress ?? prefill?.deliveryAddress ?? '',
      deliveryAddressType: request?.deliveryAddressType ?? prefill?.deliveryAddressType ?? 'COMPANY',
      deliveryRecipientName: request?.deliveryRecipientName ?? prefill?.deliveryRecipientName ?? '',
      deliveryRecipientPhone: request?.deliveryRecipientPhone ?? prefill?.deliveryRecipientPhone ?? '',
      deliveryCountry: request?.deliveryCountry ?? prefill?.deliveryCountry ?? '',
      deliveryState: request?.deliveryState ?? prefill?.deliveryState ?? '',
      deliveryCity: request?.deliveryCity ?? prefill?.deliveryCity ?? '',
      deliveryPinCode: request?.deliveryPinCode ?? prefill?.deliveryPinCode ?? '',
      selfDelivery: request?.selfDelivery ?? prefill?.selfDelivery ?? false,
      projectQuantity: request?.projectQuantity ?? prefill?.projectQuantity ?? undefined,
      projectPrice: request?.projectPrice ?? prefill?.projectPrice ?? undefined,
      items: defaultItems(prefill, request),
    },
  })

  const { fields, append, remove } = useFieldArray({ control, name: 'items' })
  const items = watch('items') ?? []

  const companies: any[] = prefill?.companies ?? []
  const contacts: any[] = prefill?.contacts ?? []
  const companyId = watch('companyId') || ''
  const contactId = watch('contactId') || ''
  const customerName = watch('customerName') || ''
  const contactName = watch('contactName') || ''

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

  const fillContact = (contact?: any) => {
    setValue('contactId', contact?.id ?? '')
    setValue('contactName', contact?.name ?? '')
  }

  const handleCompanyChange = (value: string) => {
    if (value && value === companyValue) return
    const company = companies.find((c) => c.id === value)
    if (company) {
      setValue('companyId', company.id)
      setValue('customerName', company.name, { shouldValidate: true })
      setValue('customerLocation', company.city ?? '')
      fillContact(contacts.find((c) => c.companyId === company.id && c.isPrimary))
      return
    }
    // A new name, or cleared. Details of a previously linked company must go.
    setValue('customerName', value, { shouldValidate: true })
    if (companyId) {
      setValue('companyId', '')
      setValue('customerLocation', '')
      fillContact()
    }
  }

  const handleContactChange = (value: string) => {
    const contact = contacts.find((c) => c.id === value)
    if (contact) fillContact(contact)
    else if (!value) setValue('contactId', '')
  }

  const computeAmount = (item: any) => {
    const qty = Number(item?.quantity ?? 0)
    const batches = item?.batchCount === '' || item?.batchCount == null ? 1 : Number(item.batchCount)
    const price = Number(item?.price ?? 0)
    return (qty * batches * price).toFixed(2)
  }

  const onSubmit = async (data: SampleRequestFormValues) => {
    setError(null)
    setSubmitting(true)

    // New lines (no existing id) must use a catalog product. Legacy lines keep
    // their id and may retain a free-text name from an older request.
    if (data.items.some((item) => !item.productId && (mode === 'create' || !item.id))) {
      setError('Select a catalog product for every line.')
      setSubmitting(false)
      return
    }

    try {
    const items = data.items.map((item) => ({
      id: item.id,
      productId: item.productId || undefined,
      productName: item.productName,
      quantity: Number(item.quantity),
        uom: item.uom,
        batchCount: Number(item.batchCount),
        price: item.price === undefined || item.price === null ? undefined : Number(item.price),
      }))

      const payload = {
        ...data,
        // An empty id means "not linked": null clears it on edit, omitted on create.
        companyId: data.companyId || (mode === 'edit' ? null : undefined),
        contactId: data.contactId || (mode === 'edit' ? null : undefined),
        items,
        selfDelivery: !!data.selfDelivery,
        projectQuantity: data.projectQuantity === undefined ? undefined : Number(data.projectQuantity),
        projectPrice: data.projectPrice === undefined ? undefined : Number(data.projectPrice),
        requestedDate: new Date(data.requestedDate),
        validityDate: new Date(data.validityDate),
        expectedDeliveryDate: data.expectedDeliveryDate ? new Date(data.expectedDeliveryDate) : undefined,
      }

      const result =
        mode === 'create'
          ? await createSampleRequestAction(payload as any)
          : await updateSampleRequestAction(request?.id, payload as any)

      if (!result.success) {
        setError(result.error ?? 'Failed to save sample request')
        toast.error(result.error ?? 'Failed to save sample request')
        return
      }
      toast.success(mode === 'create' ? 'Sample request created' : 'Sample request updated')
      onSuccess?.()
      onClose()
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save sample request'
      setError(msg)
      toast.error(msg)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col max-h-[90vh]">
      <div className="flex items-center justify-between p-6 pb-2">
        <h2 className="text-xl font-semibold">{mode === 'create' ? 'Create Sample Request' : 'Edit Sample Request'}</h2>
        <input type="hidden" {...register('dealId')} />
        <Button type="button" variant="ghost" size="icon" onClick={onClose} aria-label="Close">
          <X className="h-5 w-5" />
        </Button>
      </div>

      <div className="flex-1 overflow-y-auto px-6 pb-4 space-y-6">
        {error && (
          <div className="flex items-center gap-2 p-3 rounded-lg bg-red-50 text-red-700 border border-red-200">
            <AlertCircle className="h-4 w-4" />
            <span className="text-sm">{error}</span>
          </div>
        )}

        {prefill?.dealName && (
          <div className="text-sm text-muted-foreground">
            Project: <span className="font-medium">{prefill.dealName}</span>
            {prefill.dealStage ? ` — ${prefill.dealStage}` : ''}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-1">
            <Label>Customer name *</Label>
            <SearchableSelect
              options={companyOptions}
              value={companyValue}
              onChange={handleCompanyChange}
              placeholder="Select a company or type a new one"
              allowCustom
            />
            {errors.customerName && <p className="text-xs text-red-600">{errors.customerName.message}</p>}
          </div>
          <div>
            <Label>Customer location *</Label>
            <Input {...register('customerLocation')} placeholder="Location" className="mt-1" />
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
          <div>
            <Label htmlFor="contactName">Contact person *</Label>
            <Input id="contactName" {...register('contactName')} className="mt-1" />
          </div>
          <div>
            <Label>Sales person *</Label>
            {(prefill?.users ?? []).some((u: any) => u.id === watch('salesPersonId')) ? (
              <Select value={watch('salesPersonId') || ''} onValueChange={(v) => setValue('salesPersonId', v)}>
                <SelectTrigger className="mt-1"><SelectValue placeholder="Select sales person" /></SelectTrigger>
                <SelectContent>
                  {(prefill?.users ?? []).map((u: any) => <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>)}
                </SelectContent>
              </Select>
            ) : (
              <Input value={prefill?.salesPersonName ?? ''} readOnly className="mt-1" />
            )}
          </div>
          <div>
            <Label>Sample requested date *</Label>
            <Input type="date" {...register('requestedDate')} className="mt-1" />
            {errors.requestedDate && <p className="text-xs text-red-600">{errors.requestedDate.message}</p>}
          </div>
          <div>
            <Label>Validity till *</Label>
            <Input type="date" {...register('validityDate')} className="mt-1" />
            {errors.validityDate && <p className="text-xs text-red-600">{errors.validityDate.message}</p>}
          </div>
          <div>
            <Label>Expected delivery date</Label>
            <Input type="date" {...register('expectedDeliveryDate')} className="mt-1" />
          </div>
          <div>
            <Label>Project quantity</Label>
            <Input type="number" {...register('projectQuantity')} className="mt-1" />
          </div>
          <div>
            <Label>Project price</Label>
            <Input type="number" step="0.01" {...register('projectPrice')} className="mt-1" />
          </div>
        </div>

        <Label>Instructions</Label>
        <Textarea {...register('instructions')} rows={2} />

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <Label>Delivery address</Label>
            <div className="flex gap-2">
              <label className="flex items-center gap-1 text-sm cursor-pointer">
                <input type="radio" name="deliveryAddressType" value="COMPANY" checked={watch('deliveryAddressType') !== 'DIFFERENT'} onChange={(e) => {
                  setValue('deliveryAddressType', e.target.value)
                  if (e.target.value === 'COMPANY') {
                    setValue('deliveryAddress', '')
                    setValue('deliveryRecipientName', '')
                    setValue('deliveryRecipientPhone', '')
                    setValue('deliveryCountry', '')
                    setValue('deliveryState', '')
                    setValue('deliveryCity', '')
                    setValue('deliveryPinCode', '')
                  }
                }} />
                Company address
              </label>
              <label className="flex items-center gap-1 text-sm cursor-pointer">
                <input type="radio" name="deliveryAddressType" value="DIFFERENT" checked={watch('deliveryAddressType') === 'DIFFERENT'} onChange={(e) => setValue('deliveryAddressType', e.target.value)} />
                Different address
              </label>
            </div>
          </div>

          {watch('deliveryAddressType') === 'DIFFERENT' && (
            <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-card)] p-4">
              <AddressFields
                prefix="delivery"
                values={{
                  country: watch('deliveryCountry') ?? '',
                  address: watch('deliveryAddress') ?? '',
                  city: watch('deliveryCity') ?? '',
                  state: watch('deliveryState') ?? '',
                  pinCode: watch('deliveryPinCode') ?? '',
                }}
                onChange={(field, value) => {
                  const key = `delivery${field.charAt(0).toUpperCase()}${field.slice(1)}` as any
                  setValue(key, value)
                }}
                disabled={disabled}
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
                <div>
                  <Label>Recipient name</Label>
                  <Input {...register('deliveryRecipientName')} placeholder="Recipient name" className="mt-1" />
                </div>
                <div>
                  <Label>Recipient phone</Label>
                  <Input {...register('deliveryRecipientPhone')} placeholder="Phone" className="mt-1" />
                </div>
              </div>
            </div>
          )}
        </div>

        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" {...register('selfDelivery')} />
          Self delivery
        </label>

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-medium">Items</h3>
            <Button type="button" variant="outline" size="sm" onClick={() => append({ quantity: 1, uom: 'kg', batchCount: 1 })}>
              <Plus className="h-4 w-4 mr-1" /> Add item
            </Button>
          </div>
          {errors.items && <p className="text-xs text-red-600">{errors.items.message}</p>}
          <div className="overflow-x-auto border rounded-lg">
            <table className="w-full text-sm">
              <thead className="bg-muted">
                <tr>
                  <th className="p-2 text-left">SNo</th>
                  <th className="p-2 text-left">Product</th>
                  <th className="p-2 text-left">Qty</th>
                  <th className="p-2 text-left">UOM</th>
                  <th className="p-2 text-left">No. of batch</th>
                  <th className="p-2 text-left">Price</th>
                  <th className="p-2 text-left">Amount</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {fields.map((field, index) => (
                  <tr key={field.id} className="border-t">
                    <td className="p-2">{index + 1}</td>
                    <td className="p-2">
                      <Select
                        value={watch(`items.${index}.productId`) || ''}
                        onValueChange={(v) => {
                          setValue(`items.${index}.productId`, v)
                          const p = (prefill?.products ?? []).find((x: any) => x.id === v)
                          if (p) {
                            setValue(`items.${index}.productName`, p.name + (p.variant ? ` (${p.variant})` : ''))
                            setValue(`items.${index}.uom`, p.unit ?? 'kg')
                            setValue(`items.${index}.price`, p.defaultUnitPrice != null ? Number(p.defaultUnitPrice) : undefined)
                          }
                        }}
                      >
                        <SelectTrigger className="w-40"><SelectValue placeholder="Product" /></SelectTrigger>
                        <SelectContent>
                          {(prefill?.products ?? []).map((p: any) => (
                            <SelectItem key={p.id} value={p.id}>{p.name}{p.variant ? ` (${p.variant})` : ''}</SelectItem>
                          ))}
                          {(!watch(`items.${index}.productId`) && watch(`items.${index}.productName`)) && (
                            <SelectItem value="__legacy__">Legacy: {watch(`items.${index}.productName`)}</SelectItem>
                          )}
                        </SelectContent>
                      </Select>
                    </td>
                    <td className="p-2"><Input type="number" {...register(`items.${index}.quantity`)} className="w-20" /></td>
                    <td className="p-2">
                      <Select value={watch(`items.${index}.uom`) as string} onValueChange={(v) => setValue(`items.${index}.uom`, v)}>
                        <SelectTrigger className="w-20"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {[...new Set([...UOM_OPTIONS, prefill?.projectUom].filter(Boolean))].map((u) => <SelectItem key={u} value={u}>{u}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </td>
                    <td className="p-2"><Input type="number" {...register(`items.${index}.batchCount`)} className="w-20" /></td>
                    <td className="p-2"><Input type="number" step="0.01" {...register(`items.${index}.price`)} className="w-24" /></td>
                    <td className="p-2">{computeAmount(watch(`items.${index}`))}</td>
                    <td className="p-2"><Button type="button" variant="ghost" size="icon" onClick={() => remove(index)} aria-label="Remove item"><Trash2 className="h-4 w-4" /></Button></td>
                  </tr>
                ))}
                </tbody>
                </table>
          </div>
          <p className="text-xs text-muted-foreground">Amount = Qty × No. of batch × Price</p>
        </div>
      </div>

      <div className="flex justify-end gap-2 p-6 pt-3 border-t">
        <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>Cancel</Button>
        <Button type="submit" disabled={submitting}>
          {submitting ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Saving...</> : mode === 'create' ? 'Save' : 'Update'}
        </Button>
      </div>
    </form>
  )
}