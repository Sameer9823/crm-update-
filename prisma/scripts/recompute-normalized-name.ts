/**
 * Recompute `normalizedName` (and `gstinNormalized` for companies) for existing
 * Company and Contact rows using the current `normalizeName` rules.
 *
 * DRY RUN BY DEFAULT: computes everything and reports what would change, but
 * writes nothing unless `--write` is passed.
 *
 * COLLISION HANDLING: before writing, groups rows that would share the same
 * normalization key:
 *   - Company: (organizationId, normalizedName)
 *   - Contact: (organizationId, companyId, normalizedName)
 *   Rows inside a colliding group are LISTED and LEFT UNCHANGED — the script
 *   never merges or deletes anything. Collisions must be resolved manually.
 *
 * Usage:
 *   npx tsx prisma/scripts/recompute-normalized-name.ts        # dry run (default)
 *   npx tsx prisma/scripts/recompute-normalized-name.ts --write # apply changes
 */
import { createScriptPrismaClient } from './_client'
import { buildCompanyIdentity, buildContactIdentity } from '../../src/lib/customer-identity'

const WRITE = process.argv.includes('--write')
const BATCH_SIZE = 500

async function main() {
  const prisma = createScriptPrismaClient()
  console.log(`[recompute-normalized-name] ${WRITE ? 'WRITE mode' : 'DRY RUN (default — no writes)'}...`)

  // ── Companies ──
  const companies = await prisma.company.findMany({
    select: { id: true, name: true, gstin: true, normalizedName: true, gstinNormalized: true, organizationId: true },
    orderBy: [{ organizationId: 'asc' }, { name: 'asc' }],
  })
  console.log(`[recompute-normalized-name] found ${companies.length} companies`)

  // Group by (organizationId, normalizedName) to detect collisions.
  const companyGroups = new Map<string, Array<{ id: string; name: string; gstin: string | null; organizationId: string }>>()
  const companyUpdates: Array<{ id: string; normalizedName: string | null; gstinNormalized: string | null }> = []
  let companySkipCollision = 0

  for (const c of companies) {
    const identity = buildCompanyIdentity({ name: c.name, gstin: c.gstin ?? undefined })
    const mapKey = `${c.organizationId}\u0000${identity.normalizedName ?? ''}`
    const existing = companyGroups.get(mapKey)
    if (existing) {
      existing.push({ id: c.id, name: c.name, gstin: c.gstin, organizationId: c.organizationId })
    } else {
      companyGroups.set(mapKey, [{ id: c.id, name: c.name, gstin: c.gstin, organizationId: c.organizationId }])
    }
    // Queue an update only if the stored value differs from computed.
    if (c.normalizedName !== identity.normalizedName || c.gstinNormalized !== identity.gstinNormalized) {
      companyUpdates.push({ id: c.id, normalizedName: identity.normalizedName, gstinNormalized: identity.gstinNormalized })
    }
  }

  const companyCollisionGroups = [...companyGroups.values()].filter((g) => g.length > 1)
  if (companyCollisionGroups.length > 0) {
    companySkipCollision = companyCollisionGroups.reduce((sum, g) => sum + g.length, 0)
    console.error(
      `[recompute-normalized-name] ❌ Found ${companyCollisionGroups.length} company normalizedName collision group(s). ` +
        `Leaving ${companySkipCollision} company row(s) unchanged. Resolve manually:\n`,
    )
    for (const group of companyCollisionGroups) {
      console.error(`  org: ${group[0].organizationId} | normalizedName: "${buildCompanyIdentity({ name: group[0].name }).normalizedName}"`)
      for (const c of group) {
        console.error(`    - ${c.name} (id: ${c.id}, gstin: ${c.gstin ?? '—'})`)
      }
      console.error('')
    }
  }

  // Remove updates for rows inside collision groups (never touch collisions).
  const collisionCompanyIds = new Set(
    companyCollisionGroups.flatMap((g) => g.map((c) => c.id)),
  )
  const companyUpdatesSafe = companyUpdates.filter((u) => !collisionCompanyIds.has(u.id))

  if (WRITE) {
    for (let i = 0; i < companyUpdatesSafe.length; i += BATCH_SIZE) {
      const batch = companyUpdatesSafe.slice(i, i + BATCH_SIZE)
      await prisma.$transaction(
        batch.map((row) =>
          prisma.company.update({
            where: { id: row.id },
            data: { normalizedName: row.normalizedName, gstinNormalized: row.gstinNormalized },
          }),
        ),
      )
      console.log(`[recompute-normalized-name] updated company batch ${i / BATCH_SIZE + 1}: ${batch.length} rows`)
    }
  } else {
    console.log(`[recompute-normalized-name] ${companyUpdatesSafe.length} company row(s) would be updated (dry run).`)
  }

  // ── Contacts ──
  const contacts = await prisma.contact.findMany({
    select: {
      id: true,
      name: true,
      normalizedName: true,
      organizationId: true,
      companyId: true,
    },
    orderBy: [{ organizationId: 'asc' }, { companyId: 'asc' }, { name: 'asc' }],
  })
  console.log(`[recompute-normalized-name] found ${contacts.length} contacts`)

  const contactGroups = new Map<string, Array<{ id: string; name: string; organizationId: string; companyId: string | null }>>()
  const contactUpdates: Array<{ id: string; normalizedName: string | null }> = []
  let contactSkipCollision = 0

  for (const c of contacts) {
    const identity = buildContactIdentity({ name: c.name })
    const mapKey = `${c.organizationId}\u0000${c.companyId ?? ''}\u0000${identity.normalizedName ?? ''}`
    const existing = contactGroups.get(mapKey)
    if (existing) {
      existing.push({ id: c.id, name: c.name, organizationId: c.organizationId, companyId: c.companyId })
    } else {
      contactGroups.set(mapKey, [{ id: c.id, name: c.name, organizationId: c.organizationId, companyId: c.companyId }])
    }
    if (c.normalizedName !== identity.normalizedName) {
      contactUpdates.push({ id: c.id, normalizedName: identity.normalizedName })
    }
  }

  const contactCollisionGroups = [...contactGroups.values()].filter((g) => g.length > 1)
  if (contactCollisionGroups.length > 0) {
    contactSkipCollision = contactCollisionGroups.reduce((sum, g) => sum + g.length, 0)
    console.error(
      `[recompute-normalized-name] ❌ Found ${contactCollisionGroups.length} contact normalizedName collision group(s). ` +
        `Leaving ${contactSkipCollision} contact row(s) unchanged. Resolve manually:\n`,
    )
    for (const group of contactCollisionGroups) {
      console.error(`  org: ${group[0].organizationId} | companyId: ${group[0].companyId ?? '—'} | normalizedName: "${buildContactIdentity({ name: group[0].name }).normalizedName}"`)
      for (const c of group) {
        console.error(`    - ${c.name} (id: ${c.id})`)
      }
      console.error('')
    }
  }

  const collisionContactIds = new Set(contactCollisionGroups.flatMap((g) => g.map((c) => c.id)))
  const contactUpdatesSafe = contactUpdates.filter((u) => !collisionContactIds.has(u.id))

  if (WRITE) {
    for (let i = 0; i < contactUpdatesSafe.length; i += BATCH_SIZE) {
      const batch = contactUpdatesSafe.slice(i, i + BATCH_SIZE)
      await prisma.$transaction(
        batch.map((row) =>
          prisma.contact.update({
            where: { id: row.id },
            data: { normalizedName: row.normalizedName },
          }),
        ),
      )
      console.log(`[recompute-normalized-name] updated contact batch ${i / BATCH_SIZE + 1}: ${batch.length} rows`)
    }
    console.log(`[recompute-normalized-name] ✅ Done. Wrote ${companyUpdatesSafe.length + contactUpdatesSafe.length} row(s).`)
  } else {
    console.log(`[recompute-normalized-name] ${contactUpdatesSafe.length} contact row(s) would be updated (dry run).`)
    console.log('[recompute-normalized-name] Dry run complete — no rows were modified. Pass --write to apply.')
  }

  await prisma.$disconnect()
}

main().catch((err) => {
  console.error('[recompute-normalized-name] Error:', err)
  process.exit(1)
})
