'use client'

import { useState, useCallback, useEffect } from 'react'
import { useActionState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Plus, Trash2, Building2, X } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { Badge } from '@/components/ui/badge'
import { ProductDropdown } from '@/components/crm/product-dropdown'
import { SelectWithOther } from '@/components/crm/select-with-other'
import { NativeSelect } from '@/components/ui/select'
import { ContactSelect } from '@/components/crm/contact-select'
import { RichTextEditor } from '@/components/ui/rich-text-editor'
import { FileUpload } from '@/components/ui/file-upload'
import { AiUpload, type UploadedFileInfo } from '@/components/ai/ai-upload'
import { updateDealAction, type DealFormState } from '../actions'
import type { DealDetail } from '@/services/deal.service'
import { SEGMENTS, SEGMENT_LABEL } from '@/types/crm'
import { computeLineTotal } from '@/lib/sales-money'
import {
  CDA_STATUS_OPTIONS,
  SAMPLING_STATUS_OPTIONS,
  RD_FEEDBACK_OPTIONS,
  GRADE_OPTIONS,
  LOA_STATUS_OPTIONS,
  SOURCE_OPTIONS,
  APPLICATION_OPTIONS,
  APPLICATION_OTHER,
} from '@/lib/lead-dropdown-options'

const STAGES = ['NEW', 'INTRODUCTION', 'PROJECT_OPPORTUNITY', 'REQUESTED', 'IN_PROCESS', 'APPROVED', 'WON', 'LOST'] as const
const UOM_OPTIONS = ['kg', 'g', 'L', 'ml', 'pcs', 'm', 'cm', 'mm', 'sqft', 'sqm', 'ton', 'Other'] as const
const PROJECT_TYPE_OPTIONS = ['New Construction', 'Renovation', 'Maintenance', 'Expansion', 'Retrofit', 'Greenfield', 'Brownfield', 'Other'] as const
const PURPOSE_OPTIONS = ['Procurement', 'R&D', 'Production', 'Quality Control', 'Testing', 'Manufacturing', 'Supply Chain', 'Other'] as const
const LOCATION_OPTIONS = ['Chennai', 'Mumbai', 'Other'] as const

const inputClass =
  'h-9 w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-input)] px-3 text-sm text-[var(--color-text-main)] placeholder:[var(--color-text-muted)] [color-scheme:dark] focus:outline-none focus:ring-2 focus:ring-[var(--color-ring)]'
const textareaClass =
  'w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-input)] px-3 py-2 text-sm text-[var(--color-text-main)] placeholder:[var(--color-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--color-ring)]'
const optionClass = 'bg-[var(--color-bg-card)] text-[var(--color-text-main)]'

interface DealDetailFormProps {
  deal: DealDetail
  owners: { id: string; name: string }[]
  currentUser: { id: string; name: string }
  canAssign: boolean
}

