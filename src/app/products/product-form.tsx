'use client'

import { useEffect, useRef, useTransition, useActionState } from 'react'
import { X, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { toast } from 'sonner'
import { createProductAction, updateProductAction } from './actions'

interface ProductFormProps {
  initialData?: { id: string; name: string; genericName: string } | null
  onSuccess: () => void
  onClose: () => void
}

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
      <div className="bg-[var(--color-bg-card)] text-[var(--color-text-main)] rounded-xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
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
              <Label htmlFor="genericName">Generic Name</Label>
              <Input
                id="genericName"
                name="genericName"
                placeholder="Alpha Lipoic Acid"
                defaultValue={initialData?.genericName ?? ''}
                disabled={pending}
              />
              {state.fieldErrors?.genericName && <p className="text-xs text-red-500">{state.fieldErrors.genericName}</p>}
            </div>
          </div>

          {state.error && (
            <div className="rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-2 text-sm text-red-400">
              {state.error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-4 border-t border-[var(--color-border)]">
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
