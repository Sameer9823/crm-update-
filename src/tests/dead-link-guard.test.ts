import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'fs'
import { join } from 'path'

const ROOT = 'D:\\kawmanexact-crm-redesign-final\\kawmanexact-crm'

const KNOWN_ROUTES = new Set([
  '/', '/leads', '/help', '/crm', '/forgot-password', '/follow-ups', '/reset-password',
  '/login', '/settings', '/settings/profile', '/notifications', '/proforma-invoices',
  '/sales-tracking', '/sales-tracking/new', '/quotes', '/quotes/new', '/quotes/approvals',
  '/samples', '/samples/new', '/contacts', '/contacts/new', '/deals', '/deals/new',
  '/dashboard', '/dashboard/my-profile', '/dashboard/daily-report', '/calendar',
  '/sales-orders', '/sales-documents', '/approval', '/companies', '/companies/new',
  '/reports/sales', '/reports/sales/by-employee', '/superadmin', '/admin',
  '/ai/reports', '/ai/chat', '/ai/summary', '/ai/data-analysis',
  '/field-sales', '/field-sales/new', '/field-sales/reports', '/field-sales/reports/new',
  '/field-sales/visits', '/field-sales/geofencing', '/field-sales/live-map',
  '/field-sales/checkins', '/field-sales/assigned',
  '/deals/specifications', '/deals/import',
  '/admin/users', '/admin/users/new', '/admin/roles', '/admin/roles/new',
  '/admin/departments', '/admin/teams', '/admin/organizations', '/admin/settings',
  '/admin/activity', '/admin/ai-analytics', '/admin/billing-branches',
  '/admin/integrations', '/admin/dashboard', '/admin/my-team', '/admin/my-team/members',
  '/admin/my-team/reports', '/admin/terms-templates',
  '/files/my-files',
])

function isExternalUrl(href: string): boolean {
  return (
    href.startsWith('http://') ||
    href.startsWith('https://') ||
    href.startsWith('mailto:') ||
    href.startsWith('tel:') ||
    href.startsWith('#') ||
    href.startsWith('/api/') ||
    href.startsWith('data:') ||
    /^\$\d+$/.test(href)
  )
}

function isDynamicRoute(href: string): boolean {
  return href.includes('[') || href.includes('${') || href.includes(':')
}

function extractHrefsFromFile(filePath: string): string[] {
  const hrefs: string[] = []
  try {
    const content = readFileSync(filePath, 'utf-8')
    const linkRegex = /href\s*=\s*["'`]([^"'`]+)["'`]/g
    let match
    while ((match = linkRegex.exec(content)) !== null) {
      hrefs.push(match[1])
    }
    const pushRegex = /router\.push\s*\(\s*["'`]([^"'`]+)["'`]/g
    while ((match = pushRegex.exec(content)) !== null) {
      hrefs.push(match[1])
    }
  } catch {
    // Ignore read errors
  }
  return hrefs
}

function scanDirectory(dir: string, results: string[] = []): string[] {
  const entries = readdirSync(dir, { withFileTypes: true })
  for (const entry of entries) {
    const fullPath = join(dir, entry.name)
    if (entry.isDirectory()) {
      if (!entry.name.startsWith('.') && entry.name !== 'node_modules') {
        scanDirectory(fullPath, results)
      }
    } else if (entry.name.endsWith('.tsx') || entry.name.endsWith('.ts')) {
      results.push(...extractHrefsFromFile(fullPath))
    }
  }
  return results
}

describe('Dead-link guard', () => {
  it('all internal static hrefs point to known routes', () => {
    const srcDir = join(ROOT, 'src')
    const allHrefs = scanDirectory(srcDir)

    const broken: string[] = []
    const seen = new Set<string>()

    for (const href of allHrefs) {
      if (seen.has(href)) continue
      seen.add(href)

      if (isExternalUrl(href)) continue
      if (isDynamicRoute(href)) continue

      const cleanHref = href.split('?')[0].split('#')[0].trim()

      const isKnown = [...KNOWN_ROUTES].some((route) => cleanHref === route || cleanHref.startsWith(route + '/'))

      if (!isKnown) {
        broken.push(cleanHref)
      }
    }

    if (broken.length > 0) {
      console.log('Potential broken links:', broken.sort().join('\n'))
    }

    expect(broken.length).toBe(0)
  })
})
