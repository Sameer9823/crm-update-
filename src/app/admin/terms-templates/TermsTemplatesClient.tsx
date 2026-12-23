'use client'

import { useState } from 'react'
import { useForm, useFieldArray } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Plus, Edit, Trash2, Loader2, X, Star, GripVertical } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Separator } from '@/components/ui/separator'

const termsTemplateSchema = z.object({
  name: z.string().min(1, 'Name is required'),
  lines: z.array(z.string()).min(1, 'At least one line is required'),
  isActive: z.boolean().default(true),
  isDefault: z.boolean().default(false),
})

type FormData = z.infer<typeof termsTemplateSchema>

interface Template {
  id: string
  name: string
  lines: string[]
  isActive: boolean
  isDefault: boolean
}

interface TermsTemplatesClientProps {
  templates: Template[]
  canManage: boolean
}

export function TermsTemplatesClient({ templates, canManage }: TermsTemplatesClientProps) {
  return (
    <>
      {canManage && (
        <TermsTemplateDialog onSuccess={() => window.location.reload()} />
      )}
      <Card>
        <CardHeader>
          <CardTitle>Terms Templates ({templates.length})</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="border-b border-[var(--color-border)]">
                  <TableHead className="w-8"></TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Lines</TableHead>
                  <TableHead className="w-24">Status</TableHead>
                  <TableHead className="w-24">Default</TableHead>
                  <TableHead className="w-40">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {templates.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="px-4 py-10 text-center">
                      No terms templates yet. Create one to get started.
                    </TableCell>
                  </TableRow>
                ) : (
                  templates.map((template) => (
                    <TableRow key={template.id} className="hover:bg-[var(--color-bg-hover)]">
                      <TableCell>
                        {template.isDefault && (
                          <svg className="h-4 w-4 text-[var(--color-warning)] fill-current" viewBox="0 0 24 24"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7.18 14.14 12 9.27 16.91 9.27z"/></svg>
                        )}
                      </TableCell>
                      <TableCell className="font-medium">{template.name}</TableCell>
                      <TableCell className="text-sm">
                        {template.lines.map((line, i) => (
                          <div key={i} className="truncate max-w-xs">{line}</div>
                        ))}
                      </TableCell>
                      <TableCell>
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${template.isActive ? 'bg-[var(--color-success-bg)] text-[var(--color-success)] border-[var(--color-success-border)]' : 'bg-[var(--color-bg-hover)] text-[var(--color-text-muted)] border-[var(--color-border)]'}`}>
                          {template.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </TableCell>
                      <TableCell>
                        {template.isDefault ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-[var(--color-bg-hover)] text-[var(--color-text-main)] border-[var(--color-border)]">Default</span>
                        ) : (
                          <span className="text-[var(--color-text-muted)]">—</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <TermsTemplateEditDialog template={template} onSuccess={() => window.location.reload()} />
                          {canManage && !template.isDefault && (
                            <TermsTemplateDeleteButton template={template} onSuccess={() => window.location.reload()} />
                          )}
                          {canManage && !template.isDefault && (
                            <TermsTemplateSetDefaultButton template={template} onSuccess={() => window.location.reload()} />
                          )}
                        </div>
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

function TermsTemplateDialog({ onSuccess }: { onSuccess: () => void }) {
  return (
    <TermsTemplateFormDialog
      title="Create Terms Template"
      onSuccess={onSuccess}
    />
  )
}

function TermsTemplateEditDialog({ template, onSuccess }: { template: Template; onSuccess: () => void }) {
  return (
    <TermsTemplateFormDialog
      title="Edit Terms Template"
      initialData={template}
      onSuccess={onSuccess}
    />
  )
}

function TermsTemplateFormDialog({
  title,
  initialData,
  onSuccess,
}: {
  title: string
  initialData?: Template
  onSuccess: () => void
}) {
  const [isOpen, setIsOpen] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const {
    register,
    handleSubmit,
    control,
    setValue,
    formState: { errors },
  } = useForm<FormData>({
    resolver: zodResolver(termsTemplateSchema),
    defaultValues: {
      name: '',
      lines: [''],
      isActive: true,
      isDefault: false,
    },
  })

  const { fields, append, remove } = useFieldArray({ control, name: 'lines' })

  const isEditing = !!initialData

  if (!isOpen) return null

  const onSubmit = async (data: FormData) => {
    setError(null)
    setIsSubmitting(true)

    try {
      const url = isEditing
        ? `/api/admin/terms-templates/${initialData!.id}`
        : '/api/admin/terms-templates'
      const method = isEditing ? 'PATCH' : 'POST'

      const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      })

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.error ?? 'Failed to save terms template')
      }

      onSuccess()
      setIsOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save terms template')
    } finally {
      setIsSubmitting(false)
    }
  }

  if (isEditing && initialData) {
    setValue('name', initialData.name)
    setValue('lines', initialData.lines)
    setValue('isActive', initialData.isActive)
    setValue('isDefault', initialData.isDefault)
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

          <div className="space-y-1">
            <Label htmlFor="name">Name *</Label>
            <input
              id="name"
              {...register('name')}
              placeholder="Template name"
              className="w-full h-10 px-3 rounded-md border border-[var(--color-border)] bg-[var(--color-bg-input)] text-sm text-[var(--color-text-main)] placeholder:text-[var(--color-text-muted)]"
              aria-invalid={errors.name ? 'true' : 'false'}
            />
            {errors.name && <p className="text-sm text-[var(--color-danger)]" role="alert">{errors.name.message}</p>}
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <Label>Lines *</Label>
              <button type="button" className="px-2 py-1 text-sm border border-[var(--color-border)] rounded-md hover:bg-[var(--color-bg-hover)]" onClick={() => append('')}>
                <Plus className="h-4 w-4 mr-1" /> Add Line
              </button>
            </div>

            <div className="space-y-2">
              {fields.map((field, index) => (
                <div key={field.id} className="flex items-start gap-2">
                  <svg className="h-4 w-4 text-[var(--color-text-muted)] mt-1" viewBox="0 0 24 24"><path d="M3 12h18M3 6h18M3 18h18"/></svg>
                  <div className="flex-1">
                    <textarea
                      {...register(`lines.${index}`)}
                      placeholder={`Line ${index + 1}`}
                      rows={2}
                      className="w-full min-h-[60px] px-3 py-2 rounded-md border border-[var(--color-border)] bg-[var(--color-bg-input)] text-sm text-[var(--color-text-main)] placeholder:text-[var(--color-text-muted)]"
                    />
                    {errors.lines && errors.lines[index] && (
                      <p className="text-sm text-[var(--color-danger)]" role="alert">{errors.lines[index].message}</p>
                    )}
                  </div>
                  {fields.length > 1 && (
                    <button
                      type="button"
                      className="p-1 text-[var(--color-danger)] hover:bg-[var(--color-danger)]/10 rounded-lg"
                      onClick={() => remove(index)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            {errors.lines && (
              <p className="text-sm text-[var(--color-danger)]" role="alert">{errors.lines.message}</p>
            )}
          </div>

          <hr className="border-[var(--color-border)] my-4" />

          <div className="grid grid-cols-2 gap-4">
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
            <div className="space-y-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  {...register('isDefault')}
                  className="h-4 w-4 rounded border-[var(--color-border)] bg-[var(--color-bg-input)] text-[var(--color-primary)] focus:ring-[var(--color-primary)]"
                />
                <span>Set as default</span>
              </label>
            </div>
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

function TermsTemplateDeleteButton({ template, onSuccess }: { template: Template; onSuccess: () => void }) {
  const [isOpen, setIsOpen] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)

  const handleDelete = async () => {
    setIsDeleting(true)
    try {
      const response = await fetch(`/api/admin/terms-templates/${template.id}`, {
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
        title={`Delete "${template.name}"?`}
        description="This action cannot be undone."
        confirmLabel="Delete"
        onConfirm={handleDelete}
        isLoading={isDeleting}
      />
    </>
  )
}

function TermsTemplateSetDefaultButton({ template, onSuccess }: { template: Template; onSuccess: () => void }) {
  const [isLoading, setIsLoading] = useState(false)

  const handleSetDefault = async () => {
    setIsLoading(true)
    try {
      const response = await fetch(`/api/admin/terms-templates/${template.id}/default`, {
        method: 'POST',
      })
      const result = await response.json()
      if (!response.ok || !result.success) {
        throw new Error(result.error ?? 'Failed to set default')
      }
      onSuccess()
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to set default')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <button
      className="px-2 py-1 text-xs border border-[var(--color-border)] rounded hover:bg-[var(--color-bg-hover)] flex items-center gap-1"
      onClick={handleSetDefault}
      disabled={isLoading}
    >
      <svg className="h-3 w-3 fill-[var(--color-warning)]" viewBox="0 0 24 24"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7.18 14.14 12 9.27 16.91 9.27z"/></svg>
      Set Default
    </button>
  )
}