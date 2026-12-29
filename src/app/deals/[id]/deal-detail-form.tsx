'use client'

import { useState, useCallback, useEffect, useRef } from 'react'
import { useActionState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { toast } from 'sonner'
import { Plus, Trash2, ChevronDown } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ProductDropdown } from '@/components/crm/product-dropdown'
import { SelectWithOther } from '@/components/crm/select-with-other'
import { NativeSelect } from '@/components/ui/select'
import { AiUpload, type UploadedFileInfo } from '@/components/ai/ai-upload'
import { updateDealAction, type DealProductOption, getDealLineItemOptions, getCompanyForDealForm } from '../actions'
import type { UserOption } from '@/services/user.service'
import { SEGMENTS, SEGMENT_LABEL } from '@/types/crm'
import { AddressFields } from '@/components/crm/address-fields'
import {
  SOURCE_OPTIONS,
  APPLICATION_OPTIONS,
} from '@/lib/lead-dropdown-options'

const STAGES = ['NEW', 'INTRODUCTION', 'PROJECT_OPPORTUNITY', 'REQUESTED', 'IN_PROCESS', 'APPROVED', 'WON', 'LOST', 'REJECTED'] as const
const UOM_OPTIONS = ['kg', 'g', 'L', 'ml', 'pcs', 'm', 'cm', 'mm', 'sqft', 'sqm', 'ton', 'Other'] as const

const BRAND_GENERIC_MAP: Record<string, string> = {
  'CafRelExAct™': 'Caffeine',
  'AsparExAct™': 'Aspartame',
  'NacExAct™ 85%': 'N-Acetyl L-Cystine',
  'AlphaExAct™ 75%': 'Alpha Lipoic Acid',
  'AlphaExAct™ 15% (WS)': 'Alpha Lipoic Acid',
  'CarniExAct™': 'L-Carnitine',
  'ArginExAct™': 'Arginine',
  'MetExAct™': 'Methionine',
  'α-ketoExAct™': 'Alpha Keto Analogue',
  'BranChExAct RD™': 'Amino Acids 2:1:1',
  'TelmiExAct™': 'Telmisartan',
  'VitExAct™ B12 1%': 'Vitamin B12',
  'VitExAct™ B12 0.1%': 'Vitamin B12',
  'CoQExAct™ 10% | 20%': 'Coenzyme Q10',
  'CoQExAct™': 'Coenzyme Q10',
  'DHA ExAct™ : CWD': 'DHA',
  'SoluExAct™ MCT : CWS': 'MCT Oil',
  'SoluExAct™ Orange : CWS': 'Orange Oil',
}
const PRIORITY_OPTIONS = ['LOW', 'MEDIUM', 'HIGH'] as const
const PROJECT_TYPE_OPTIONS = ['New Project', 'Existing Project'] as const
const LOCATION_OPTIONS = ['Chennai', 'Mumbai', 'Other'] as const

const inputClass =
  'h-9 w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-input)] px-3 text-sm text-[var(--color-text-main)] placeholder:[var(--color-text-muted)] [color-scheme:dark] focus:outline-none focus:ring-2 focus:ring-[var(--color-ring)]'
const textareaClass =
  'w-full resize-y rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-input)] px-3 py-1.5 text-sm text-[var(--color-text-main)] placeholder:[var(--color-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--color-ring)]'
const optionClass = 'bg-[var(--color-bg-card)] text-[var(--color-text-main)]'

interface CoreEntry {
  id: string
  name: string
  genericName: string
  productsDiscussed: string[]
  customProductNames: string[]
  segment: string
  qtyYr: string
  uom: string
  customUom: string
  pricePerQty: string
  priority: string
  projectType: string
  customProjectType: string
  application: string
  customApplication: string
  comments: string
  amount: string
  competitorName: string
  competitorProduct: string
  competitorNotes: string
  competitorFiles: UploadedFileInfo[]
  competitorUploadError: string | null
}

