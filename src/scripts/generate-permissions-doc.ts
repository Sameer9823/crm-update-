#!/usr/bin/env npx tsx
/**
 * Generate docs/pipeline-permissions.md from ROLE_PERMISSIONS
 * Run with: npx tsx scripts/generate-permissions-doc.ts
 */

import { PERMISSIONS, ROLE_PERMISSIONS, type RoleName } from '@/lib/permissions-data'
import { writeFileSync } from 'fs'
import { resolve } from 'path'

function getPermissionCategory(permName: string): string {
  const perm = Object.values(PERMISSIONS).find((p) => p.name === permName)
  return perm?.category ?? 'Unknown'
}

function generateMarkdown(): string {
  const lines: string[] = []
  lines.push('# Pipeline Permissions Matrix')
  lines.push('')
  lines.push('> Auto-generated from `src/lib/permissions-data.ts` - do not edit manually.')
  lines.push('')
  lines.push('| Permission | Category | SUPER_ADMIN | ADMIN | MANAGER | SALES_MANAGER | SALES_EXECUTIVE | MARKETING | HR | FINANCE | VIEWER |')
  lines.push('|------------|----------|:-----------:|:-----:|:-------:|:-------------:|:---------------:|:---------:|:--:|:-------:|:------:|')

  // Get all permissions in order
  const allPerms = Object.entries(PERMISSIONS).map(([key, value]) => ({
    key,
    name: value.name,
    category: value.category,
  }))

  // Group by category
  const categories = new Map<string, typeof allPerms>()
  for (const perm of allPerms) {
    if (!categories.has(perm.category)) categories.set(perm.category, [])
    categories.get(perm.category)!.push(perm)
  }

  const roles: RoleName[] = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'SALES_MANAGER', 'SALES_EXECUTIVE', 'MARKETING', 'HR', 'FINANCE', 'VIEWER']

  let firstCategory = true
  for (const [category, perms] of categories) {
    if (!firstCategory) {
      lines.push('| | | | | | | | | | | | |')
    }
    firstCategory = false

    for (const perm of perms) {
      const row = [`\`${perm.name}\``, category]
      for (const role of roles) {
        const hasPerm = ROLE_PERMISSIONS[role]?.includes(perm.name) ?? false
        row.push(hasPerm ? '✅' : '❌')
      }
      lines.push(`| ${row.join(' | ')} |`)
    }
  }

  lines.push('')
  lines.push('## Legend')
  lines.push('- ✅ = Permission granted')
  lines.push('- ❌ = Permission denied')
  lines.push('')
  lines.push('## Notes')
  lines.push('- SUPER_ADMIN gets all permissions via `Object.keys(PERMISSIONS)`')
  lines.push('- SALES_EXECUTIVE: orders.view, orders.create, orders.update (own only enforced in service)')
  lines.push('- SAMPLE_TEAM and SAMPLE_MANAGER roles not shown (samples permissions only)')
  lines.push('- MANAGER and SALES_MANAGER have identical permissions')
  lines.push('- MARKETING, HR, FINANCE, VIEWER have read-only access to orders')
  lines.push('')

  return lines.join('\n')
}

const output = generateMarkdown()
const outputPath = resolve(process.cwd(), 'docs/pipeline-permissions.md')
writeFileSync(outputPath, output)
console.log(`Generated ${outputPath}`)