'use client'

import { useMemo, useState } from 'react'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import type { FieldVisit } from '@/types/field-sales'
import { updateVisitStatusAction } from '@/app/field-sales/actions'
import { VisitRow } from './visit-row'

interface AssignedVisitsTableProps {
  visits: FieldVisit[]
  canEdit?: boolean
}

export function AssignedVisitsTable({ visits, canEdit = false }: AssignedVisitsTableProps) {
  const [search, setSearch] = useState('')

  const filtered = useMemo(() => {
    if (!search) return visits
    const s = search.toLowerCase()
    return visits.filter(
      (v) =>
        v.title.toLowerCase().includes(s) ||
        v.purpose.toLowerCase().includes(s) ||
        v.company?.toLowerCase().includes(s) ||
        v.address?.toLowerCase().includes(s)
    )
  }, [visits, search])

  

  return (
    <Card className="bg-[var(--color-bg-card)] border-[var(--color-border)]">
      <div className="p-4 border-b border-[var(--color-border)]">
        <Input
          placeholder="Search visits..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full max-w-xs bg-[var(--color-bg-input)] border-[var(--color-border)] text-[var(--color-text-main)] placeholder-[var(--color-text-muted)]"
        />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="border-b border-[var(--color-border)]">
              <th className="px-4 py-3 text-left text-xs font-medium text-[var(--color-text-muted)] uppercase tracking-wider">Visit</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-[var(--color-text-muted)] uppercase tracking-wider">Company</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-[var(--color-text-muted)] uppercase tracking-wider">Scheduled</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-[var(--color-text-muted)] uppercase tracking-wider">Status</th>
              {/*
              <th className="px-4 py-3 text-left text-xs font-medium text-[var(--color-text-muted)] uppercase tracking-wider">Verification</th>
              */}
              <th className="px-4 py-3 text-right text-xs font-medium text-[var(--color-text-muted)] uppercase tracking-wider">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--color-border)]">
            {filtered.map((v) => (
              <VisitRow
                key={v.id}
                visit={v}
                canEdit={canEdit}
                showVerification={true}
                onStatusChange={(status) => updateVisitStatusAction(v.id, status)}
              />
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-[var(--color-text-muted)]">
                  No assigned visits match. {visits.length === 0 && 'When a leader assigns a visit to you it will appear here with a bell notification.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Card>
  )
}