import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export async function POST() {
  try {
    // Find or create organization
    let org = await prisma.organization.findFirst()
    if (!org) {
      org = await prisma.organization.create({
        data: { name: 'Test Org', slug: 'test-org' }
      })
    }

    // Find or create user
    let user = await prisma.user.findFirst({ where: { email: 'digitalkawmanexact@gmail.com' } })
    if (!user) {
      user = await prisma.user.create({
        data: {
          email: 'digitalkawmanexact@gmail.com',
          name: 'Sameer',
          passwordHash: 'test',
          organizationId: org.id,
        }
      })
    }

    // Find or create company
    let company = await prisma.company.findFirst({ where: { name: 'Test Company' } })
    if (!company) {
      company = await prisma.company.create({
        data: { name: 'Test Company', organizationId: org.id, ownerId: user.id }
      })
    }

    // Find or create contact
    let contact = await prisma.contact.findFirst({ where: { email: 'digitalkawmanexact@gmail.com' } })
    if (!contact) {
      contact = await prisma.contact.create({
        data: {
          name: 'Sameer',
          email: 'digitalkawmanexact@gmail.com',
          companyId: company.id,
          organizationId: org.id,
          ownerId: user.id,
        }
      })
    }

    // Find AlphaExact product
    let alphaProduct = await prisma.product.findFirst({ 
      where: { 
        name: { contains: 'Alpha', mode: 'insensitive' },
        organizationId: org.id,
      } 
    })
    
    if (!alphaProduct) {
      alphaProduct = await prisma.product.create({
        data: {
          name: 'AlphaExact',
          variant: 'Standard',
          unit: 'kg',
          defaultUnitPrice: 1000,
          unitPrice: 1000,
          unitCost: 800,
          organizationId: org.id,
          isActive: true,
        }
      })
    }

    // Create deal
    const deal = await prisma.deal.create({
      data: {
        name: 'AlphaExact Introduction Deal',
        value: 50000,
        stage: 'NEW',
        expectedClose: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        priority: 'MEDIUM',
        segment: 'NUTRACEUTICAL',
        companyId: company.id,
        contactId: contact.id,
        organizationId: org.id,
        ownerId: user.id,
        source: 'Website',
        application: 'Pharmaceutical',
        productsDiscussed: ['AlphaExact'],
        customProductNames: [],
        contactPerson: 'Sameer',
        designation: 'Manager',
        email: 'digitalkawmanexact@gmail.com',
        phone: '+91 9876543210',
        items: {
          create: {
            productId: alphaProduct.id,
            quantity: 50,
            unitPrice: 1000,
            unitCost: 800,
            organizationId: org.id,
          }
        }
      }
    })

    return NextResponse.json({ success: true, dealId: deal.id })
  } catch (error) {
    console.error('Error creating test deal:', error)
    return NextResponse.json({ error: 'Failed to create test deal' }, { status: 500 })
  }
}