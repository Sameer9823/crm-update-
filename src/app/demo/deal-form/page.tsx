'use client'

import { useState } from 'react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ProductDropdown } from '@/components/crm/product-dropdown'
import { SelectWithOther } from '@/components/crm/select-with-other'
import { NativeSelect } from '@/components/ui/select'
import { CompanySelect } from '@/components/crm/company-select'
import { AiUpload, type UploadedFileInfo } from '@/components/ai/ai-upload'

const STAGES = ['NEW', 'INTRODUCTION', 'PROJECT_OPPORTUNITY', 'REQUESTED', 'IN_PROCESS', 'APPROVED', 'WON', 'LOST', 'REJECTED']
const UOM_OPTIONS = ['kg', 'g', 'L', 'ml', 'pcs', 'm', 'cm', 'mm', 'sqft', 'sqm', 'ton', 'Other'] as const
const PROJECT_TYPE_OPTIONS = ['New Construction', 'Renovation', 'Maintenance', 'Expansion', 'Retrofit', 'Greenfield', 'Brownfield', 'Other'] as const
const PURPOSE_OPTIONS = ['Procurement', 'R&D', 'Production', 'Quality Control', 'Testing', 'Manufacturing', 'Supply Chain', 'Other'] as const
const LOCATION_OPTIONS = ['Chennai', 'Mumbai', 'Other'] as const
const APPLICATION_OPTIONS = [
  'Nutraceutical',
  'Pharmaceutical',
  'Cosmetics',
  'Softgel Capsules',
  'Liquid Fill-Capsules',
  'Hardshell Capsules',
  'Powder',
  'Tablet / DT/ET',
  'Liquid Shots',
  'Beverage (powders W/N)',
  'Ready-to-Drink (RTD)',
  'Gummies',
  'Nutritional Bars',
  'Other',
] as const
const SOURCE_OPTIONS = ['Website', 'Referral', 'Cold Call', 'Email Campaign', 'Event', 'Social Media', 'Other']
const SEGMENTS = ['PHARMA', 'NUTRACEUTICAL', 'FOOD', 'COSMETICS', 'ANIMAL_FEED', 'OTHER'] as const
const SEGMENT_LABEL: Record<string, string> = {
  PHARMA: 'Pharma',
  NUTRACEUTICAL: 'Nutraceutical',
  FOOD: 'Food & Beverage',
  COSMETICS: 'Cosmetics',
  ANIMAL_FEED: 'Animal Feed',
  OTHER: 'Other',
}
const LOA_STATUS_OPTIONS = ['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'EXPIRED']

const inputClass = 'h-9 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500'
const textareaClass = 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500'
const optionClass = 'bg-white text-gray-900'

const mockCompanies = [
  { id: '1', name: 'Acme Nutraceuticals Pvt. Ltd.' },
  { id: '2', name: 'BioGenix Pharmaceuticals' },
  { id: '3', name: 'HealthFirst Cosmetics Ltd.' },
  { id: '4', name: 'GreenLeaf Nutraceuticals' },
  { id: '5', name: 'VitaScience Industries' },
]

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label className="block space-y-1.5">
        <span className="text-sm text-gray-500">{label}</span>
        {children}
      </label>
      {error && <p className="text-xs text-red-500">{error}</p>}
    </div>
  )
}