const emptyCoreEntry = (): CoreEntry => ({
  id: crypto.randomUUID(),
  name: '',
  genericName: '',
  productsDiscussed: [],
  customProductNames: [],
  segment: '',
  qtyYr: '',
  uom: '',
  customUom: '',
  pricePerQty: '',
  priority: '',
  projectType: '',
  customProjectType: '',
  application: '',
  customApplication: '',
  comments: '',
  amount: '',
  competitorName: '',
  competitorProduct: '',
  competitorNotes: '',
  competitorFiles: [],
  competitorUploadError: null,
})

interface DealDetailFormProps {
  deal: { id: string; name: string; company: string; contactPerson?: string | null; designation?: string | null; email?: string | null; phone?: string | null; companyId?: string | null; contactId?: string | null; value: number | null; stage: string; expectedClose?: string | null; source?: string | null; location?: string | null; city?: string | null; state?: string | null; address?: string | null; country?: string | null; pinCode?: string | null; segment?: string | null; qtyYr?: number | null; uom?: string | null; pricePerQty?: number | null; projectType?: string | null; customProjectType?: string | null; application?: string | null; customApplication?: string | null; keyDiscussion?: string | null; requirement?: string | null; notes?: string | null; productsDiscussed?: string[] | null; customProductNames?: string[] | null; competitorName?: string | null; competitorProduct?: string | null; competitorNotes?: string | null; competitorFiles?: string[] | null; priority?: string | null; [key: string]: unknown }
  companies: { id: string; name: string; city?: string | null; address?: string | null; state?: string | null; country?: string | null; pinCode?: string | null }[]
  owners: UserOption[]
  currentUser: UserOption
  canAssign: boolean
}

