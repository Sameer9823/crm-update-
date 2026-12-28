// @vitest-environment jsdom

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { DealRowActions } from './deal-row-actions'
vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}))

const baseDeal = {
  id: 'deal-1',
  name: 'Acme Valve Supply',
  stage: 'IN_PROCESS',
  email: 'buyer@acme.com',
  inProcessSubStatus: 'PENDING',
}

function renderActions(
  overrides: Record<string, unknown> = {},
  canCreateSample = true,
) {
  const deal = { ...baseDeal, ...overrides }
  return render(
    <DealRowActions
      deal={deal as any}
      canEdit
      canDelete
      canReassign
      canCreateSample={canCreateSample}
      onStageChange={vi.fn()}
      onDelete={vi.fn()}
    />
  )
}

describe('DealRowActions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders change sub-status and create sample request buttons for an In Process deal', () => {
    renderActions()

    // In Process sub-status button
    expect(screen.getByTitle('Change sub-status')).toBeInTheDocument()
    // Sample request button (not closed stage + samples create permission)
    expect(screen.getByTitle('Create sample request')).toBeInTheDocument()

    // Existing row icons remain in the same row
    expect(screen.getByTitle('View remarks')).toBeInTheDocument()
    expect(screen.getByTitle('Mail manager')).toBeInTheDocument()
    expect(screen.getByTitle('View')).toBeInTheDocument()
    expect(screen.getByTitle('Send introduction mail')).toBeInTheDocument()
    expect(screen.getByTitle('Create Quotation')).toBeInTheDocument()
    expect(screen.getByTitle('Change Stage')).toBeInTheDocument()
    expect(screen.getByTitle('Delete')).toBeInTheDocument()
  })

  it('renders introduction mail link to /deals/<id>/introduction', () => {
    renderActions()
    const link = screen.getByTitle('Send introduction mail')
    expect(link).toBeInTheDocument()
    expect((link as HTMLAnchorElement).href).toContain('/deals/deal-1/introduction')
  })

  it('hides introduction mail link for closed deals', () => {
    renderActions({ stage: 'WON' })
    expect(screen.queryByTitle('Send introduction mail')).not.toBeInTheDocument()
  })

  it('hides create sample request when samples create permission is missing', () => {
    renderActions({}, false)
    expect(screen.queryByTitle('Create sample request')).not.toBeInTheDocument()
  })

  it('hides change sub-status when deal is not IN_PROCESS', () => {
    renderActions({ stage: 'WON' })
    expect(screen.queryByTitle('Change sub-status')).not.toBeInTheDocument()
  })

  it('lists sub-statuses in the dropdown when opened', async () => {
    renderActions()
    const trigger = screen.getByTitle('Change sub-status')
    fireEvent.pointerDown(trigger)
    fireEvent.click(trigger)
    await screen.findByText(/Pending/)
    await screen.findByText(/Reached/)
    await screen.findByText(/Hold/)
  })
})
