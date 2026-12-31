'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Paperclip, Send, X as XIcon } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { CompanySelect } from '@/components/crm/company-select'
import { ContactSelect } from '@/components/crm/contact-select'
import { RichTextEditor } from '@/components/ui/rich-text-editor'
import { FileUpload } from '@/components/ui/file-upload'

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

  // Use deal's direct contact fields (from deal creation form)
  // These are stored on the deal row: contactPerson, email, phone, designation
  const dealContactName = deal.contactPerson ?? ''
  const dealContactEmail = deal.contactEmail ?? deal.email ?? ''

  // Also try to find matching contact in contacts table for dropdown selection
  const matchedContact = contacts.find(c => c.email?.toLowerCase() === dealContactEmail.toLowerCase())

  // Form state - pre-populate from deal data
  // customerName is used for CompanySelect (expects company name)
  // customerCompanyId is used for ContactSelect filtering (expects company ID)
  const [customerName, setCustomerName] = useState(dealCompanyName ?? deal.company ?? '')
  const [customerCompanyId, setCustomerCompanyId] = useState(dealCompanyId ?? '')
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

  const handleSubmit = async () => {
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
           body: emailContent,
         }),
      })

      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Failed to send email')

      toast.success('Introduction mail sent successfully')
      router.push(`/deals/${deal.id}`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to send email')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-[var(--color-text-muted)]">
        {[deal.name, deal.company || dealCompanyName, dealContactName].filter(Boolean).join(' · ')}
      </p>

      <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)] p-3 space-y-3">
        <h3 className="text-sm font-semibold text-[var(--color-primary)]">Recipients</h3>
        {!dealCompanyName && (
          <div className="space-y-1 md:max-w-sm">
            <Label className="text-xs text-[var(--color-text-muted)]">Customer *</Label>
            <CompanySelect companies={companies} defaultValue={customerName} placeholder="Select customer" onChange={setCustomerName} />
          </div>
        )}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="space-y-1 min-w-0">
            <Label className="text-xs text-[var(--color-text-muted)]">To *</Label>
            <ContactSelect
              contacts={contacts}
              companyId={customerCompanyId}
              defaultValue={contactId}
              placeholder="Select contact"
              onChange={setContactId}
              onContactSelect={(contact) => handleToContactSelect(contact.email ?? '')}
            />
            <div className="flex flex-wrap gap-1.5">
              {toContacts.map((email) => (
                <Badge key={email} variant="secondary" className="gap-1">
                  {email}
                  <button type="button" aria-label={`Remove ${email}`} onClick={() => handleRemoveToContact(email)} className="ml-1 hover:text-[var(--color-danger)]">
                    <XIcon className="h-3 w-3" />
                  </button>
                </Badge>
              ))}
            </div>
          </div>
          <div className="space-y-1 min-w-0">
            <Label className="text-xs text-[var(--color-text-muted)]">CC (optional)</Label>
            <ContactSelect contacts={contacts} companyId={customerCompanyId} placeholder="Add CC" onChange={handleCcContactSelect} onContactSelect={(contact) => handleCcContactSelect(contact.email ?? '')} />
            <div className="flex flex-wrap gap-1.5">
              {ccContacts.map((email) => (
                <Badge key={email} variant="outline" className="gap-1">
                  {email}
                  <button type="button" aria-label={`Remove ${email}`} onClick={() => handleRemoveCcContact(email)} className="ml-1 hover:text-[var(--color-danger)]">
                    <XIcon className="h-3 w-3" />
                  </button>
                </Badge>
              ))}
            </div>
          </div>
        </div>
      </Card>

      {productsWithGeneric.length > 0 && (
        <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)] p-3 space-y-3">
          <h3 className="text-sm font-semibold text-[var(--color-primary)]">Products</h3>
          <div className="space-y-2">
            {productsWithGeneric.map((p) => (
              <div key={p.product} className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center">
                <span className="text-sm text-[var(--color-text-main)]">{p.product}</span>
                <input
                  type="text"
                  aria-label={`Generic name for ${p.product}`}
                  placeholder="Enter generic name"
                  className={`h-9 w-full rounded-md border ${p.genericName ? 'border-[var(--color-border)]' : 'border-[var(--color-danger)]'} bg-[var(--color-bg-input)] px-2 text-sm text-[var(--color-text-main)]`}
                  value={genericNames[p.product] || ''}
                  onChange={(e) => setGenericNames((prev) => ({ ...prev, [p.product]: e.target.value }))}
                />
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)] p-3 space-y-3">
        <h3 className="text-sm font-semibold text-[var(--color-primary)]">Message</h3>
        <RichTextEditor value={emailContent} onChange={setEmailContent} placeholder="Compose your introduction email..." />
        <div className="space-y-1">
          <Label className="text-xs text-[var(--color-text-muted)]">Note (optional)</Label>
          <input
            type="text"
            className="h-9 w-full rounded-md border border-[var(--color-border)] bg-[var(--color-bg-input)] px-2 text-sm text-[var(--color-text-main)]"
            value={comments}
            onChange={(e) => setComments(e.target.value)}
          />
        </div>
      </Card>

      <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)] p-3 space-y-3">
        <h3 className="text-sm font-semibold text-[var(--color-primary)]">Attachments</h3>
        <FileUpload
          onFilesChange={handleFileUpload}
          acceptedTypes={['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation']}
          maxFiles={10}
          maxSizeMB={25}
          onRemove={handleRemoveAttachment}
          files={attachments}
        />
        {existingAttachments.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {existingAttachments.map((attachment: any) => (
              <Badge key={attachment.id} variant="outline" className="gap-1">
                <Paperclip className="h-3 w-3" />
                {attachment.name}
                <button type="button" aria-label={`Remove ${attachment.name}`} onClick={() => handleRemoveExistingAttachment(attachment.id)}>
                  <XIcon className="h-3 w-3" />
                </button>
              </Badge>
            ))}
          </div>
        )}
      </Card>

      <div className="sticky bottom-0 z-10 flex justify-end gap-3 border-t border-[var(--color-border)] bg-[var(--color-bg-page)] py-2">
        <Button variant="ghost" onClick={() => router.push(`/deals/${deal.id}`)}>Cancel</Button>
        <Button onClick={handleSubmit} disabled={isSubmitting || productsWithGeneric.some((p) => !p.genericName)}>
          <Send className="h-4 w-4 mr-2" /> {isSubmitting ? 'Sending…' : 'Send Introduction Mail'}
        </Button>
      </div>
    </div>
  )
}
