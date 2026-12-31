import { PrismaClient } from '../src/generated/prisma'
import { PrismaPg } from '@prisma/adapter-pg'
import pg from 'pg'
import { hashPassword } from 'better-auth/crypto'
import { normalizeName } from '../src/lib/customer-identity'

const pgPool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
  statement_timeout: 15_000,
  query_timeout: 15_000,
})

const adapter = new PrismaPg(pgPool)

const prisma = new PrismaClient({ adapter, log: ['error'] })

async function main() {
  // Find the organization (assuming single org)
  const org = await prisma.organization.findFirst()
  if (!org) {
    console.log('No organization found. Run main seed first.')
    return
  }

  console.log(`Using organization: ${org.name} (${org.id})`)

  // Find or create a user to own the deal
  let user = await prisma.user.findFirst({ where: { organizationId: org.id } })
  if (!user) {
    const passwordHash = await hashPassword('ChangeMe123!')
    user = await prisma.user.create({
      data: {
        name: 'Demo User',
        email: 'demo@example.com',
        organizationId: org.id,
        emailVerified: true,
        status: 'ACTIVE',
      },
    })
    await prisma.account.create({
      data: {
        userId: user.id,
        accountId: user.id,
        providerId: 'credential',
        issuer: 'local:credential',
        password: passwordHash,
      },
    })
    console.log('Created demo user:', user.email)
  }

  // Create a company
  const company = await prisma.company.upsert({
    where: { id: 'demo-company-1' },
    update: {},
    create: {
      id: 'demo-company-1',
      name: 'Acme Nutraceuticals Pvt. Ltd.',
      normalizedName: normalizeName('Acme Nutraceuticals Pvt. Ltd.'),
      industry: 'Nutraceuticals',
      website: 'https://acme.com',
      phone: '+91 22 4000 1000',
      email: 'contact@acme.com',
      city: 'Mumbai',
      state: 'Maharashtra',
      employees: 150,
      revenue: 50000000,
      organizationId: org.id,
      ownerId: user.id,
    },
  })
  console.log('Created company:', company.name)

  // Create a contact
  const contact = await prisma.contact.upsert({
    where: { id: 'demo-contact-1' },
    update: {},
    create: {
      id: 'demo-contact-1',
      name: 'Anjali Mehta',
      normalizedName: normalizeName('Anjali Mehta'),
      designation: 'Procurement Head',
      email: 'anjali@acme.com',
      phone: '+91 98765 43210',
      companyId: company.id,
      organizationId: org.id,
      ownerId: user.id,
    },
  })
  console.log('Created contact:', contact.name)

  // Create a deal
  const deal = await prisma.deal.upsert({
    where: { id: 'demo-deal-1' },
    update: {},
    create: {
      id: 'demo-deal-1',
      name: 'Vitamin C 1000mg - Bulk Order',
      value: 5000000,
      probability: 50,
      stage: 'REQUESTED',
      expectedClose: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      priority: 'HIGH',
      segment: 'NUTRACEUTICAL',
      companyId: company.id,
      contactId: contact.id,
      organizationId: org.id,
      ownerId: user.id,
      paymentStatus: 'PENDING',
      lastActivityAt: new Date(),
    },
  })
  console.log('Created deal:', deal.name)

  // Create a second deal
  const deal2 = await prisma.deal.upsert({
    where: { id: 'demo-deal-2' },
    update: {},
    create: {
      id: 'demo-deal-2',
      name: 'Ashwagandha Extract - Annual Contract',
      value: 12000000,
      probability: 75,
      stage: 'IN_PROCESS',
      expectedClose: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000),
      priority: 'HIGH',
      segment: 'NUTRACEUTICAL',
      companyId: company.id,
      contactId: contact.id,
      organizationId: org.id,
      ownerId: user.id,
      paymentStatus: 'PENDING',
      lastActivityAt: new Date(),
    },
  })
  console.log('Created deal:', deal2.name)

  // Create a third deal (WON)
  const deal3 = await prisma.deal.upsert({
    where: { id: 'demo-deal-3' },
    update: {},
    create: {
      id: 'demo-deal-3',
      name: 'Curcumin 95% - Sample Order',
      value: 500000,
      probability: 100,
      stage: 'WON',
      expectedClose: new Date(),
      priority: 'MEDIUM',
      segment: 'NUTRACEUTICAL',
      companyId: company.id,
      contactId: contact.id,
      organizationId: org.id,
      ownerId: user.id,
      paymentStatus: 'PARTIALLY_PAID',
      lastActivityAt: new Date(),
      closedAt: new Date(),
    },
  })
  console.log('Created deal:', deal3.name)

  // Create a follow-up
  await prisma.followUp.upsert({
    where: { id: 'demo-followup-1' },
    update: {},
    create: {
      id: 'demo-followup-1',
      title: 'Follow up on pricing proposal',
      description: 'Send updated pricing with volume discounts',
      dueDate: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
      status: 'PENDING',
      priority: 'HIGH',
      dealId: deal.id,
      contactId: contact.id,
      organizationId: org.id,
      ownerId: user.id,
    },
  })
  console.log('Created follow-up')

  // Create a field visit
  await prisma.fieldVisit.upsert({
    where: { id: 'demo-visit-1' },
    update: {},
    create: {
      id: 'demo-visit-1',
      title: 'Site visit - Acme Manufacturing Unit',
      purpose: 'Discuss new production line requirements',
      scheduledAt: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000),
      status: 'SCHEDULED',
      companyId: company.id,
      organizationId: org.id,
      assigneeId: user.id,
    },
  })
  console.log('Created field visit')

  // Create a daily report
  await prisma.dailyReport.upsert({
    where: { id: 'demo-report-1' },
    update: {},
    create: {
      id: 'demo-report-1',
      date: new Date(),
      workDescription: 'Met with Acme team to discuss Vitamin C bulk order requirements',
      completedWork: 'Presented pricing proposal with volume discounts',
      pendingWork: 'Follow up on contract terms',
      tasksCompletedCount: 5,
      crmRecordsUpdatedCount: 3,
      leadsWorkedOnCount: 2,
      activeWorkingTimeMinutes: 480,
      organizationId: org.id,
      userId: user.id,
    },
  })
  console.log('Created daily report')

  console.log('\n✅ Demo data created successfully!')
  console.log('You can now view:')
  console.log('  - Deals at /deals')
  console.log('  - Companies at /companies')
  console.log('  - Contacts at /contacts')
  console.log('  - Follow-ups at /follow-ups')
  console.log('  - Field visits at /field-sales')
}

main()
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
    await pgPool.end()
  })