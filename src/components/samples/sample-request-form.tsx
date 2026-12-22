'use client'

import { useState, useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { X, Plus, Trash2, Loader2, AlertCircle, CheckCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { format } from 'date-fns'
import { getSampleRequestDisplayId } from '@/lib/sample-request'
import type { Deal } from '@/types/crm'

const itemSchema = z.object({
  productId: z.string().optional(),
  productName: z.string().min(1, 'Product name is required'),
  supplierGroup: z.string().optional(),
  quantity: z.coerce.number().gt(0, 'Quantity must be greater than 0'),
  uom: z.string().min(1, 'UOM is required'),
  batchCount: z.coerce.number().int().min(1).default(1),
  price: z.coerce.number().min(0).optional(),
})

const createSampleRequestSchema = z.object({
  dealId: z.string().min(1),
  companyId: z.string().optional(),
  contactId: z.string().optional(),
  customerName: z.string().min(1, 'Customer name is required'),
  customerLocation: z.string().optional(),
  contactName: z.string().optional(),
  requestedDate: z.string().min(1, 'Requested date is required'),
  validityDate: z.string().min(1, 'Validity date is required'),
  expectedDeliveryDate: z.string().optional(),
  instructions: z.string().optional(),
  deliveryAddress: z.string().optional(),
  selfDelivery: z.boolean().default(false),
  projectQuantity: z.coerce.number().min(0).optional(),
  projectPrice: z.coerce.number().min(0).optional(),
  items: z.array(itemSchema).min(1, 'At least one item is required'),
}).refine(
  (data) => new Date(data.validityDate) >= new Date(data.requestedDate),
  { message: 'Validity date must not be before requested date', path: ['validityDate'] }
)

type FormData = z.infer<typeof createSampleRequestSchema>

interface ItemFormData {
  id?: string
  productId?: string
  productName: string
  supplierGroup?: string
  quantity: number
  uom: string
  batchCount: number
  price?: number
}

interface SampleRequestFormProps {
  deal: Deal
  onSuccess?: () => void
  onClose: () => void
}

const UOM_OPTIONS = ['kg', 'g', 'L', 'ml', 'pcs', 'm', 'm2', 'm3', 'ton', 'bag', 'drum', 'box']

function formatDateForInput(date: Date): string {
  return date.toISOString().split('T')[0]
}

export function SampleRequestForm({ deal, onSuccess, onClose }: SampleRequestFormProps) {
  const [items, setItems] = useState<ItemFormData[]>([])
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    control,
    formState: { errors },
  } = useForm<FormData>({
    resolver: zodResolver(createSampleRequestSchema) as any,
    defaultValues: {
      dealId: deal.id,
      companyId: undefined,
      contactId: undefined,
      customerName: deal.company,
      customerLocation: deal.city ?? undefined,
      contactName: deal.contactPerson ?? undefined,
      requestedDate: formatDateForInput(new Date()),
      validityDate: formatDateForInput(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)),
      selfDelivery: false,
      items: [],
    },
  })

  // Note: Deal type doesn't include items directly, so we don't prefill from deal items
  // Items would need to be fetched separately if needed

  const addItem = () => {
    setItems((prev) => [...prev, { productName: '', quantity: 1, uom: 'kg', batchCount: 1 }])
  }

  const removeItem = (index: number) => {
    setItems((prev) => prev.filter((_, i) => i !== index))
  }

  const updateItem = (index: number, field: keyof ItemFormData, value: any) => {
    setItems((prev) => {
      const next = [...prev]
      next[index] = { ...next[index], [field]: value }
      return next
    })
  }

  const computeAmount = (item: ItemFormData): string => {
    if (item.price === undefined || item.price === null) return '—'
    return (item.quantity * item.price).toFixed(2)
  }

  const onSubmit = async (data: FormData): Promise<void> => {
    setError(null)
    setSuccess(null)
    setIsSubmitting(true)

    try {
      const response = await fetch('/api/samples', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...data,
          items: items.map((item) => ({
            productId: item.productId,
            productName: item.productName,
            supplierGroup: item.supplierGroup,
            quantity: item.quantity,
            uom: item.uom,
            batchCount: item.batchCount,
            price: item.price,
          })),
        }),
      })

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.error ?? 'Failed to create sample request')
      }

      setSuccess('Sample request created successfully!')
      setItems([])
      onSuccess?.()

      setTimeout(() => {
        onClose()
      }, 1500)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create sample request')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="w-full max-w-4xl max-h-[90vh] overflow-y-auto bg-[var(--color-bg-card)] rounded-xl border border-[var(--color-border)] shadow-xl">
        <form onSubmit={handleSubmit(onSubmit)} className="p-6 space-y-6">
          <div className="flex items-center justify-between">
            <CardTitle className="text-xl">Create Sample Request</CardTitle>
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
              <div className="grid grid-cols-2 gap-4 text-sm">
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

          <hr className="border-[var(--color-border)]" />

          {/* Customer & Contact Info */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1">
              <Label htmlFor="customerName">Customer Name *</Label>
              <Input
                id="customerName"
                {...register('customerName')}
                placeholder="Customer company name"
                aria-invalid={errors.customerName ? 'true' : 'false'}
                aria-describedby={errors.customerName ? 'customerName-error' : undefined}
              />
              {errors.customerName && (
                <p id="customerName-error" className="text-sm text-[var(--color-danger)]" role="alert">
                  {errors.customerName.message}
                </p>
              )}
            </div>
            <div className="space-y-1">
              <Label htmlFor="customerLocation">Customer Location</Label>
              <Input
                id="customerLocation"
                {...register('customerLocation')}
                placeholder="City, State"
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
              <Label htmlFor="deliveryAddress">Delivery Address</Label>
              <Input
                id="deliveryAddress"
                {...register('deliveryAddress')}
                placeholder="Full delivery address"
              />
            </div>
          </div>

          {/* Dates */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1">
              <Label htmlFor="requestedDate">Requested Date *</Label>
              <Input
                id="requestedDate"
                type="date"
                {...register('requestedDate')}
                aria-invalid={errors.requestedDate ? 'true' : 'false'}
                aria-describedby={errors.requestedDate ? 'requestedDate-error' : undefined}
              />
              {errors.requestedDate && (
                <p id="requestedDate-error" className="text-sm text-[var(--color-danger)]" role="alert">
                  {errors.requestedDate.message}
                </p>
              )}
            </div>
            <div className="space-y-1">
              <Label htmlFor="validityDate">Validity Till *</Label>
              <Input
                id="validityDate"
                type="date"
                {...register('validityDate')}
                aria-invalid={errors.validityDate ? 'true' : 'false'}
                aria-describedby={errors.validityDate ? 'validityDate-error' : undefined}
              />
              {errors.validityDate && (
                <p id="validityDate-error" className="text-sm text-[var(--color-danger)]" role="alert">
                  {errors.validityDate.message}
                </p>
              )}
            </div>
            <div className="space-y-1">
              <Label htmlFor="expectedDeliveryDate">Expected Delivery Date</Label>
              <Input
                id="expectedDeliveryDate"
                type="date"
                {...register('expectedDeliveryDate')}
              />
            </div>
          </div>

          {/* Self Delivery & Instructions */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1">
              <Label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  {...register('selfDelivery')}
                  className="h-4 w-4 rounded border-[var(--color-border)] bg-[var(--color-bg-input)] text-[var(--color-primary)] focus:ring-[var(--color-primary)]"
                />
                <span>Self Delivery</span>
              </Label>
              <p className="text-xs text-[var(--color-text-muted)]">Skip docket number and courier name</p>
            </div>
            <div className="space-y-1">
              <Label htmlFor="instructions">Instructions</Label>
              <Textarea
                id="instructions"
                {...register('instructions')}
                placeholder="Special instructions for sample team"
                rows={2}
              />
            </div>
          </div>

          {/* Project Qty & Price */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1">
              <Label htmlFor="projectQuantity">Project Quantity</Label>
              <Input
                id="projectQuantity"
                type="number"
                step="0.001"
                {...register('projectQuantity', { valueAsNumber: true })}
                placeholder="0.000"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="projectPrice">Project Price</Label>
              <Input
                id="projectPrice"
                type="number"
                step="0.01"
                {...register('projectPrice', { valueAsNumber: true })}
                placeholder="0.00"
              />
            </div>
          </div>

          <hr className="border-[var(--color-border)]" />

          {/* Items Table */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-lg">Sample Items</CardTitle>
              <Button type="button" variant="outline" size="sm" onClick={addItem}>
                <Plus className="h-4 w-4 mr-1" /> Add Item
              </Button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[var(--color-border)] text-left">
                    <th className="pb-2 pr-4">Product</th>
                    <th className="pb-2 pr-4">Supplier Group</th>
                    <th className="pb-2 pr-4 text-right">Qty</th>
                    <th className="pb-2 pr-4">UOM</th>
                    <th className="pb-2 pr-4 text-right">Batches</th>
                    <th className="pb-2 pr-4 text-right">Price</th>
                    <th className="pb-2 pr-4 text-right">Amount</th>
                    <th className="pb-2 w-10"></th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item, index) => (
                    <tr key={index} className="border-b border-[var(--color-border)]/50">
                      <td className="py-2 pr-4">
                        <Input
                          value={item.productName}
                          onChange={(e) => updateItem(index, 'productName', e.target.value)}
                          placeholder="Product name"
                          className="w-full"
                        />
                      </td>
                      <td className="py-2 pr-4">
                        <Input
                          value={item.supplierGroup ?? ''}
                          onChange={(e) => updateItem(index, 'supplierGroup', e.target.value)}
                          placeholder="Supplier group"
                          className="w-full"
                        />
                      </td>
                      <td className="py-2 pr-4 text-right">
                        <Input
                          type="number"
                          step="0.001"
                          min="0.001"
                          value={item.quantity}
                          onChange={(e) => updateItem(index, 'quantity', Number(e.target.value))}
                          className="w-20 text-right"
                        />
                      </td>
                      <td className="py-2 pr-4">
                        <Select value={item.uom} onValueChange={(v) => updateItem(index, 'uom', v)}>
                          <SelectTrigger className="w-24">
                            <SelectValue placeholder="UOM" />
                          </SelectTrigger>
                          <SelectContent>
                            {UOM_OPTIONS.map((uom) => (
                              <SelectItem key={uom} value={uom}>{uom}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </td>
                      <td className="py-2 pr-4 text-right">
                        <Input
                          type="number"
                          min="1"
                          value={item.batchCount}
                          onChange={(e) => updateItem(index, 'batchCount', Number(e.target.value))}
                          className="w-20 text-right"
                        />
                      </td>
                      <td className="py-2 pr-4 text-right">
                        <Input
                          type="number"
                          step="0.01"
                          min="0"
                          value={item.price ?? ''}
                          onChange={(e) => updateItem(index, 'price', e.target.value ? Number(e.target.value) : undefined)}
                          placeholder="0.00"
                          className="w-24 text-right"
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

            {errors.items && (
              <p className="text-sm text-[var(--color-danger)]" role="alert">{errors.items.message}</p>
            )}
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-[var(--color-border)]">
            <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Creating...
                </>
              ) : (
                'Create Sample Request'
              )}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}