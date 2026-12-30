'use client'

import { useEffect, useRef, useTransition, useActionState } from 'react'
import { X, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Label } from '@/components/ui/label'
import { toast } from 'sonner'
import { createProductAction, updateProductAction } from './actions'

interface ProductFormProps {
  initialData?: {
    id: string
    name: string
    sku: string | null
    category: string | null
    grade: string | null
    variant: string | null
    unit: string
    defaultUnitPrice: number | null
    unitCost: number | null
    unitPrice: number | null
    description: string | null
    isActive: boolean
  } | null
  onSuccess: () => void
  onClose: () => void
}

const UNITS = ['kg', 'g', 'L', 'ml', 'pcs', 'm', 'm2', 'm3', 'ton', 'bag', 'drum', 'box']
const CATEGORIES = ['Nutraceutical', 'Food & Beverage', 'Cosmetic', 'Pharmaceutical', 'Industrial', 'Other']

export function ProductForm({ initialData, onSuccess, onClose }: ProductFormProps) {
  const formRef = useRef<HTMLFormElement>(null)
  const [, startTransition] = useTransition()
  const isEdit = !!initialData

  const [state, formAction, pending] = useActionState(
    isEdit ? updateProductAction : createProductAction,
    { fieldErrors: {} }
  )

  useEffect(() => {
    if (state.success) {
      toast.success(initialData ? 'Product updated' : 'Product created')
      onSuccess()
    }
    if (state.error) toast.error(state.error)
  }, [state.success, state.error])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="bg-white dark:bg-gray-900 rounded-xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <form ref={formRef} action={formAction} className="p-6 space-y-4">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-semibold">{initialData ? 'Edit Product' : 'Add Product'}</h2>
            <Button type="button" variant="ghost" size="icon" onClick={onClose}>
              <X className="h-5 w-5" />
            </Button>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="name">Product Name *</Label>
              <Input
                id="name"
                name="name"
                placeholder="AlphaExAct™ 75%"
                required
                defaultValue={initialData?.name ?? ''}
                disabled={pending}
              />
              {state.fieldErrors?.name && <p className="text-xs text-red-500">{state.fieldErrors.name}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="sku">SKU</Label>
              <Input
                id="sku"
                name="sku"
                placeholder="SKU001"
                defaultValue={initialData?.sku ?? ''}
                disabled={pending}
              />
              {state.fieldErrors?.sku && <p className="text-xs text-red-500">{state.fieldErrors.sku}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="category">Category</Label>
              <Select defaultValue={initialData?.category ?? ''} disabled={pending}>
                <SelectTrigger className="w-full" disabled={pending}><SelectValue placeholder="Select category" /></SelectTrigger>
                <SelectContent>
                  {['Nutraceutical', 'Food & Beverage', 'Cosmetic', 'Pharmaceutical', 'Industrial', 'Other'].map(c => (
                    <SelectItem key={c} value={c}>{c}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <input type="hidden" name="category" value={''} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="grade">Grade</Label>
              <Select defaultValue={initialData?.grade ?? ''} disabled={pending}>
                <SelectTrigger className="w-full" disabled={pending}><SelectValue placeholder="Select grade" /></SelectTrigger>
                <SelectContent>
                  {['Food Grade', 'Pharma Grade', 'Cosmetic Grade', 'Industrial Grade', 'Technical Grade', ''].map(g => (
                    <SelectItem key={g} value={g}>{g || '—'}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <input type="hidden" name="grade" value={''} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="variant">Variant</Label>
              <Input
                id="variant"
                name="variant"
                placeholder="75%, 1%, RD, WD, WS..."
                defaultValue={initialData?.variant ?? ''}
                disabled={pending}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="unit">Unit *</Label>
              <Select defaultValue={initialData?.unit ?? 'kg'} disabled={pending}>
                <SelectTrigger className="w-full" disabled={pending}><SelectValue placeholder="Select unit" /></SelectTrigger>
                <SelectContent>
                  {['kg', 'g', 'L', 'ml', 'pcs', 'm', 'm2', 'm3', 'ton', 'bag', 'drum', 'box'].map(u => (
                    <SelectItem key={u} value={u}>{u}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <input type="hidden" name="unit" value="kg" />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="defaultUnitPrice">Default Unit Price</Label>
              <Input
                id="defaultUnitPrice"
                name="defaultUnitPrice"
                type="number"
                step="0.01"
                min="0"
                placeholder="150.00"
                defaultValue={initialData?.defaultUnitPrice ?? ''}
                disabled={pending}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="unitCost">Unit Cost</Label>
              <Input
                id="unitCost"
                name="unitCost"
                type="number"
                step="0.01"
                min="0"
                placeholder="100.00"
                defaultValue={initialData?.unitCost ?? ''}
                disabled={pending}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="unitPrice">Unit Price</Label>
              <Input
                id="unitPrice"
                name="unitPrice"
                type="number"
                step="0.01"
                min="0"
                placeholder="180.00"
                defaultValue={initialData?.unitPrice ?? ''}
                disabled={pending}
              />
            </div>

            <div className="md:col-span-2 space-y-1.5">
              <Label htmlFor="description">Description</Label>
              <textarea
                id="description"
                name="description"
                rows={3}
                className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-white placeholder:text-white/30 focus:outline-none focus:ring-2 focus:ring-purple-500/50"
                defaultValue={initialData?.description ?? ''}
                disabled={pending}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="isActive">Active</Label>
              <select
                id="isActive"
                name="isActive"
                defaultValue={initialData?.isActive ?? true ? 'true' : 'false'}
                disabled={pending}
                className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-white focus:outline-none focus:ring-2 focus:ring-purple-500/50"
              >
                <option value="true">Active</option>
                <option value="false">Inactive</option>
              </select>
            </div>
          </div>

          {state.error && (
            <div className="rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-2 text-sm text-red-400">
              {state.error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-4 border-t border-white/10">
            <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" loading={pending} disabled={pending}>
              {pending ? (
                <span className="flex items-center gap-1.5">
                  <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" /></svg>
                  Saving…
                </span>
              ) : (
                initialData ? 'Save Changes' : 'Create Product'
              )}
            </Button>
          </div>

          <input type="hidden" name="id" value={initialData?.id ?? ''} />
        </form>
      </div>
    </div>
  )
}