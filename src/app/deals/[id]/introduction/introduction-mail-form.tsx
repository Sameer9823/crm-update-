'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Plus, X, Paperclip, Send, Save, X as XIcon } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { CompanySelect } from '@/components/crm/company-select'
import { ContactSelect } from '@/components/crm/contact-select'
import { RichTextEditor } from '@/components/ui/rich-text-editor'
import { FileUpload } from '@/components/ui/file-upload'
import type { DealDetail } from '@/services/deal.service'

interface IntroductionMailFormProps {
  deal: any
  contacts: { id: string; name: string; email: string; companyId: string | null }[]
  companies: { id: string; name: string }[]
  dealCompanyId: string | null
  dealCompanyName: string
}

export function IntroductionMailForm({ deal, contacts, companies, dealCompanyId, dealCompanyName }: IntroductionMailFormProps) {
  const router = useRouter()
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isSavingDraft, setIsSavingDraft] = useState(false)

  // Use deal's direct contact fields (from deal creation form)
  // These are stored on the deal row: contactPerson, email, phone, designation
  const dealContactName = deal.contactPerson ?? ''
  const dealContactEmail = deal.contactEmail ?? deal.email ?? ''
  const dealContactPhone = deal.phone ?? ''
  const dealContactDesignation = deal.designation ?? ''

  // Also try to find matching contact in contacts table for dropdown selection
  const matchedContact = contacts.find(c => c.email?.toLowerCase() === dealContactEmail.toLowerCase())

  // Form state - pre-populate from deal data
  // customerName is used for CompanySelect (expects company name)
  // customerCompanyId is used for ContactSelect filtering (expects company ID)
  const [customerName, setCustomerName] = useState(dealCompanyName ?? deal.company ?? '')
  const [customerCompanyId, setCustomerCompanyId] = useState(dealCompanyId ?? '')
  const [opportunityName] = useState(deal.name)
  // Use deal's contact email as default, fallback to matched contact email
  const [contactId, setContactId] = useState(dealContactEmail || (matchedContact?.email ?? ''))
  const [toContacts, setToContacts] = useState<string[]>(dealContactEmail ? [dealContactEmail] : (matchedContact?.email ? [matchedContact.email] : []))
  const [ccContacts, setCcContacts] = useState<string[]>([])
  const [comments, setComments] = useState('')
  const [emailContent, setEmailContent] = useState('')
  const [attachments, setAttachments] = useState<File[]>([])
  const [existingAttachments, setExistingAttachments] = useState<any[]>([])

  const BRAND_GENERIC_MAP: Record<string, string> = {
  'CafRelExAct™': 'Caffeine',
  'AsparExAct™': 'Aspartame',
  'NacExAct™ 85%': 'N-Acetyl L-Cystine',
  'AlphaExAct™ 75%': 'Alpha-Lipoic Acid',
}

const [genericNames, setGenericNames] = useState<Record<string, string>>(() => {
  const initial: Record<string, string> = {}
  const all = [
    ...(Array.isArray(deal.productsDiscussed) ? deal.productsDiscussed : []),
    ...(Array.isArray(deal.customProductNames) ? deal.customProductNames : []),
  ].filter((p: string) => p && p.trim() && p.trim().toLowerCase() !== 'other')
  const saved = (deal.genericNames as Record<string, string>) ?? {}
  all.forEach((p: string) => {
    const key = p.trim()
    initial[key] = BRAND_GENERIC_MAP[key] || saved[key] || ''
  })
  return initial
})

// Build product list from deal.productsDiscussed and customProductNames, not deal.items
const allProducts = [
  ...(Array.isArray(deal.productsDiscussed) ? deal.productsDiscussed : []),
  ...(Array.isArray(deal.customProductNames) ? deal.customProductNames : []),
].filter((p: string) => p && p.trim() && p.trim().toLowerCase() !== 'other')

const productsWithGeneric = allProducts.map((p: string) => ({
  product: p.trim(),
  genericName: genericNames[p.trim()] || '',
}))

