'use client'

import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Plus, Edit, Trash2, Loader2, X, Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'

const gstinRegex = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/
const ifscRegex = /^[A-Z]{4}0[A-Z0-9]{6}$/

const billingBranchSchema = z.object({
  name: z.string().min(1, 'Name is required'),
  address: z.string().optional(),
  state: z.string().optional(),
  gstin: z.string().optional().refine((val) => !val || gstinRegex.test(val), {
    message: 'Invalid GSTIN format',
  }),
  bankAccountName: z.string().optional(),
  bankName: z.string().optional(),
  bankBranch: z.string().optional(),
  bankAccountNo: z.string().optional().refine((val) => !val || /^\d+$/.test(val), {
    message: 'Account number must be digits only',
  }),
  bankIfsc: z.string().optional().refine((val) => !val || ifscRegex.test(val), {
    message: 'Invalid IFSC format',
  }),
  isActive: z.boolean().default(true),
})

type FormData = z.infer<typeof billingBranchSchema>

interface Branch {
  id: string
  name: string
  address?: string | null
  state?: string | null
  gstin?: string | null
  bankAccountName?: string | null
  bankName?: string | null
  bankBranch?: string | null
  bankAccountNo?: string | null
  bankIfsc?: string | null
  isActive: boolean
}

interface BillingBranchesClientProps {
  branches: Branch[]
  canManage: boolean
}

