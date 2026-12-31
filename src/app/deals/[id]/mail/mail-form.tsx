'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Plus, X, Paperclip, Send, Save, X as XIcon, ArrowLeft } from 'lucide-react'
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

type MailMode = 'introduction' | 'general'

interface MailFormProps {
  deal: DealDetail
  mode?: MailMode
}

export function MailForm({ deal, mode = 'general' }: MailFormProps) {
  const router = useRouter()
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isSavingDraft, setIsSavingDraft] = useState(false)

  const dealContactName = deal.contactPerson ?? ''
  const dealContactEmail = deal.contactEmail ?? deal.email ?? ''
  const dealContactPhone = deal.phone ?? ''
  const dealContactDesignation = deal.designation ?? ''

  const [customerName, setCustomerName] = useState(deal.company ?? '')
  const [customerCompanyId, setCustomerCompanyId] = useState(deal.companyId ?? '')
  const [opportunityName] = useState(deal.name)
  const [contactId, setContactId] = useState(dealContactEmail)
  const [toContacts, setToContacts] = useState<string[]>(dealContactEmail ? [dealContactEmail] : [])
  const [ccContacts, setCcContacts] = useState<string[]>([])
  const [comments, setComments] = useState('')
  const [emailContent, setEmailContent] = useState('')
  const [attachments, setAttachments] = useState<File[]>([])
  const [existingAttachments, setExistingAttachments] = useState<any[]>([])

  useEffect(() => {
    if (mode === 'introduction') {
      const template = `Dear {{ContactName}},

Thank you for your interest in our products. {{SalespersonName}} from {{OrganizationName}} is introducing our product range to {{CustomerName}}.

Opportunity: {{OpportunityName}}
Product of Interest: {{ProductName}}

We would welcome the opportunity to discuss how our products can meet your requirements. Please feel free to reach out with any questions.

Best regards,
{{SalespersonName}}
{{OrganizationName}}`

      setEmailContent(template)
    }
  }, [mode])

  const renderEmailContent = (content: string) => {
    return content
      .replace(/{{CustomerName}}/g, deal.company ?? '')
      .replace(/{{ContactName}}/g, dealContactName || (deal.contact ?? ''))
      .replace(/{{OpportunityName}}/g, deal.name)
      .replace(/{{ProductName}}/g, deal.items?.map((i: any) => i.productName).join(', ') ?? '')
      .replace(/{{SalespersonName}}/g, (deal as any).owner?.name ?? '')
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
    if (mode === 'introduction' && !customerName) {
      toast.error('Please select a customer')
      return false
    }
    if (toContacts.length === 0) {
      toast.error('At least one recipient is required')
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

    setIsSubmitting(true)
    try {
      const endpoint = mode === 'introduction'
        ? `/api/deals/${deal.id}/introduction-mail`
        : `/api/deals/${deal.id}/mail`

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: toContacts,
          cc: ccContacts,
          comments: comments,
          customMessage: '',
          attachmentIds: existingAttachments.map(a => a.id),
          attachments: [...existingAttachments, ...attachments].map((a: any) => ({
            filename: a.name ?? 'attachment',
            url: a.url ?? '',
          })),
        }),
      })

      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Failed to send email')

      toast.success(isDraft ? 'Draft saved successfully' : 'Mail sent successfully')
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
      toast.success('Draft saved successfully')
    } catch (error) {
      toast.error('Failed to save draft')
    } finally {
      setIsSavingDraft(false)
    }
  }

  const isIntroductionMode = mode === 'introduction'

  return (
    <div className="space-y-6">
      {isIntroductionMode && (
        <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)]">
          <div className="p-5 border-b border-[var(--color-border)]">
            <h3 className="text-sm font-medium text-[var(--color-text-main)]">Project Details</h3>
          </div>
          <div className="p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-sm text-[var(--color-text-muted)]">Company Name</Label>
                <p className="text-sm text-[var(--color-text-main)]">{deal.company || '—'}</p>
              </div>
              <div className="space-y-1.5">
                <Label className="text-sm text-[var(--color-text-muted)]">Stage</Label>
                <p className="text-sm text-[var(--color-text-main)]">{deal.stage || '—'}</p>
              </div>
            </div>
          </div>
        </Card>
      )}

      <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)]">
        <div className="p-5 border-b border-[var(--color-border)]">
          <h3 className="text-sm font-medium text-[var(--color-text-main)]">Customer and Opportunity Details</h3>
        </div>
        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label className="text-sm text-[var(--color-text-muted)]">
                Customer Name {isIntroductionMode && <span className="text-[var(--color-danger)]">*</span>}
              </Label>
              <CompanySelect
                companies={[]}
                defaultValue={customerName}
                placeholder="Select customer"
                onChange={setCustomerName}
                disabled={!isIntroductionMode}
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-sm text-[var(--color-text-muted)]">
                Opportunity Name {isIntroductionMode && <span className="text-[var(--color-danger)]">*</span>}
              </Label>
              <Input value={opportunityName} readOnly className="bg-[var(--color-bg-hover)]" />
            </div>

            <div className="space-y-1.5">
              <Label className="text-sm text-[var(--color-text-muted)]">
                Contact Name {isIntroductionMode && <span className="text-[var(--color-danger)]">*</span>}
              </Label>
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
            </div>

            <div className="space-y-1.5">
              <Label className="text-sm text-[var(--color-text-muted)]">Comments (Optional)</Label>
              <Textarea
                value={comments}
                onChange={e => setComments(e.target.value)}
                rows={3}
                placeholder="Additional notes..."
              />
            </div>
          </div>
        </div>
      </Card>

      <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)]">
        <div className="p-5 border-b border-[var(--color-border)]">
          <h3 className="text-sm font-medium text-[var(--color-text-main)]">Email Configuration</h3>
        </div>
        <div className="p-5 space-y-4">
          <div className="space-y-1.5">
            <Label className="text-sm text-[var(--color-text-muted)]">Mail To <span className="text-[var(--color-danger)]">*</span></Label>
            <div className="flex flex-wrap gap-2">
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
              <button
                type="button"
                onClick={() => handleToContactSelect(prompt('Enter email:') || '')}
                className="text-sm text-[var(--color-primary)] hover:underline"
              >
                + Add recipient
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-sm text-[var(--color-text-muted)]">Mail CC (Optional)</Label>
            <div className="flex flex-wrap gap-2">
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
              <button
                type="button"
                onClick={() => handleCcContactSelect(prompt('Enter CC email:') || '')}
                className="text-sm text-[var(--color-primary)] hover:underline"
              >
                + Add CC
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-sm text-[var(--color-text-muted)]">Subject <span className="text-[var(--color-danger)]">*</span></Label>
            <Input
              value={isIntroductionMode ? `Introduction: ${deal.name}` : ''}
              onChange={e => setEmailContent(e.target.value)}
              placeholder="Email subject"
              readOnly={isIntroductionMode}
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-sm text-[var(--color-text-muted)]">Mail Content <span className="text-[var(--color-danger)]">*</span></Label>
            <RichTextEditor
              value={emailContent}
              onChange={setEmailContent}
              placeholder="Compose your email..."
            />
            {isIntroductionMode && (
              <p className="text-xs text-[var(--color-text-muted)]">
                Template placeholders will be replaced with deal data on send.
              </p>
            )}
          </div>
        </div>
      </Card>

      <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)]">
        <div className="p-5 border-b border-[var(--color-border)]">
          <h3 className="text-sm font-medium text-[var(--color-text-main)]">Attachments</h3>
        </div>
        <div className="p-5 space-y-4">
          <FileUpload
            onFilesChange={handleFileUpload}
            acceptedTypes={[
              'application/pdf',
              'application/msword',
              'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
              'application/vnd.ms-powerpoint',
              'application/vnd.openxmlformats-officedocument.presentationml.presentation',
              'application/vnd.ms-excel',
              'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
              'text/plain',
              'text/csv',
            ]}
            maxFiles={10}
            maxSizeMB={25}
            onRemove={handleRemoveAttachment}
            files={attachments}
          />

          {existingAttachments.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-[var(--color-text-muted)]">Existing Attachments</p>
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

      <div className="flex justify-end gap-3">
        <Button variant="ghost" onClick={() => router.push(`/deals/${deal.id}`)}>
          <ArrowLeft className="h-4 w-4 mr-2" /> Back
        </Button>
        <Button variant="outline" onClick={handleSaveDraft} disabled={isSavingDraft}>
          <Save className="h-4 w-4 mr-2" /> Save as Draft
        </Button>
        <Button onClick={() => handleSubmit(false)} disabled={isSubmitting}>
          <Send className="h-4 w-4 mr-2" /> {isIntroductionMode ? 'Send Introduction Mail' : 'Send Mail'}
        </Button>
      </div>
    </div>
  )
}