const coreEntries = deal.items ?? []
  const competitorFiles = deal.competitorFiles ?? []

  // Update customerCompanyId when customerName changes (find matching company)
  useEffect(() => {
    if (customerName) {
      const company = companies.find(c => c.name.toLowerCase() === customerName.toLowerCase())
      if (company) {
        setCustomerCompanyId(company.id)
      }
    } else {
      setCustomerCompanyId('')
    }
  }, [customerName, companies])

  // Load email template on mount
  useEffect(() => {
    const template = `Dear {{ContactName}},

Thank you for your interest in our products. {{SalespersonName}} from {{OrganizationName}} is introducing our product range to {{CustomerName}}.

Opportunity: {{OpportunityName}}
Product of Interest: {{ProductName}}

We would welcome the opportunity to discuss how our products can meet your requirements. Please feel free to reach out with any questions.

Best regards,
{{SalespersonName}}
{{OrganizationName}}`

    setEmailContent(template)
  }, [])

  // Replace placeholders in email content
  const renderEmailContent = (content: string) => {
    return content
      .replace(/{{CustomerName}}/g, deal.company ?? '')
      .replace(/{{ContactName}}/g, dealContactName || (deal.contact ?? ''))
      .replace(/{{OpportunityName}}/g, deal.name)
      .replace(/{{ProductName}}/g, productsWithGeneric.map((p) => p.genericName ? `${p.product} (${p.genericName})` : p.product).join(', ') ?? '')
      .replace(/{{SalespersonName}}/g, deal.owner?.name ?? '')
      .replace(/{{OrganizationName}}/g, 'Kawman ExAct')
  }

  const handleToContactSelect = (email: string) => {
    setToContacts(prev => [...new Set([...prev, email])])
  }

  const handleRemoveToContact = (email: string) => {
    setToContacts(prev => prev.filter(e => e !== email))
  }

  const handleCcContactSelect = (email: string) => {
    setCcContacts(prev => [...new Set([...prev, email])])
  }

  const handleRemoveCcContact = (email: string) => {
    setCcContacts(prev => prev.filter(e => e !== email))
  }

  const handleFileUpload = (files: File[]) => {
    setAttachments(prev => [...prev, ...files])
  }

  const handleRemoveAttachment = (index: number) => {
    setAttachments(prev => prev.filter((_, i) => i !== index))
  }

  const handleRemoveExistingAttachment = (id: string) => {
    setExistingAttachments(prev => prev.filter(a => a.id !== id))
  }

  const validateForm = () => {
    if (!customerName) {
      toast.error('Please select a customer')
      return false
    }
    // Filter valid emails
    const validToContacts = toContacts.filter(email => email && email.includes('@'))
    if (validToContacts.length === 0) {
      toast.error('At least one valid recipient email is required')
      return false
    }
    if (!emailContent.trim()) {
      toast.error('Email content is required')
      return false
    }
    return true
  }

  const handleSubmit = async (isDraft = false) => {
    if (!validateForm()) return

    const validToContacts = toContacts.filter(email => email && email.includes('@'))
    const validCcContacts = ccContacts.filter(email => email && email.includes('@'))

    setIsSubmitting(true)
    try {
      // Upload new attachments first
      let uploadedDocIds: string[] = []
      if (attachments.length > 0) {
        const formData = new FormData()
        formData.append('kind', 'DOCUMENT')
        attachments.forEach(file => formData.append('files', file))
        
        const uploadResponse = await fetch(`/api/deals/${deal.id}/documents`, {
          method: 'POST',
          body: formData,
        })
        
        const uploadData = await uploadResponse.json()
        if (!uploadResponse.ok) {
          throw new Error(uploadData.error || 'Failed to upload attachments')
        }
        uploadedDocIds = uploadData.documents?.map((d: any) => d.id) ?? []
      }

      // Combine existing and newly uploaded document IDs
      const allDocumentIds = [...existingAttachments.map(a => a.id), ...uploadedDocIds]

      const response = await fetch(`/api/deals/${deal.id}/introduction-mail`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: validToContacts,
          cc: validCcContacts,
           comments: comments,
           documentIds: allDocumentIds,
           genericNames: genericNames,
         }),
      })

      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Failed to send email')

      toast.success(isDraft ? 'Draft saved successfully' : 'Introduction mail sent successfully')
      router.push(`/deals/${deal.id}`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to send email')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleSaveDraft = async () => {
    if (!validateForm()) return

    setIsSavingDraft(true)
    try {
      // For now, just show success - in production, save to a drafts table
      toast.success('Draft saved successfully')
    } catch (error) {
      toast.error('Failed to save draft')
    } finally {
      setIsSavingDraft(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Deal Details — same info as new deal stage */}
      <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)]">
        <div className="p-5 border-b border-[var(--color-border)]">
          <h3 className="text-sm font-medium text-[var(--color-text-main)]">Deal Details</h3>
        </div>
        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label className="text-sm text-[var(--color-text-muted)]">Company Name</Label>
              <p className="text-sm text-[var(--color-text-main)]">{deal.company || dealCompanyName || '—'}</p>
            </div>
            <div className="space-y-1.5">
              <Label className="text-sm text-[var(--color-text-muted)]">Location</Label>
              <p className="text-sm text-[var(--color-text-main)]">{deal.city || '—'}</p>
            </div>
            <div className="space-y-1.5">
              <Label className="text-sm text-[var(--color-text-muted)]">Stage</Label>
              <p className="text-sm text-[var(--color-text-main)]">{deal.stage || '—'}</p>
            </div>
            <div className="space-y-1.5">
              <Label className="text-sm text-[var(--color-text-muted)]">Expected Close Date</Label>
              <p className="text-sm text-[var(--color-text-main)]">{deal.expectedClose ? new Date(deal.expectedClose).toLocaleDateString('en-IN') : '—'}</p>
            </div>
            <div className="space-y-1.5">
              <Label className="text-sm text-[var(--color-text-muted)]">Source</Label>
              <p className="text-sm text-[var(--color-text-main)]">{deal.source || '—'}</p>
            </div>
          </div>

          {productsWithGeneric.length > 0 && (
            <>
              <div className="my-2 h-px bg-[var(--color-border)]"></div>
              <h4 className="text-xs font-medium text-[var(--color-text-muted)] uppercase tracking-wider mb-3">Products</h4>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[var(--color-border)]">
                      <th className="text-left py-2 px-3 text-[var(--color-text-muted)]">Product</th>
                      <th className="text-left py-2 px-3 text-[var(--color-text-muted)]">Generic Name</th>
                    </tr>
                  </thead>
                  <tbody>
                    {productsWithGeneric.map((p, i) => (
                      <tr key={i} className="border-b border-[var(--color-border)]">
                        <td className="py-2 px-3 text-[var(--color-text-main)]">{p.product}</td>
                        <td className="py-2 px-3">
                           <input
                             type="text"
                             placeholder="Enter generic name"
                             className={`w-full rounded border ${p.genericName ? 'border-[var(--color-border)]' : 'border-[var(--color-danger)]'} bg-[var(--color-bg-input)] px-2 py-1 text-sm text-[var(--color-text-main)]`}
                             value={genericNames[p.product] || ''}
                             onChange={(e) => {
                               setGenericNames(prev => ({ ...prev, [p.product]: e.target.value }))
                             }}
                           />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          {coreEntries.length > 0 && (
            <>
              <div className="my-2 h-px bg-[var(--color-border)]"></div>
              <h4 className="text-xs font-medium text-[var(--color-text-muted)] uppercase tracking-wider mb-3">Core Entries</h4>
              <div className="space-y-3">
                {coreEntries.map((entry: any, index: number) => (
                  <div key={entry.id || index} className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-hover)] p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-[var(--color-text-main)]">Entry #{index + 1}</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label className="text-[var(--color-text-muted)] text-xs">Deal / Lead Name</Label>
                        <p className="text-sm text-[var(--color-text-main)]">{entry.name || '—'}</p>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[var(--color-text-muted)] text-xs">Products Discussed</Label>
                        <p className="text-sm text-[var(--color-text-main)]">{Array.isArray(entry.productsDiscussed) ? entry.productsDiscussed.join(', ') : entry.productsDiscussed || '—'}</p>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[var(--color-text-muted)] text-xs">Generic Name</Label>
                        <p className="text-sm text-[var(--color-text-main)]">{entry.genericName || '—'}</p>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[var(--color-text-muted)] text-xs">Segment</Label>
                        <p className="text-sm text-[var(--color-text-main)]">{entry.segment || '—'}</p>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[var(--color-text-muted)] text-xs">Qty/YR</Label>
                        <p className="text-sm text-[var(--color-text-main)]">{entry.qtyYr || '—'}</p>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[var(--color-text-muted)] text-xs">UOM</Label>
                        <p className="text-sm text-[var(--color-text-main)]">{entry.uom || '—'}</p>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[var(--color-text-muted)] text-xs">Price/Qty (₹)</Label>
                        <p className="text-sm text-[var(--color-text-main)]">{entry.pricePerQty || '—'}</p>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[var(--color-text-muted)] text-xs">Amount (₹)</Label>
                        <p className="text-sm text-[var(--color-text-main)]">{entry.amount || '—'}</p>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[var(--color-text-muted)] text-xs">Priority</Label>
                        <p className="text-sm text-[var(--color-text-main)]">{entry.priority || '—'}</p>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[var(--color-text-muted)] text-xs">Project Type</Label>
                        <p className="text-sm text-[var(--color-text-main)]">{entry.projectType || '—'}</p>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[var(--color-text-muted)] text-xs">Application</Label>
                        <p className="text-sm text-[var(--color-text-main)]">{entry.application || '—'}</p>
                      </div>
                      <div className="space-y-1 sm:col-span-2">
                        <Label className="text-[var(--color-text-muted)] text-xs">Comments</Label>
                        <p className="text-sm text-[var(--color-text-main)]">{entry.comments || '—'}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {deal.competitorName || deal.competitorProduct || deal.competitorNotes && (
            <>
              <div className="my-2 h-px bg-[var(--color-border)]"></div>
              <h4 className="text-xs font-medium text-[var(--color-text-muted)] uppercase tracking-wider mb-3">Competitor Details</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label className="text-[var(--color-text-muted)] text-xs">Competitor Name</Label>
                  <p className="text-sm text-[var(--color-text-main)]">{deal.competitorName || '—'}</p>
                </div>
                <div className="space-y-1">
                  <Label className="text-[var(--color-text-muted)] text-xs">Competitor Product</Label>
                  <p className="text-sm text-[var(--color-text-main)]">{deal.competitorProduct || '—'}</p>
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label className="text-[var(--color-text-muted)] text-xs">Notes</Label>
                  <p className="text-sm text-[var(--color-text-main)]">{deal.competitorNotes || '—'}</p>
                </div>
                {competitorFiles.length > 0 && (
                  <div className="space-y-1 sm:col-span-2">
                    <Label className="text-[var(--color-text-muted)] text-xs">Attached Files</Label>
                    <ul className="text-sm text-[var(--color-text-main)] space-y-1">
                      {competitorFiles.map((f: any, i: number) => (
                        <li key={f.id || i}>{f.name || `File ${i + 1}`}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </Card>

      {/* Customer and Opportunity Details */}
      <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)]">
        <div className="p-5 border-b border-[var(--color-border)]">
          <h3 className="text-sm font-medium text-[var(--color-text-main)]">Customer and Opportunity Details</h3>
        </div>
        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label className="text-sm text-[var(--color-text-muted)]">Customer Name <span className="text-[var(--color-danger)]">*</span></Label>
              <CompanySelect
                companies={companies}
                defaultValue={customerName}
                placeholder="Select customer"
                onChange={setCustomerName}
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-sm text-[var(--color-text-muted)]">Opportunity Name <span className="text-[var(--color-danger)]">*</span></Label>
              <Input value={opportunityName} readOnly className="bg-[var(--color-bg-hover)]" />
            </div>

            <div className="space-y-1.5">
              <Label className="text-sm text-[var(--color-text-muted)]">Contact Name <span className="text-[var(--color-danger)]">*</span></Label>
              {/* Display deal's direct contact info (from deal creation form) */}
              {dealContactName && (
                <div className="mb-2 p-3 bg-[var(--color-bg-hover)] rounded-lg border border-[var(--color-border)]">
                  <p className="text-sm font-medium text-[var(--color-text-main)]">{dealContactName}</p>
                  {dealContactDesignation && (
                    <p className="text-xs text-[var(--color-text-muted)]">{dealContactDesignation}</p>
                  )}
                  {dealContactEmail && (
                    <p className="text-xs text-[var(--color-primary)]">{dealContactEmail}</p>
                  )}
                  {dealContactPhone && (
                    <p className="text-xs text-[var(--color-text-muted)]">{dealContactPhone}</p>
                  )}
                </div>
              )}
              <ContactSelect
                contacts={contacts}
                companyId={customerCompanyId}
                defaultValue={contactId}
                placeholder="Select contact from directory (optional)"
                onChange={setContactId}
                onContactSelect={(contact) => handleToContactSelect(contact.email)}
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-sm text-[var(--color-text-muted)]">Comments (Optional)</Label>
              <Textarea
                value={comments}
                onChange={e => setComments(e.target.value)}
                rows={3}
                placeholder="Additional notes for the introduction..."
              />
            </div>
          </div>
        </div>
      </Card>

      {/* Email Configuration */}
      <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)]">
        <div className="p-5 border-b border-[var(--color-border)]">
          <h3 className="text-sm font-medium text-[var(--color-text-main)]">Email Configuration</h3>
        </div>
        <div className="p-5 space-y-4">
          <div className="space-y-1.5">
            <Label className="text-sm text-[var(--color-text-muted)]">Mail To <span className="text-[var(--color-danger)]">*</span></Label>
            <ContactSelect
              contacts={contacts}
              companyId={customerCompanyId}
              defaultValue={toContacts[0]}
              placeholder="Select primary contact"
              onChange={handleToContactSelect}
            />
            <div className="flex flex-wrap gap-2 mt-2">
              {toContacts.map((email, index) => (
                <Badge key={email} variant="secondary" className="gap-1">
                  {email}
                  <button
                    type="button"
                    onClick={() => handleRemoveToContact(email)}
                    className="ml-1 hover:text-[var(--color-danger)]"
                  >
                    <XIcon className="h-3 w-3" />
                  </button>
                </Badge>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-sm text-[var(--color-text-muted)]">Mail CC (Optional)</Label>
            <ContactSelect
              contacts={contacts}
              companyId={customerCompanyId}
              placeholder="Add CC recipients"
              onChange={handleCcContactSelect}
            />
            <div className="flex flex-wrap gap-2 mt-2">
              {ccContacts.map((email, index) => (
                <Badge key={email} variant="outline" className="gap-1">
                  {email}
                  <button
                    type="button"
                    onClick={() => handleRemoveCcContact(email)}
                    className="ml-1 hover:text-[var(--color-danger)]"
                  >
                    <XIcon className="h-3 w-3" />
                  </button>
                </Badge>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-sm text-[var(--color-text-muted)]">Mail Content <span className="text-[var(--color-danger)]">*</span></Label>
            <RichTextEditor
              value={emailContent}
              onChange={setEmailContent}
              placeholder="Compose your introduction email..."
            />
          </div>
        </div>
      </Card>

      {/* Product Documents and Attachments */}
      <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)]">
        <div className="p-5 border-b border-[var(--color-border)]">
          <h3 className="text-sm font-medium text-[var(--color-text-main)]">Product Documents and Attachments</h3>
        </div>
        <div className="p-5 space-y-4">
          <FileUpload
            onFilesChange={handleFileUpload}
            acceptedTypes={['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation']}
            maxFiles={10}
            maxSizeMB={25}
            onRemove={handleRemoveAttachment}
            files={attachments}
          />

          {existingAttachments.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-[var(--color-text-muted)]">Product Documents</p>
              <div className="space-y-1">
                {existingAttachments.map((attachment: any) => (
                  <div key={attachment.id} className="flex items-center justify-between p-2 bg-[var(--color-bg-hover)] rounded-lg">
                    <div className="flex items-center gap-2">
                      <Paperclip className="h-4 w-4 text-[var(--color-text-muted)]" />
                      <span className="text-sm text-[var(--color-text-main)]">{attachment.name}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveExistingAttachment(attachment.id)}
                      className="text-[var(--color-text-muted)] hover:text-[var(--color-danger)]"
                    >
                      <XIcon className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </Card>

      {/* Bottom Action Buttons */}
      <div className="flex justify-end gap-3">
        <Button variant="ghost" onClick={() => router.push(`/deals/${deal.id}`)}>
          <XIcon className="h-4 w-4 mr-2" /> Cancel
        </Button>
        <Button variant="outline" onClick={handleSaveDraft} disabled={isSavingDraft}>
          <Save className="h-4 w-4 mr-2" /> Save as Draft
        </Button>
        <Button onClick={() => handleSubmit(false)} disabled={isSubmitting || productsWithGeneric.some(p => !p.genericName)}>
          <Send className="h-4 w-4 mr-2" /> Send Introduction Mail
        </Button>
      </div>
    </div>
  )
}