export default function DemoDealFormPage() {
  const [coreEntries, setCoreEntries] = useState([
    { id: '1', productsDiscussed: [], customProductNames: [], segment: '', qtyYr: '', uom: '', customUom: '', pricePerQty: '', projectType: '', customProjectType: '', purposeOfProject: '', customPurpose: '', application: '', customApplication: '', comments: '', amount: '' }
  ])
  const [contacts, setContacts] = useState([
    { id: '1', contactName: '', designation: '', department: '', email: '', phone: '' }
  ])
  const [competitorFiles, setCompetitorFiles] = useState<UploadedFileInfo[]>([])

  return (
    <div className="min-h-screen bg-gray-50 py-8">
      <div className="max-w-6xl mx-auto px-4 space-y-6">
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-gray-900">New Deal Form (Demo)</h1>
          <p className="text-gray-500 mt-2">Complete form with all sections - Pipeline, Core (multi-entry), Contacts, Competitor, Tracking</p>
        </div>

        <form className="space-y-6" onSubmit={e => e.preventDefault()}>
          {/* Pipeline */}
          <Card className="bg-white border-gray-200 p-5 space-y-4">
            <h2 className="text-sm font-medium text-gray-900">Pipeline</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Stage">
                <select className={inputClass}>
                  {STAGES.map(s => <option key={s} value={s} className={optionClass}>{s === 'APPROACH_ANALYSE' ? 'APPROACH & ANALYSE' : s}</option>)}
                </select>
              </Field>
              <Field label="Company">
                <CompanySelect companies={mockCompanies} />
              </Field>
              <Field label="Source">
                <NativeSelect defaultValue="Website" placeholder="Select source">
                  {SOURCE_OPTIONS.map(s => <option key={s} value={s} className={optionClass}>{s}</option>)}
                </NativeSelect>
              </Field>
              <Field label="Location of Company">
                <SelectWithOther name="companyLocation" options={LOCATION_OPTIONS} placeholder="Select or type location" />
              </Field>
              <Field label="Expected close date">
                <Input type="date" className={inputClass} />
              </Field>
            </div>
          </Card>

          {/* Core */}
          <Card className="bg-white border-gray-200 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-medium text-gray-900">Core</h2>
              <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={() => setCoreEntries(prev => [...prev, { id: Date.now().toString(), productsDiscussed: [], customProductNames: [], segment: '', qtyYr: '', uom: '', customUom: '', pricePerQty: '', projectType: '', customProjectType: '', purposeOfProject: '', customPurpose: '', application: '', customApplication: '', comments: '', amount: '' }])}>
                <span className="h-3.5 w-3.5">+</span> Add More
              </Button>
            </div>
            {coreEntries.map((entry, index) => (
              <div key={entry.id} className="rounded-lg border border-gray-200 bg-gray-50 p-4 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-gray-900">Entry #{index + 1}</span>
                  {coreEntries.length > 1 && (
                    <Button type="button" variant="ghost" size="icon" className="h-6 w-6 text-red-500 hover:text-red-600" onClick={() => setCoreEntries(prev => prev.filter(c => c.id !== entry.id))}>
                      <span className="h-3.5 w-3.5">🗑</span>
                    </Button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2 space-y-1.5">
                    <ProductDropdown
                      name={`coreEntries.${entry.id}.productsDiscussed`}
                      defaultValue={[]}
                      defaultCustomProductNames={[]}
                      label="Lead / Deal *"
                      required
                      placeholder="Select products..."
                    />
                  </div>
                  <Field label="Segment">
                    <select className={inputClass}>
                      <option value="" className={optionClass}>Select segment</option>
                      {SEGMENTS.map(s => <option key={s} value={s} className={optionClass}>{SEGMENT_LABEL[s]}</option>)}
                    </select>
                  </Field>
                  <Field label="Qty/YR">
                    <Input type="number" step="0.01" min="0" placeholder="1000" />
                  </Field>
                  <Field label="UOM">
                    <SelectWithOther name="uom" options={UOM_OPTIONS} placeholder="Select UOM" />
                  </Field>
                  <Field label="Price/Qty (₹)">
                    <Input type="number" step="0.01" min="0" placeholder="500" />
                  </Field>
                  <Field label="Project Type">
                    <SelectWithOther name="projectType" options={PROJECT_TYPE_OPTIONS} placeholder="Select Project Type" />
                  </Field>
                  <Field label="Purpose of Project">
                    <SelectWithOther name="purposeOfProject" options={PURPOSE_OPTIONS} placeholder="Select Purpose" />
                  </Field>
                  <Field label="Application">
                    <SelectWithOther name="application" options={APPLICATION_OPTIONS} placeholder="Select Application" />
                  </Field>
                  <div className="sm:col-span-2">
                    <Field label="Comments">
                      <textarea rows={3} className={textareaClass} placeholder="Additional comments..." />
                    </Field>
                  </div>
                  <Field label="Amount (₹)">
                    <Input type="number" step="0.01" min="0" placeholder="100000" />
                  </Field>
                </div>
              </div>
            ))}
          </Card>

          {/* Contacts */}
          <Card className="bg-white border-gray-200 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-medium text-gray-900">Contacts</h2>
              <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={() => setContacts(prev => [...prev, { id: Date.now().toString(), contactName: '', designation: '', department: '', email: '', phone: '' }])}>
                <span className="h-3.5 w-3.5">+</span> Add contact
              </Button>
            </div>
            {contacts.map((contact, index) => (
              <div key={contact.id} className="rounded-lg border border-gray-200 bg-gray-50 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-gray-900">Contact #{index + 1}</span>
                  {contacts.length > 1 && (
                    <Button type="button" variant="ghost" size="icon" className="h-6 w-6 text-red-500 hover:text-red-600" onClick={() => setContacts(prev => prev.filter(c => c.id !== contact.id))}>
                      <span className="h-3.5 w-3.5">🗑</span>
                    </Button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field label="Contact person *">
                    <Input placeholder="Jane Doe" required />
                  </Field>
                  <Field label="Designation">
                    <Input placeholder="Purchase Manager" />
                  </Field>
                  <Field label="Department">
                    <Input placeholder="Procurement, R&D, Sales" />
                  </Field>
                  <Field label="Email">
                    <Input type="email" placeholder="jane@acme.com" />
                  </Field>
                  <Field label="Phone">
                    <Input placeholder="+91 98765 43210" />
                  </Field>
                </div>
              </div>
            ))}
          </Card>

          {/* Competitor */}
          <Card className="bg-white border-gray-200 p-5 space-y-4">
            <h2 className="text-sm font-medium text-gray-900">Competitor</h2>
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Competitor Name">
                  <Input placeholder="e.g. Acme Nutraceuticals, BioGenix" />
                </Field>
                <Field label="Competitor Product">
                  <Input placeholder="e.g. Vitamin C 1000mg, Ashwagandha Extract" />
                </Field>
              </div>
              <div className="space-y-1.5">
                <Field label="Competitor Details (File Upload)">
                    <AiUpload
                      files={competitorFiles}
                      uploading={false}
                      disabled={false}
                      onFilesSelected={(files) => {
                        const incoming: UploadedFileInfo[] = Array.from(files).map((f) => ({
                          name: f.name,
                          mimeType: f.type,
                          size: f.size,
                          kind: f.type.includes('pdf') ? 'pdf' : f.type.includes('image') ? 'image' : 'sheet',
                          snippet: '',
                          truncated: false,
                          url: URL.createObjectURL(f),
                          totalRows: f.type.includes('sheet') ? 10 : undefined,
                        }))
                        setCompetitorFiles(prev => [...prev, ...incoming].slice(0, 3))
                      }}
                      onRemove={(idx) => setCompetitorFiles(prev => prev.filter((_, i) => i !== idx))}
                    />
                </Field>
              </div>
              <div className="space-y-1.5">
                <Field label="Competitor Notes">
                  <textarea rows={3} className={textareaClass} placeholder="Pricing, strengths, weaknesses, market positioning, key differentiators..." />
                </Field>
              </div>
            </div>
          </Card>

          {/* Tracking */}
          <Card className="bg-white border-gray-200 p-5 space-y-4">
            <h2 className="text-sm font-medium text-gray-900">Tracking</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <Field label="Remark">
                  <textarea rows={2} className={textareaClass} placeholder="Contact No.: 9326886243" />
                </Field>
              </div>
              <Field label="Next Follow-up">
                <Input type="date" className={inputClass} />
              </Field>
              <Field label="LOA Status">
                <NativeSelect placeholder="Select LOA status">
                  {LOA_STATUS_OPTIONS.map(l => <option key={l} value={l} className={optionClass}>{l}</option>)}
                </NativeSelect>
              </Field>
            </div>
          </Card>

          {/* Submit */}
          <div className="flex justify-end pt-4">
            <Button type="button" className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors">
              Create deal (Demo)
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}