export function DealDetailForm({ deal, owners, currentUser, canAssign }: DealDetailFormProps) {
  const router = useRouter()
  const [state, formAction, pending] = useActionState(updateDealAction.bind(null, deal.id), { success: false })
  const [products, setProducts] = useState<any[]>([])
  const [productsStatus, setProductsStatus] = useState<'loading' | 'ready' | 'error'>('loading')

  // Contacts state - initialize from deal data
  const [contacts, setContacts] = useState<Array<{ 
    id: string; 
    contactName: string; 
    designation: string; 
    department: string; 
    email: string; 
    phone: string 
  }>>([
    { 
      id: deal.contactId || crypto.randomUUID(), 
      contactName: deal.contactPerson || deal.contact || '', 
      designation: deal.designation || '', 
      department: '', 
      email: deal.email || '', 
      phone: deal.phone || '' 
    }
  ])

  // Core entries state - initialize from deal data
  const [coreEntries, setCoreEntries] = useState<Array<{ 
    id: string; 
    name: string;
    productsDiscussed: string[]; 
    customProductNames: string[];
    segment: string; 
    qtyYr: string; 
    uom: string; 
    customUom: string;
    pricePerQty: string; 
    projectType: string;
    customProjectType: string;
    purposeOfProject: string;
    customPurpose: string;
    application: string;
    customApplication: string;
    comments: string; 
    amount: string 
  }>>([
    { 
      id: crypto.randomUUID(), 
      name: deal.name,
      productsDiscussed: deal.productsDiscussed || [], 
      customProductNames: deal.customProductNames || [],
      segment: deal.segment || '', 
      qtyYr: deal.qtyYr ? String(deal.qtyYr) : '', 
      uom: deal.uom || '', 
      customUom: '',
      pricePerQty: deal.pricePerQty ? String(deal.pricePerQty) : '', 
      projectType: deal.projectType || '',
      customProjectType: deal.customProjectType || '',
      purposeOfProject: deal.purposeOfProject || '',
      customPurpose: deal.customPurpose || '',
      application: deal.application || '',
      customApplication: deal.customApplication || '',
      comments: deal.keyDiscussion || deal.requirement || deal.notes || '', 
      amount: String(deal.value) 
    }
  ])

  // Competitor files state
  const [competitorFiles, setCompetitorFiles] = useState<UploadedFileInfo[]>([])
  const [competitorUploading, setCompetitorUploading] = useState(false)
  const [competitorUploadError, setCompetitorUploadError] = useState<string | null>(null)

  const addContact = () => {
    setContacts((prev) => [...prev, { id: crypto.randomUUID(), contactName: '', designation: '', department: '', email: '', phone: '' }])
  }

  const removeContact = (id: string) => {
    if (contacts.length <= 1) return
    setContacts((prev) => prev.filter((c) => c.id !== id))
  }

  const addCoreEntry = () => {
    setCoreEntries((prev) => [...prev, { 
      id: crypto.randomUUID(), 
      name: '',
      productsDiscussed: [], 
      customProductNames: [],
      segment: '', 
      qtyYr: '', 
      uom: '', 
      customUom: '',
      pricePerQty: '', 
      projectType: '',
      customProjectType: '',
      purposeOfProject: '',
      customPurpose: '',
      application: '',
      customApplication: '',
      comments: '', 
      amount: '' 
    }])
  }

  const removeCoreEntry = (id: string) => {
    if (coreEntries.length <= 1) return
    setCoreEntries((prev) => prev.filter((c) => c.id !== id))
  }

  const handleCompetitorFilesSelected = async (list: FileList) => {
    setCompetitorUploadError(null)
    if (competitorFiles.length + list.length > 3) {
      setCompetitorUploadError('You can attach up to 3 files.')
      return
    }
    const form = new FormData()
    for (let i = 0; i < list.length; i++) form.append('files', list[i])
    setCompetitorUploading(true)
    try {
      const res = await fetch('/api/ai/upload', { method: 'POST', body: form })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error((data as { error?: string }).error || 'Upload failed')
      const incoming = (data as { files: UploadedFileInfo[] }).files ?? []
      setCompetitorFiles((prev) => [...prev, ...incoming].slice(0, 3))
    } catch (e) {
      setCompetitorUploadError(e instanceof Error ? e.message : 'Upload failed')
    } finally {
      setCompetitorUploading(false)
    }
  }

  const handleCompetitorFileRemove = (idx: number) => {
    setCompetitorFiles((prev) => prev.filter((_, i) => i !== idx))
  }

  const loadProducts = useCallback(() => {
    setProductsStatus('loading')
    import('../actions').then(({ getDealLineItemOptions }) => 
      getDealLineItemOptions()
        .then((list) => {
          setProducts(list ?? [])
          setProductsStatus('ready')
        })
        .catch((err) => {
          console.error('getDealLineItemOptions failed:', err)
          setProducts([])
          setProductsStatus('error')
        })
    )
  }, [])

  useEffect(() => {
    loadProducts()
  }, [loadProducts])

  useEffect(() => {
    if (state.error) toast.error(state.error)
    if (state.success) toast.success('Deal updated')
  }, [state.error, state.success])

  useEffect(() => {
    if (state.success) {
      router.push(`/deals`)
    }
  }, [state.success, router])

  return (
    <form action={formAction} className="space-y-6">
      <input type="hidden" name="stage" value={deal.stage} />
      <input type="hidden" name="ownerId" value={currentUser.id} />
      
      <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)] p-5 space-y-4">
        <h2 className="text-sm font-medium text-[var(--color-text-main)]">Pipeline</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Stage" error={state.fieldErrors?.stage}>
            <select name="stage" defaultValue={deal.stage} className={inputClass}>
              {STAGES.map((s) => (
                <option key={s} value={s} className={optionClass}>
                  {s === 'APPROACH_ANALYSE' ? 'APPROACH & ANALYSE' : s}
                </option>
              ))}
            </select>
          </Field>
           <Field label="Expected close date" error={state.fieldErrors?.expectedClose}>
             <Input name="expectedClose" type="date" min={new Date().toISOString().split('T')[0]} defaultValue={deal.expectedClose} />
           </Field>
             <Field label="Company" error={state.fieldErrors?.company}>
             <SelectWithOther
               name="company"
               options={[...owners.map(o => o.name), 'Other']}
               placeholder="Select company"
               defaultValue={deal.company === '—' ? '' : deal.company}
             />
           </Field>
          <Field label="Source" error={state.fieldErrors?.source}>
            <NativeSelect name="source" defaultValue={deal.source === '—' ? '' : deal.source} placeholder="Select source" error={state.fieldErrors?.source}>
              {SOURCE_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Location of Company" error={state.fieldErrors?.companyLocation}>
            <SelectWithOther name="companyLocation" options={LOCATION_OPTIONS} placeholder="Select or type location" defaultValue={deal.location || deal.city || ''} />
           </Field>
        </div>
      </Card>

      <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)] p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium text-[var(--color-text-main)]">Core</h2>
          <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={addCoreEntry}>
            <Plus className="h-3.5 w-3.5" /> Add More
          </Button>
        </div>
        {coreEntries.map((entry, index) => {
          return (
            <div key={entry.id} className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-hover)] p-4 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-[var(--color-text-main)]">Entry #{index + 1}</span>
                {coreEntries.length > 1 && (
                  <Button type="button" variant="ghost" size="icon" className="h-6 w-6 text-[var(--color-danger)] hover:text-[var(--color-danger)]" onClick={() => removeCoreEntry(entry.id)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2 space-y-1.5">
                  <Field label="Deal / Lead Name *" error={state.fieldErrors?.coreEntries?.[entry.id]?.name}>
                    <Input name={`coreEntries.${entry.id}.name`} placeholder="Enter deal/lead name" required defaultValue={entry.name} />
                  </Field>
                </div>
                <div className="sm:col-span-2 space-y-1.5">
                  <ProductDropdown
                    name={`coreEntries.${entry.id}.productsDiscussed`}
                    defaultValue={entry.productsDiscussed}
                    defaultCustomProductNames={entry.customProductNames}
                    label="Products Discussed *"
                    required
                    error={state.fieldErrors?.coreEntries?.[entry.id]?.productsDiscussed}
                    placeholder="Select products..."
                  />
                </div>
                <div className="sm:col-span-2 space-y-1.5">
                  <Field label="Segment" error={state.fieldErrors?.coreEntries?.[entry.id]?.segment}>
                    <select name={`coreEntries.${entry.id}.segment`} defaultValue={entry.segment} className={inputClass}>
                      <option value="" className={optionClass}>Select segment</option>
                      {SEGMENTS.map((s) => (
                        <option key={s} value={s} className={optionClass}>
                          {SEGMENT_LABEL[s]}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
                <Field label="Qty/YR" error={state.fieldErrors?.coreEntries?.[entry.id]?.qtyYr}>
                  <Input name={`coreEntries.${entry.id}.qtyYr`} type="number" step="0.01" min="0" placeholder="1000" defaultValue={entry.qtyYr} />
                </Field>
                <Field label="UOM" error={state.fieldErrors?.coreEntries?.[entry.id]?.uom}>
                  <SelectWithOther name={`coreEntries.${entry.id}.uom`} options={UOM_OPTIONS} placeholder="Select UOM" defaultValue={entry.uom} />
                </Field>
                <Field label="Price/Qty (₹)" error={state.fieldErrors?.coreEntries?.[entry.id]?.pricePerQty}>
                  <Input name={`coreEntries.${entry.id}.pricePerQty`} type="number" step="0.01" min="0" placeholder="500" defaultValue={entry.pricePerQty} />
                </Field>
                <Field label="Project Type" error={state.fieldErrors?.coreEntries?.[entry.id]?.projectType}>
                  <SelectWithOther name={`coreEntries.${entry.id}.projectType`} options={PROJECT_TYPE_OPTIONS} placeholder="Select Project Type" defaultValue={entry.projectType} />
                </Field>
                <Field label="Purpose of Project" error={state.fieldErrors?.coreEntries?.[entry.id]?.purposeOfProject}>
                  <SelectWithOther name={`coreEntries.${entry.id}.purposeOfProject`} options={PURPOSE_OPTIONS} placeholder="Select Purpose" defaultValue={entry.purposeOfProject} />
                </Field>
                <Field label="Application" error={state.fieldErrors?.coreEntries?.[entry.id]?.application}>
                  <SelectWithOther name={`coreEntries.${entry.id}.application`} options={APPLICATION_OPTIONS} placeholder="Select Application" defaultValue={entry.application} />
                </Field>
                <div className="sm:col-span-2">
                  <Field label="Comments" error={state.fieldErrors?.coreEntries?.[entry.id]?.comments}>
                    <textarea name={`coreEntries.${entry.id}.comments`} rows={3} className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-input)] px-3 py-2 text-sm text-[var(--color-text-main)] placeholder:[var(--color-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--color-ring)]" placeholder="Additional comments..." defaultValue={entry.comments} />
                  </Field>
                </div>
                <Field label="Amount (₹)" error={state.fieldErrors?.coreEntries?.[entry.id]?.amount}>
                  <Input name={`coreEntries.${entry.id}.amount`} type="number" step="0.01" min="0" placeholder="100000" defaultValue={entry.amount} />
                </Field>
              </div>
            </div>
          )
        })}
      </Card>

      <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)] p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium text-[var(--color-text-main)]">Contacts</h2>
          <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={addContact}>
            <Plus className="h-3.5 w-3.5" /> Add contact
          </Button>
        </div>
        {contacts.map((contact, index) => (
          <div key={contact.id} className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-hover)] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-[var(--color-text-main)]">Contact #{index + 1}</span>
              {contacts.length > 1 && (
                <Button type="button" variant="ghost" size="icon" className="h-6 w-6 text-[var(--color-danger)] hover:text-[var(--color-danger)]" onClick={() => removeContact(contact.id)}>
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Contact person *" error={state.fieldErrors?.contactName ? state.fieldErrors.contactName[index] : undefined}>
                <Input name={`contacts.${contact.id}.contactName`} placeholder="Jane Doe" required defaultValue={contact.contactName} />
              </Field>
              <Field label="Designation" error={state.fieldErrors?.designation ? state.fieldErrors.designation[index] : undefined}>
                <Input name={`contacts.${contact.id}.designation`} placeholder="Purchase Manager" defaultValue={contact.designation} />
              </Field>
              <Field label="Department" error={state.fieldErrors?.department ? state.fieldErrors.department[index] : undefined}>
                <Input name={`contacts.${contact.id}.department`} placeholder="Procurement, R&D, Sales" defaultValue={contact.department} />
              </Field>
              <Field label="Email" error={state.fieldErrors?.email ? state.fieldErrors.email[index] : undefined}>
                <Input name={`contacts.${contact.id}.email`} type="email" placeholder="jane@acme.com" defaultValue={contact.email} />
              </Field>
              <Field label="Phone" error={state.fieldErrors?.phone ? state.fieldErrors.phone[index] : undefined}>
                <Input name={`contacts.${contact.id}.phone`} placeholder="+91 98765 43210" defaultValue={contact.phone} />
              </Field>
            </div>
          </div>
        ))}
      </Card>

      <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)] p-5 space-y-4">
        <h2 className="text-sm font-medium text-[var(--color-text-main)]">Competitor</h2>
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Competitor Name" error={state.fieldErrors?.competitorName}>
              <Input name="competitorName" placeholder="e.g. Acme Nutraceuticals, BioGenix" defaultValue={deal.competitorDetails || ''} />
            </Field>
            <Field label="Competitor Product" error={state.fieldErrors?.competitorProduct}>
              <Input name="competitorProduct" placeholder="e.g. Vitamin C 1000mg, Ashwagandha Extract" defaultValue={deal.specsUrl || ''} />
            </Field>
          </div>
          <div className="space-y-1.5">
            <Field label="Competitor Details (File Upload)" error={state.fieldErrors?.competitorFiles}>
              <AiUpload
                files={competitorFiles}
                uploading={competitorUploading}
                disabled={false}
                onFilesSelected={handleCompetitorFilesSelected}
                onRemove={handleCompetitorFileRemove}
              />
              {competitorUploadError && <p className="text-xs text-[var(--color-danger)]">{competitorUploadError}</p>}
            </Field>
          </div>
          <div className="space-y-1.5">
            <Field label="Competitor Notes" error={state.fieldErrors?.competitorNotes}>
              <textarea name="competitorNotes" rows={3} className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-input)] px-3 py-2 text-sm text-[var(--color-text-main)] placeholder:[var(--color-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--color-ring)]" placeholder="Pricing, strengths, weaknesses, market positioning, key differentiators..." defaultValue={deal.competitorDetails || ''} />
            </Field>
          </div>
        </div>
      </Card>

      <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)] p-5 space-y-4">
        <h2 className="text-sm font-medium text-[var(--color-text-main)]">Tracking</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <Field label="Remark" error={state.fieldErrors?.remark}>
              <textarea name="remark" rows={2} className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-input)] px-3 py-2 text-sm text-[var(--color-text-main)] placeholder:[var(--color-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--color-ring)]" placeholder="Contact No.: 9326886243" defaultValue={deal.remark || ''} />
            </Field>
          </div>
          <Field label="Next Follow-up" error={state.fieldErrors?.nextFollowUp}>
            <Input name="nextFollowUp" type="date" defaultValue={deal.nextFollowUp || ''} />
          </Field>
          <Field label="LOA Status" error={state.fieldErrors?.loaStatus}>
            <NativeSelect name="loaStatus" placeholder="Select LOA status" error={state.fieldErrors?.loaStatus} defaultValue={deal.loaStatus || ''}>
              {LOA_STATUS_OPTIONS.map((l) => (
                <option key={l} value={l} className={optionClass}>
                  {l}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </div>
      </Card>

      {state.error && (
        <div className="rounded-lg border border-[var(--color-danger)]/20 bg-[var(--color-danger-bg)]/10 px-3 py-2 text-sm text-[var(--color-danger)]">
          {state.error}
        </div>
      )}

      <div className="flex justify-end">
        <Button type="submit" loading={pending} disabled={pending}>
          {pending ? 'Saving…' : 'Save changes'}
        </Button>
      </div>
    </form>
  )
}

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label className="text-sm text-[var(--color-text-muted)]">{label}</label>
      {children}
      {error && <p className="text-xs text-[var(--color-danger)]">{error}</p>}
    </div>
  )
}