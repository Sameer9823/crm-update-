'use client'

import { useActionState, useState } from 'react'
import { toast } from 'sonner'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { updateIntroductionEmailContent } from '../actions'
import { Badge } from '@/components/ui/badge'

interface IntroductionEmailEditorProps {
  deal: { id: string; ownerId: string; stage: string; introductionEmailContent?: string | null }
  currentUserId: string
}

export function IntroductionEmailEditor({ deal, currentUserId }: IntroductionEmailEditorProps) {
  const isOwner = deal.ownerId === currentUserId
  const isIntroStage = deal.stage === 'INTRODUCTION'

  const [isEditing, setIsEditing] = useState(false)
  const [editContent, setEditContent] = useState(deal.introductionEmailContent ?? '')

  const [, , pending] = useActionState(
    async (_prevState: string, content: string) => {
      const result = await updateIntroductionEmailContent(deal.id, content)
      if (result.error) {
        toast.error(result.error)
        return _prevState
      }
      toast.success('Introduction email content updated successfully')
      return content
    },
    ''
  )

  if (!isOwner || !isIntroStage) return null

  return (
    <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)] p-5 space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-medium text-[var(--color-text-main)]">Introduction Email Content</h2>
        <Badge variant="neutral" className="text-xs">Editable in INTRODUCTION stage</Badge>
      </div>

      {!isEditing ? (
        <div className="space-y-3">
          <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-hover)] p-4">
            <div className="prose prose-sm max-w-none text-[var(--color-text-main)] whitespace-pre-wrap">
              {deal.introductionEmailContent || 'No custom content set. Default template will be used.'}
            </div>
          </div>
          <div className="text-xs text-[var(--color-text-muted)]">
            Click &ldquo;Edit&rdquo; to customize the email content that will be sent when this project reaches INTRODUCTION stage.
          </div>
          <Button variant="outline" size="sm" onClick={() => setIsEditing(true)} className="gap-1.5">
            <span className="h-3.5 w-3.5">✏️</span> Edit
          </Button>
        </div>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); }} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-sm text-[var(--color-text-muted)]">Email Content</label>
            <textarea
              value={editContent}
              onChange={(e) => setEditContent(e.target.value)}
              rows={8}
              className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-input)] px-3 py-2 text-sm text-[var(--color-text-main)] placeholder:[var(--color-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--color-ring)]"
              placeholder="Enter custom email content..."
              disabled={pending}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => { setIsEditing(false); setEditContent(deal.introductionEmailContent ?? '') }} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" size="sm" loading={pending} disabled={pending}>
              {pending ? 'Saving&hellip;' : 'Save Changes'}
            </Button>
          </div>
        </form>
      )}
    </Card>
  )
}

interface IntroductionEmailEditorProps {
  deal: { id: string; ownerId: string; stage: string; introductionEmailContent?: string | null }
  currentUserId: string
}