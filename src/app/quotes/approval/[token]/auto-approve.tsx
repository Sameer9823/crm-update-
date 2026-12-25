'use client'

import { useEffect, useRef } from 'react'

export function QuotationAutoApprove({ token }: { token: string }) {
  const submitted = useRef(false)

  useEffect(() => {
    if (submitted.current) return
    submitted.current = true

    const form = document.createElement('form')
    form.method = 'post'
    form.action = `/api/quotes/approval/${encodeURIComponent(token)}`
    const input = document.createElement('input')
    input.type = 'hidden'
    input.name = 'decision'
    input.value = 'approve'
    form.appendChild(input)
    document.body.appendChild(form)
    form.submit()
    form.remove()
  }, [token])

  return (
    <form method="post" action={`/api/quotes/approval/${encodeURIComponent(token)}`}>
      <input type="hidden" name="decision" value="approve" />
      <button type="submit" className="w-full rounded-md bg-slate-900 px-4 py-3 text-sm font-medium text-white">
        Approve quotation
      </button>
    </form>
  )
}