export function DealDetailForm({ deal, companies, owners, currentUser, canAssign }: DealDetailFormProps) {
  const router = useRouter()
  const [state, formAction, pending] = useActionState(updateDealAction.bind(null, deal.id), { success: false })
  const [products, setProducts] = useState<DealProductOption[]>([])
  const [productsStatus, setProductsStatus] = useState<'loading' | 'ready' | 'error'>('loading')

  const isLocked = deal.stage !== 'NEW'

  const [companyLocation, setCompanyLocation] = useState(deal.city || deal.location || '')
  const [companyAddress, setCompanyAddress] = useState<{ country: string; address: string; city: string; state: string; pinCode: string }>(() => {
    const match = deal.companyId ? companies.find((c) => c.id === deal.companyId) : undefined
    if (match) {
      return {
        country: match.country ?? '',
        address: match.address ?? '',
        city: match.city ?? '',
        state: match.state ?? '',
        pinCode: match.pinCode ?? '',
      }
    }
    return { country: deal.country ?? '', address: deal.address ?? '', city: deal.city ?? '', state: deal.state ?? '', pinCode: deal.pinCode ?? '' }
  })
  const [locationMode, setLocationMode] = useState<'select' | 'text'>('select')
  const [companySyncing, setCompanySyncing] = useState(false)

  const companyNameToId = useCallback(
    () => new Map(companies.map((c) => [c.name.toLowerCase(), c.id])),
    [companies]
  )

  const handleCompanyChange = async (value: string) => {
    if (isLocked) return
    if (coreEntries.length > 0) {
      setCoreEntries((prev) => prev.map((entry, i) =>
        i === 0 ? { ...entry, name: value } : entry
      ))
    }
    if (!value || value === 'Other') {
      setLocationMode('text')
      setCompanyLocation('')
      setCompanyAddress({ country: '', address: '', city: '', state: '', pinCode: '' })
      setContacts((prev) => prev.map((c) => ({ ...c, contactName: '', designation: '', department: '', email: '', phone: '' })))
      return
    }
    setLocationMode('select')
    setContacts((prev) => prev.map((c) => ({ ...c, contactName: '', designation: '', department: '', email: '', phone: '' })))
    const id = companyNameToId().get(value.trim().toLowerCase())
    if (!id) return
    setCompanySyncing(true)
    try {
      const details = await getCompanyForDealForm(id)
      if (!details) return
      setCompanyAddress({ address: details.address ?? '', city: details.city ?? '', state: details.state ?? '', country: details.country ?? '', pinCode: details.pinCode ?? '' })
      const loc = [details.city, details.address].filter(Boolean).join(', ')
      if (loc) {
        setCompanyLocation(loc)
        const known = LOCATION_OPTIONS.some((o) => o.toLowerCase() === loc.toLowerCase())
        setLocationMode(known ? 'select' : 'text')
      } else {
        setLocationMode('select')
      }
      if (details.contacts.length > 0) {
        const c = details.contacts[0]
        setContacts((prev) => {
          const next = [...prev]
          const idx = next.length === 1 && next[0].contactName === '' && !next[0].email && !next[0].phone ? 0 : next.length
          if (idx === next.length) next.push({ id: crypto.randomUUID(), contactName: '', designation: '', department: '', email: '', phone: '' })
          next[idx] = {
            ...next[idx],
            contactName: c.name,
            designation: c.designation,
            department: c.department,
            email: c.email,
            phone: c.phone,
          }
          return next
        })
      }
    } finally {
      setCompanySyncing(false)
    }
  }

  const [contacts, setContacts] = useState<Array<{ id: string; contactName: string; designation: string; department: string; email: string; phone: string }>>([
    {
      id: (deal.contactId as string) || crypto.randomUUID(),
      contactName: (deal.contactPerson as string) || (deal.contact as string) || '',
      designation: (deal.designation as string) || '',
      department: '',
      email: (deal.email as string) || '',
      phone: (deal.phone as string) || ''
    }
  ])

  const [coreEntries, setCoreEntries] = useState<CoreEntry[]>([
    {
      id: crypto.randomUUID(),
      name: deal.name as string,
      genericName: '',
      productsDiscussed: (deal.productsDiscussed as string[]) || [],
      customProductNames: (deal.customProductNames as string[]) || [],
      segment: (deal.segment as string) || '',
      qtyYr: deal.qtyYr != null ? String(deal.qtyYr) : '',
      uom: (deal.uom as string) || '',
      customUom: '',
      pricePerQty: deal.pricePerQty != null ? String(deal.pricePerQty) : '',
      priority: (deal.priority as string) || '',
      projectType: (deal.projectType as string) || '',
      customProjectType: (deal.customProjectType as string) || '',
      application: (deal.application as string) || '',
      customApplication: (deal.customApplication as string) || '',
      comments: (deal.keyDiscussion as string) || (deal.requirement as string) || (deal.notes as string) || '',
      amount: String(deal.value ?? 0),
      competitorName: (deal.competitorName as string) || '',
      competitorProduct: (deal.competitorProduct as string) || '',
      competitorNotes: (deal.competitorNotes as string) || '',
      competitorFiles: [],
      competitorUploadError: null
    }
  ])

  const handleCoreCompetitorFilesSelected = async (entryId: string, list: FileList) => {
    const currentEntry = coreEntries.find(e => e.id === entryId)
    if (!currentEntry) return

    setCoreEntries((prev) => prev.map((entry) => {
      if (entry.id !== entryId) return entry
      if (entry.competitorFiles.length + list.length > 3) {
        return { ...entry, competitorUploadError: 'You can attach up to 3 files.' }
      }
      return { ...entry, competitorUploadError: null }
    }))

    const uploaded: UploadedFileInfo[] = []
    for (const file of Array.from(list)) {
      if (uploaded.length + currentEntry.competitorFiles.length >= 3) break
      const form = new FormData()
      form.append('file', file)
      form.append('visibility', 'PRIVATE')
      try {
        const res = await fetch('/api/files/upload', { method: 'POST', body: form })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error((data as { error?: string }).error || 'Upload failed')
        uploaded.push({
          name: file.name,
          mimeType: file.type || 'application/octet-stream',
          size: file.size,
          kind: 'file',
          snippet: '',
          truncated: false,
          fileId: (data as { id?: string }).id,
        } as UploadedFileInfo)
      } catch (e) {
        setCoreEntries((prev) => prev.map((entry) =>
          entry.id === entryId
            ? { ...entry, competitorUploadError: e instanceof Error ? e.message : 'Upload failed' }
            : entry
        ))
      }
    }
    if (uploaded.length > 0) {
      setCoreEntries((prev) => prev.map((entry) => {
        if (entry.id !== entryId) return entry
        return { ...entry, competitorFiles: [...entry.competitorFiles, ...uploaded].slice(0, 3), competitorUploadError: null }
      }))
    }
  }

  const handleCoreCompetitorFileRemove = (entryId: string, idx: number) => {
    setCoreEntries((prev) => prev.map((entry) => {
      if (entry.id !== entryId) return entry
      return { ...entry, competitorFiles: entry.competitorFiles.filter((_, i) => i !== idx) }
    }))
  }

  const addContact = () => {
    setContacts((prev) => [...prev, { id: crypto.randomUUID(), contactName: '', designation: '', department: '', email: '', phone: '' }])
  }

  const removeContact = (id: string) => {
    if (contacts.length <= 1) return
    setContacts((prev) => prev.filter((c) => c.id !== id))
  }

  const addCoreEntry = () => setCoreEntries((prev) => [...prev, emptyCoreEntry()])

  const removeCoreEntry = (id: string) => {
    if (coreEntries.length <= 1) return
    setCoreEntries((prev) => prev.filter((c) => c.id !== id))
  }

  const handleProductChange = useCallback((entryId: string, products: string[]) => {
    const firstProduct = products[0]
    const genericName = firstProduct ? BRAND_GENERIC_MAP[firstProduct] || '' : ''
    setCoreEntries((prev) => prev.map((entry) =>
      entry.id === entryId ? { ...entry, productsDiscussed: products, genericName } : entry
    ))
  }, [])

  const handleQtyChange = (entryId: string, value: string) => {
    const qty = parseFloat(value) || 0
    setCoreEntries((prev) => prev.map((entry) => {
      if (entry.id === entryId) {
        const price = parseFloat(entry.pricePerQty) || 0
        return { ...entry, qtyYr: value, amount: (qty * price).toFixed(2) }
      }
      return entry
    }))
  }

  const handlePriceChange = (entryId: string, value: string) => {
    const price = parseFloat(value) || 0
    setCoreEntries((prev) => prev.map((entry) => {
      if (entry.id === entryId) {
        const qty = parseFloat(entry.qtyYr) || 0
        return { ...entry, pricePerQty: value, amount: (qty * price).toFixed(2) }
      }
      return entry
    }))
  }

  const handleGenericNameChange = (entryId: string, value: string) => {
    setCoreEntries((prev) => prev.map((entry) =>
      entry.id === entryId ? { ...entry, genericName: value } : entry
    ))
  }

  const handleAmountChange = (entryId: string, value: string) => {
    setCoreEntries((prev) => prev.map((entry) =>
      entry.id === entryId ? { ...entry, amount: value } : entry
    ))
  }

  const loadProducts = useCallback(() => {
    setProductsStatus('loading')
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
  }, [])

  useEffect(() => {
    loadProducts()
  }, [loadProducts])

  useEffect(() => {
    if (state.error) toast.error(state.error)
  }, [state])

  useEffect(() => {
    if (state.success) {
      router.push(`/deals/${deal.id}`)
    }
  }, [state.success, router, deal.id])

  const disabledClass = 'bg-[var(--color-bg-hover)]/50 opacity-80 cursor-not-allowed'

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="stage" value={deal.stage as string} />
      <input type="hidden" name="ownerId" value={currentUser.id} />

      <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)] py-3 px-4 space-y-3">
        <h2 className="text-sm font-medium text-[var(--color-text-main)]">Pipeline</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-x-3 gap-y-2.5">
          <Field label="Stage" error={state.fieldErrors?.stage}>
            <select name="stage" defaultValue={deal.stage as string} className={inputClass} disabled={isLocked}>
              {STAGES.map((s) => (
                <option key={s} value={s} className={optionClass}>
                  {s}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Expected close date" error={state.fieldErrors?.expectedClose}>
            <Input name="expectedClose" type="date" min={new Date().toISOString().split('T')[0]} defaultValue={deal.expectedClose as string} disabled={isLocked} />
          </Field>
          <Field label="Company" error={state.fieldErrors?.company}>
            <SelectWithOther
              name="company"
              options={[...companies.map(c => c.name), 'Other']}
              placeholder="Select company"
              onChange={handleCompanyChange}
              defaultValue={deal.company as string}
              disabled={isLocked}
            />
          </Field>
          <Field label="Source" error={state.fieldErrors?.source}>
            <NativeSelect name="source" defaultValue={deal.source as string} placeholder="Select source" error={state.fieldErrors?.source} disabled={isLocked}>
              {SOURCE_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <div className="col-span-full">
            <Field label="Company Address" error={state.fieldErrors?.companyLocation}>
              <AddressFields
                values={companyAddress}
                onChange={(field, value) => setCompanyAddress((prev) => ({ ...prev, [field]: value }))}
                required={true}
                disabled={isLocked}
              />
            </Field>
          </div>
        </div>
      </Card>

      <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)] py-3 px-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium text-[var(--color-text-main)]">Contacts</h2>
          {!isLocked && (
            <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={addContact}>
              <Plus className="h-3.5 w-3.5" /> Add contact
            </Button>
          )}
        </div>
        {contacts.map((contact, index) => (
          <div key={contact.id} className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-hover)] p-2.5 space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-[var(--color-text-main)]">Contact #{index + 1}</span>
              {!isLocked && contacts.length > 1 && (
                <Button type="button" variant="ghost" size="icon" className="h-6 w-6 text-[var(--color-danger)] hover:text-[var(--color-danger)]" onClick={() => removeContact(contact.id)}>
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
              <Field label="Contact person *" error={state.fieldErrors?.contactName ? state.fieldErrors.contactName[index] : undefined}>
                <Input name={`contacts.${contact.id}.contactName`} placeholder="Jane Doe" required defaultValue={contact.contactName} disabled={isLocked} />
              </Field>
              <Field label="Designation" error={state.fieldErrors?.designation ? state.fieldErrors.designation[index] : undefined}>
                <Input name={`contacts.${contact.id}.designation`} placeholder="Purchase Manager" defaultValue={contact.designation} disabled={isLocked} />
              </Field>
              <Field label="Department" error={state.fieldErrors?.department ? state.fieldErrors.department[index] : undefined}>
                <Input name={`contacts.${contact.id}.department`} placeholder="Procurement, R&D, Sales" defaultValue={contact.department} disabled={isLocked} />
              </Field>
              <Field label="Email" error={state.fieldErrors?.email ? state.fieldErrors.email[index] : undefined}>
                <Input name={`contacts.${contact.id}.email`} type="email" placeholder="jane@acme.com" defaultValue={contact.email} disabled={isLocked} />
              </Field>
              <Field label="Phone" error={state.fieldErrors?.phone ? state.fieldErrors.phone[index] : undefined}>
                <Input name={`contacts.${contact.id}.phone`} placeholder="+91 98765 43210" defaultValue={contact.phone} disabled={isLocked} />
              </Field>
            </div>
          </div>
        ))}
      </Card>

      <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)] py-3 px-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium text-[var(--color-text-main)]">Core</h2>
          <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={addCoreEntry}>
            <Plus className="h-3.5 w-3.5" /> Add More
          </Button>
        </div>
        {coreEntries.map((entry, index) => (
          <div key={entry.id} className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-hover)] p-2.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-[var(--color-text-main)]">Entry #{index + 1}</span>
              {coreEntries.length > 1 && (
                <Button type="button" variant="ghost" size="icon" className="h-6 w-6 text-[var(--color-danger)] hover:text-[var(--color-danger)]" onClick={() => removeCoreEntry(entry.id)}>
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-x-3 gap-y-2.5">
              <Field label="Deal / Lead Name *" error={(state.fieldErrors?.coreEntries as Record<string, { name?: string }> | undefined)?.[entry.id]?.name}>
                <Input name={`coreEntries.${entry.id}.name`} placeholder="Enter deal/lead name" required defaultValue={entry.name} className="h-9" />
              </Field>
              <div className="lg:col-span-2">
                <ProductDropdown
                  name={`coreEntries.${entry.id}.productsDiscussed`}
                  defaultValue={entry.productsDiscussed}
                  defaultCustomProductNames={entry.customProductNames}
                  label="Products Discussed"
                  required
                  error={(state.fieldErrors?.coreEntries as Record<string, { productsDiscussed?: string }> | undefined)?.[entry.id]?.productsDiscussed}
                  placeholder="Select products..."
                  onChange={(products) => handleProductChange(entry.id, products)}
                />
              </div>
              <Field label="Generic Name" error={(state.fieldErrors?.coreEntries as Record<string, { genericName?: string }> | undefined)?.[entry.id]?.genericName}>
                <Input
                  name={`coreEntries.${entry.id}.genericName`}
                  placeholder="Generic name auto-filled from product"
                  value={entry.genericName}
                  onChange={(e) => handleGenericNameChange(entry.id, e.target.value)}
                  className="h-9"
                />
              </Field>
              <Field label="Segment" error={(state.fieldErrors?.coreEntries as Record<string, { segment?: string }> | undefined)?.[entry.id]?.segment}>
                <select name={`coreEntries.${entry.id}.segment`} defaultValue={entry.segment} className={inputClass}>
                  <option value="" className={optionClass}>Select segment</option>
                  {SEGMENTS.map((s) => (
                    <option key={s} value={s} className={optionClass}>
                      {SEGMENT_LABEL[s]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Qty/YR" error={(state.fieldErrors?.coreEntries as Record<string, { qtyYr?: string }> | undefined)?.[entry.id]?.qtyYr}>
                <Input name={`coreEntries.${entry.id}.qtyYr`} type="number" step="0.01" min="0" placeholder="1000" defaultValue={entry.qtyYr} onChange={(e) => handleQtyChange(entry.id, e.target.value)} className="h-9" />
              </Field>
              <Field label="UOM" error={(state.fieldErrors?.coreEntries as Record<string, { uom?: string }> | undefined)?.[entry.id]?.uom}>
                <SelectWithOther name={`coreEntries.${entry.id}.uom`} options={UOM_OPTIONS} placeholder="Select UOM" defaultValue={entry.uom} />
              </Field>
              <Field label="Price/Qty (₹)" error={(state.fieldErrors?.coreEntries as Record<string, { pricePerQty?: string }> | undefined)?.[entry.id]?.pricePerQty}>
                <Input name={`coreEntries.${entry.id}.pricePerQty`} type="number" step="0.01" min="0" placeholder="500" defaultValue={entry.pricePerQty} onChange={(e) => handlePriceChange(entry.id, e.target.value)} className="h-9" />
              </Field>
              <Field label="Amount (₹)" error={(state.fieldErrors?.coreEntries as Record<string, { amount?: string }> | undefined)?.[entry.id]?.amount}>
                <Input name={`coreEntries.${entry.id}.amount`} type="number" step="0.01" min="0" placeholder="100000" value={entry.amount} onChange={(e) => handleAmountChange(entry.id, e.target.value)} className="h-9" />
              </Field>
              <Field label="Priority" error={(state.fieldErrors?.coreEntries as Record<string, { priority?: string }> | undefined)?.[entry.id]?.priority}>
                <SelectWithOther name={`coreEntries.${entry.id}.priority`} options={PRIORITY_OPTIONS} placeholder="Select Priority" defaultValue={entry.priority} />
              </Field>
              <Field label="Project Type" error={(state.fieldErrors?.coreEntries as Record<string, { projectType?: string }> | undefined)?.[entry.id]?.projectType}>
                <SelectWithOther name={`coreEntries.${entry.id}.projectType`} options={PROJECT_TYPE_OPTIONS} placeholder="Select Project Type" defaultValue={entry.projectType} />
              </Field>
              <Field label="Application" error={(state.fieldErrors?.coreEntries as Record<string, { application?: string }> | undefined)?.[entry.id]?.application}>
                <SelectWithOther name={`coreEntries.${entry.id}.application`} options={APPLICATION_OPTIONS} placeholder="Select Application" defaultValue={entry.application} />
              </Field>
              <div className="lg:col-span-2">
                <Field label="Comments" error={(state.fieldErrors?.coreEntries as Record<string, { comments?: string }> | undefined)?.[entry.id]?.comments}>
                  <textarea name={`coreEntries.${entry.id}.comments`} rows={1} className={textareaClass} placeholder="Additional comments..." defaultValue={entry.comments} style={{ minHeight: '36px', resize: 'vertical' }} />
                </Field>
              </div>
              <CompetitorDetails
                entry={entry}
                onFilesSelected={(list) => handleCoreCompetitorFilesSelected(entry.id, list)}
                onFileRemove={(idx) => handleCoreCompetitorFileRemove(entry.id, idx)}
                errors={(state.fieldErrors?.coreEntries as Record<string, { competitorName?: string; competitorProduct?: string; competitorFiles?: string; competitorNotes?: string }> | undefined)?.[entry.id]}
              />
            </div>
          </div>
        ))}
      </Card>

      {state.error && (
        <div className="rounded-lg border border-[var(--color-danger)]/20 bg-[var(--color-danger-bg)]/10 px-3 py-2 text-sm text-[var(--color-danger)]">
          {state.error}
        </div>
      )}

      <div className="sticky bottom-0 z-20 border-t border-[var(--color-border)] bg-[var(--color-bg-card)]/95 px-4 py-2.5 backdrop-blur sm:px-6">
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" asChild>
            <Link href={`/deals/${deal.id}`}>Cancel</Link>
          </Button>
          <Button type="submit" loading={pending} disabled={pending}>
            {pending ? 'Saving…' : 'Save changes'}
          </Button>
        </div>
      </div>
    </form>
  )
}

function CompetitorDetails({
  entry,
  onFilesSelected,
  onFileRemove,
  errors,
}: {
  entry: CoreEntry
  onFilesSelected: (list: FileList) => void
  onFileRemove: (index: number) => void
  errors?: {
    competitorName?: string
    competitorProduct?: string
    competitorFiles?: string
    competitorNotes?: string
  }
}) {
  const detailsRef = useRef<HTMLDetailsElement>(null)
  const shouldOpen = Boolean(
    entry.competitorName || entry.competitorProduct || entry.competitorNotes || entry.competitorFiles.length > 0 ||
    entry.competitorUploadError ||
    errors?.competitorName || errors?.competitorProduct || errors?.competitorFiles || errors?.competitorNotes
  )

  useEffect(() => {
    if (shouldOpen && detailsRef.current) detailsRef.current.open = true
  }, [shouldOpen])

  return (
    <details ref={detailsRef} className="sm:col-span-2 lg:col-span-4 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-card)] p-2.5">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-sm font-medium text-[var(--color-text-main)]">
        <span>Competitor Details</span>
        <ChevronDown className="h-4 w-4 shrink-0 transition-transform" />
      </summary>
      <div className="mt-2 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-x-3 gap-y-2.5">
        <Field label="Competitor Name" error={errors?.competitorName}>
          <Input name={`coreEntries.${entry.id}.competitorName`} placeholder="e.g. Acme Nutraceuticals, BioGenix" defaultValue={entry.competitorName} />
        </Field>
        <Field label="Competitor Product" error={errors?.competitorProduct}>
          <Input name={`coreEntries.${entry.id}.competitorProduct`} placeholder="e.g. Vitamin C 1000mg, Ashwagandha Extract" defaultValue={entry.competitorProduct} />
        </Field>
        <div className="sm:col-span-2 lg:col-span-2">
          <Field label="Competitor Details (File Upload)" error={errors?.competitorFiles}>
            <AiUpload
              files={entry.competitorFiles}
              uploading={false}
              onFilesSelected={onFilesSelected}
              onRemove={onFileRemove}
            />
            {entry.competitorUploadError && <p className="text-xs text-[var(--color-danger)]">{entry.competitorUploadError}</p>}
            <input type="hidden" name={`coreEntries.${entry.id}.competitorFileIds`} value={entry.competitorFiles.map((f) => f.fileId).filter(Boolean).join(',')} />
          </Field>
        </div>
        <div className="sm:col-span-2 lg:col-span-4">
          <Field label="Competitor Notes" error={errors?.competitorNotes}>
            <textarea name={`coreEntries.${entry.id}.competitorNotes`} rows={2} className={textareaClass} placeholder="Pricing, strengths, weaknesses, market positioning, key differentiators..." defaultValue={entry.competitorNotes} />
          </Field>
        </div>
      </div>
    </details>
  )
}

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <label className="block space-y-1">
        <span className="text-xs text-[var(--color-text-muted)]">{label}</span>
        {children}
      </label>
      {error && <p className="text-xs text-[var(--color-danger)]">{error}</p>}
    </div>
  )
}