export function BillingBranchesClient({ branches, canManage }: BillingBranchesClientProps) {
  return (
    <>
      {canManage && (
        <BillingBranchDialog onSuccess={() => window.location.reload()} />
      )}
      <Card>
        <CardHeader>
          <CardTitle>Billing Branches ({branches.length})</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="border-b border-[var(--color-border)]">
                  <TableHead>Name</TableHead>
                  <TableHead>Address</TableHead>
                  <TableHead>State</TableHead>
                  <TableHead>GSTIN</TableHead>
                  <TableHead>Bank Details</TableHead>
                  <TableHead className="w-24">Status</TableHead>
                  <TableHead className="w-40">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {branches.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="px-4 py-10 text-center">
                      No billing branches yet. Create one to get started.
                    </TableCell>
                  </TableRow>
                ) : (
                  branches.map((branch) => (
                    <TableRow key={branch.id} className="hover:bg-[var(--color-bg-hover)]">
                      <TableCell className="font-medium">{branch.name}</TableCell>
                      <TableCell>{branch.address ?? '—'}</TableCell>
                      <TableCell>{branch.state ?? '—'}</TableCell>
                      <TableCell className="font-mono text-sm">{branch.gstin ?? '—'}</TableCell>
                      <TableCell className="text-sm">
                        {branch.bankName && <div>{branch.bankName}</div>}
                        {branch.bankBranch && <div className="text-[var(--color-text-muted)]">{branch.bankBranch}</div>}
                        {branch.bankAccountNo && <div className="text-[var(--color-text-muted)] font-mono">{branch.bankAccountNo}</div>}
                        {branch.bankIfsc && <div className="text-[var(--color-text-muted)] font-mono">{branch.bankIfsc}</div>}
                        {!branch.bankName && <span className="text-[var(--color-text-muted)]">—</span>}
                      </TableCell>
                      <TableCell>
                        <Badge variant={branch.isActive ? 'success' : 'neutral'}>
                          {branch.isActive ? 'Active' : 'Inactive'}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {canManage && (
                          <div className="flex items-center gap-2">
                            <BillingBranchEditDialog branch={branch} onSuccess={() => window.location.reload()} />
                            <BillingBranchDeleteButton branch={branch} onSuccess={() => window.location.reload()} />
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </>
  )
}

function BillingBranchDialog({ onSuccess }: { onSuccess: () => void }) {
  return (
    <BillingBranchFormDialog
      title="Create Billing Branch"
      onSuccess={onSuccess}
    />
  )
}

function BillingBranchEditDialog({ branch, onSuccess }: { branch: Branch; onSuccess: () => void }) {
  return (
    <BillingBranchFormDialog
      title="Edit Billing Branch"
      initialData={branch}
      onSuccess={onSuccess}
    />
  )
}

function BillingBranchFormDialog({
  title,
  initialData,
  onSuccess,
}: {
  title: string
  initialData?: Branch
  onSuccess: () => void
}) {
  const [isOpen, setIsOpen] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<FormData>({
    resolver: zodResolver(billingBranchSchema),
    defaultValues: {
      name: '',
      address: '',
      state: '',
      gstin: '',
      bankAccountName: '',
      bankName: '',
      bankBranch: '',
      bankAccountNo: '',
      bankIfsc: '',
      isActive: true,
    },
  })

  const isEditing = !!initialData

  if (!isOpen) return null

  const onSubmit = async (data: FormData) => {
    setError(null)
    setIsSubmitting(true)

    try {
      const url = isEditing
        ? `/api/admin/billing-branches/${initialData!.id}`
        : '/api/admin/billing-branches'
      const method = isEditing ? 'PATCH' : 'POST'

      const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      })

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.error ?? 'Failed to save billing branch')
      }

      onSuccess()
      setIsOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save billing branch')
    } finally {
      setIsSubmitting(false)
    }
  }

  if (isEditing && initialData) {
    setValue('name', initialData.name)
    setValue('address', initialData.address ?? '')
    setValue('state', initialData.state ?? '')
    setValue('gstin', initialData.gstin ?? '')
    setValue('bankAccountName', initialData.bankAccountName ?? '')
    setValue('bankName', initialData.bankName ?? '')
    setValue('bankBranch', initialData.bankBranch ?? '')
    setValue('bankAccountNo', initialData.bankAccountNo ?? '')
    setValue('bankIfsc', initialData.bankIfsc ?? '')
    setValue('isActive', initialData.isActive)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-[var(--color-bg-card)] rounded-xl border border-[var(--color-border)] shadow-xl">
        <form onSubmit={handleSubmit(onSubmit)} className="p-6 space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-semibold">{title}</h2>
            <button type="button" className="p-1 hover:bg-[var(--color-bg-hover)] rounded-lg" onClick={() => setIsOpen(false)}>
              <X className="h-5 w-5" />
            </button>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-[var(--color-danger)]/10 border border-[var(--color-danger)]/30 text-[var(--color-danger)] text-sm">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1 md:col-span-2">
              <Label htmlFor="name">Name *</Label>
              <input
                id="name"
                {...register('name')}
                placeholder="Branch name"
                className="w-full h-10 px-3 rounded-md border border-[var(--color-border)] bg-[var(--color-bg-input)] text-sm text-[var(--color-text-main)] placeholder:text-[var(--color-text-muted)]"
                aria-invalid={errors.name ? 'true' : 'false'}
              />
              {errors.name && <p className="text-sm text-[var(--color-danger)]" role="alert">{errors.name.message}</p>}
            </div>

            <div className="space-y-1 md:col-span-2">
              <Label htmlFor="address">Address</Label>
              <input
                id="address"
                {...register('address')}
                placeholder="Full address"
                className="w-full h-10 px-3 rounded-md border border-[var(--color-border)] bg-[var(--color-bg-input)] text-sm text-[var(--color-text-main)] placeholder:text-[var(--color-text-muted)]"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="state">State</Label>
              <input
                id="state"
                {...register('state')}
                placeholder="State (e.g., Maharashtra)"
                className="w-full h-10 px-3 rounded-md border border-[var(--color-border)] bg-[var(--color-bg-input)] text-sm text-[var(--color-text-main)] placeholder:text-[var(--color-text-muted)]"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="gstin">GSTIN</Label>
              <input
                id="gstin"
                {...register('gstin')}
                placeholder="27AAACA1234A1Z5"
                className="w-full h-10 px-3 rounded-md border border-[var(--color-border)] bg-[var(--color-bg-input)] text-sm text-[var(--color-text-main)] placeholder:text-[var(--color-text-muted)]"
                aria-invalid={errors.gstin ? 'true' : 'false'}
              />
              {errors.gstin && <p className="text-sm text-[var(--color-danger)]" role="alert">{errors.gstin.message}</p>}
            </div>
          </div>

          <hr className="border-[var(--color-border)] my-4" />

          <h3 className="text-lg font-semibold">Bank Details</h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1 md:col-span-2">
              <label htmlFor="bankAccountName" className="block text-sm font-medium text-[var(--color-text-main)]">Account Name</label>
              <input
                id="bankAccountName"
                {...register('bankAccountName')}
                placeholder="Account holder name"
                className="w-full h-10 px-3 rounded-md border border-[var(--color-border)] bg-[var(--color-bg-input)] text-sm text-[var(--color-text-main)] placeholder:text-[var(--color-text-muted)]"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="bankName" className="block text-sm font-medium text-[var(--color-text-main)]">Bank Name</label>
              <input
                id="bankName"
                {...register('bankName')}
                placeholder="Bank name"
                className="w-full h-10 px-3 rounded-md border border-[var(--color-border)] bg-[var(--color-bg-input)] text-sm text-[var(--color-text-main)] placeholder:text-[var(--color-text-muted)]"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="bankBranch" className="block text-sm font-medium text-[var(--color-text-main)]">Branch</label>
              <input
                id="bankBranch"
                {...register('bankBranch')}
                placeholder="Branch name"
                className="w-full h-10 px-3 rounded-md border border-[var(--color-border)] bg-[var(--color-bg-input)] text-sm text-[var(--color-text-main)] placeholder:text-[var(--color-text-muted)]"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="bankAccountNo" className="block text-sm font-medium text-[var(--color-text-main)]">Account Number</label>
              <input
                id="bankAccountNo"
                {...register('bankAccountNo')}
                placeholder="Account number (digits only)"
                className="w-full h-10 px-3 rounded-md border border-[var(--color-border)] bg-[var(--color-bg-input)] text-sm text-[var(--color-text-main)] placeholder:text-[var(--color-text-muted)]"
                aria-invalid={errors.bankAccountNo ? 'true' : 'false'}
              />
              {errors.bankAccountNo && <p className="text-sm text-[var(--color-danger)]" role="alert">{errors.bankAccountNo.message}</p>}
            </div>

            <div className="space-y-1">
              <label htmlFor="bankIfsc" className="block text-sm font-medium text-[var(--color-text-main)]">IFSC Code</label>
              <input
                id="bankIfsc"
                {...register('bankIfsc')}
                placeholder="HDFC0001234"
                className="w-full h-10 px-3 rounded-md border border-[var(--color-border)] bg-[var(--color-bg-input)] text-sm text-[var(--color-text-main)] placeholder:text-[var(--color-text-muted)]"
                aria-invalid={errors.bankIfsc ? 'true' : 'false'}
              />
              {errors.bankIfsc && <p className="text-sm text-[var(--color-danger)]" role="alert">{errors.bankIfsc.message}</p>}
            </div>
          </div>

          <div className="space-y-1">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                {...register('isActive')}
                className="h-4 w-4 rounded border-[var(--color-border)] bg-[var(--color-bg-input)] text-[var(--color-primary)] focus:ring-[var(--color-primary)]"
              />
              <span>Active</span>
            </label>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-[var(--color-border)]">
            <button type="button" className="px-4 py-2 rounded-md border border-[var(--color-border)] hover:bg-[var(--color-bg-hover)]" onClick={() => setIsOpen(false)} disabled={isSubmitting}>
              Cancel
            </button>
            <button type="submit" disabled={isSubmitting} className="px-4 py-2 rounded-md bg-[var(--color-primary)] text-[var(--color-text-on-primary)] hover:bg-[var(--color-primary)]/90 disabled:opacity-50 flex items-center gap-2">
              {isSubmitting ? (
                <>
                  <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"/></svg>
                  Saving...
                </>
              ) : (
                isEditing ? 'Update' : 'Create'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

function BillingBranchDeleteButton({ branch, onSuccess }: { branch: { id: string; name: string }; onSuccess: () => void }) {
  const [isOpen, setIsOpen] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)

  const handleDelete = async () => {
    setIsDeleting(true)
    try {
      const response = await fetch(`/api/admin/billing-branches/${branch.id}`, {
        method: 'DELETE',
      })
      const result = await response.json()
      if (!response.ok || !result.success) {
        throw new Error(result.error ?? 'Failed to delete')
      }
      onSuccess()
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to delete')
    } finally {
      setIsDeleting(false)
      setIsOpen(false)
    }
  }

  return (
    <>
      <button
        className="p-1 text-[var(--color-danger)] hover:bg-[var(--color-danger)]/10 rounded-lg"
        onClick={() => setIsOpen(true)}
      >
        <Trash2 className="h-4 w-4" />
      </button>
      <ConfirmDialog
        open={isOpen}
        onOpenChange={setIsOpen}
        title={`Delete "${branch.name}"?`}
        description="This action cannot be undone."
        confirmLabel="Delete"
        onConfirm={handleDelete}
        isLoading={isDeleting}
      />
    </>
  )
}