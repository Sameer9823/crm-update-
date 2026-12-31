import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({
  prisma: {
    deal: { findFirst: vi.fn(), findUnique: vi.fn() },
    sampleRequest: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      groupBy: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    sampleItem: { createMany: vi.fn(), deleteMany: vi.fn() },
    sampleRequestEvent: { create: vi.fn(), findFirst: vi.fn() },
    company: { findFirst: vi.fn() },
    contact: { findFirst: vi.fn() },
    product: { findFirst: vi.fn() },
    user: { findMany: vi.fn(), findUnique: vi.fn() },
    activity: { create: vi.fn() },
    notification: { create: vi.fn() },
    $transaction: vi.fn(),
  },
}))

vi.mock('@/lib/audit-log', () => ({
  logAudit: vi.fn(),
}))

vi.mock('@/lib/email', () => ({
  sendEmail: vi.fn(() => Promise.resolve({ delivered: true })),
}))

vi.mock('@/services/notification.service', () => ({
  createNotification: vi.fn(),
}))

vi.mock('@/services/deal-stage.service', () => ({
  advanceDealStage: vi.fn(() => Promise.resolve({ success: true })),
}))

import { prisma } from '@/lib/db'
import { logAudit } from '@/lib/audit-log'
import { sendEmail } from '@/lib/email'
import { createNotification } from '@/services/notification.service'
import { advanceDealStage } from '@/services/deal-stage.service'
import { canTransition, getAllowedNextStatuses, isFinalStatus, getSampleRequestDisplayId } from '@/lib/sample-request'
import {
  createSampleRequest,
  updateSampleRequest,
  takeUpSampleAction,
  changeSampleDispatchDateAction,
  resendDispatchDateChangeMailAction,
  dispatchSampleAction,
  markSampleReachedAction,
  rejectSampleAction,
  cancelSampleAction,
  getSampleRequestsPage,
  getSampleStatusCounts,
  getSampleRequestsForDeal,
} from '@/services/sample-request.service'

import type { Mock } from 'vitest'
import type { ChangeDealStageActor } from '@/services/deal-stage.service'

const mockPrismaDealFindFirst = vi.mocked(prisma.deal.findFirst)
const mockPrismaDealFindUnique = vi.mocked(prisma.deal.findUnique)
const mockPrismaSampleRequestFindFirst = vi.mocked(prisma.sampleRequest.findFirst)
const mockPrismaSampleRequestFindUnique = vi.mocked(prisma.sampleRequest.findUnique)
const mockPrismaSampleRequestFindMany = vi.mocked(prisma.sampleRequest.findMany)
const mockPrismaSampleRequestCount = vi.mocked(prisma.sampleRequest.count)
const mockPrismaSampleRequestGroupBy = vi.mocked(prisma.sampleRequest.groupBy)
const mockPrismaSampleRequestCreate = vi.mocked(prisma.sampleRequest.create)
const mockPrismaSampleRequestUpdate = vi.mocked(prisma.sampleRequest.update)
const mockPrismaSampleItemCreateMany = vi.mocked(prisma.sampleItem.createMany)
const mockPrismaSampleItemDeleteMany = vi.mocked(prisma.sampleItem.deleteMany)
const mockPrismaSampleRequestEventCreate = vi.mocked(prisma.sampleRequestEvent.create)
const mockPrismaSampleRequestEventFindFirst = vi.mocked(prisma.sampleRequestEvent.findFirst)
const mockPrismaCompanyFindFirst = vi.mocked(prisma.company.findFirst)
const mockPrismaContactFindFirst = vi.mocked(prisma.contact.findFirst)
const mockPrismaProductFindFirst = vi.mocked(prisma.product.findFirst)
const mockPrismaUserFindMany = vi.mocked(prisma.user.findMany)
const mockPrismaUserFindUnique = vi.mocked(prisma.user.findUnique)
const mockPrismaActivityCreate = vi.mocked(prisma.activity.create)
const mockPrismaNotificationCreate = vi.mocked(prisma.notification.create)
const mockTransaction = prisma.$transaction as unknown as Mock<(cb: (tx: unknown) => Promise<unknown>) => Promise<unknown>>
const mockLogAudit = vi.mocked(logAudit)
const mockSendEmail = vi.mocked(sendEmail)
const mockCreateNotification = vi.mocked(createNotification)
const mockAdvanceDealStage = vi.mocked(advanceDealStage)

const actor: ChangeDealStageActor = {
  id: 'user-1',
  name: 'Test User',
  organizationId: 'org-A',
  roles: ['SALES_EXECUTIVE'],
}

const sampleActor: ChangeDealStageActor = {
  id: 'user-2',
  name: 'Sample Team User',
  organizationId: 'org-A',
  roles: ['SAMPLE_TEAM'],
}

const adminActor: ChangeDealStageActor = {
  id: 'user-3',
  name: 'Admin User',
  organizationId: 'org-A',
  roles: ['ADMIN'],
}

function txWithWrites() {
  return {
    sampleRequest: { create: mockPrismaSampleRequestCreate, update: mockPrismaSampleRequestUpdate },
    sampleItem: { createMany: mockPrismaSampleItemCreateMany, deleteMany: mockPrismaSampleItemDeleteMany },
    sampleRequestEvent: { create: mockPrismaSampleRequestEventCreate },
    activity: { create: mockPrismaActivityCreate },
  }
}

function mockDeal(overrides: Record<string, unknown> = {}) {
  mockPrismaDealFindFirst.mockResolvedValue({
    id: 'deal-1',
    organizationId: 'org-A',
    ownerId: 'user-1',
    companyId: 'company-1',
    contactId: 'contact-1',
    stage: 'NEW',
    ...overrides,
  } as never)
}

function mockSampleRequest(overrides: Record<string, unknown> = {}) {
  mockPrismaSampleRequestFindFirst.mockResolvedValue({
    id: 'sr-1',
    number: 1,
    organizationId: 'org-A',
    dealId: 'deal-1',
    companyId: 'company-1',
    contactId: 'contact-1',
    requestedById: 'user-1',
    customerName: 'Test Customer',
    customerLocation: 'Test Location',
    contactName: 'Test Contact',
    requestedDate: new Date(),
    validityDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    expectedDeliveryDate: null,
    instructions: null,
    deliveryAddress: null,
    selfDelivery: false,
    projectQuantity: null,
    projectPrice: null,
    status: 'REQUESTED',
    rejectedReason: null,
    cancelledReason: null,
    docketNo: null,
    courierName: null,
    transportMode: null,
    dispatchedAt: null,
    dispatchedById: null,
    reachedAt: null,
    teamNotifiedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    requestedById: 'user-1',
    dealId: 'deal-1',
    items: [],
    events: [],
    ...overrides,
  } as never)
}

function mockSampleRequestFindFirst(overrides: Record<string, unknown> = {}) {
  mockPrismaSampleRequestFindFirst.mockResolvedValue({
    id: 'sr-1',
    number: 1,
    organizationId: 'org-A',
    dealId: 'deal-1',
    companyId: 'company-1',
    contactId: 'contact-1',
    requestedById: 'user-1',
    customerName: 'Test Customer',
    customerLocation: 'Test Location',
    contactName: 'Test Contact',
    requestedDate: new Date(),
    validityDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    expectedDeliveryDate: null,
    instructions: null,
    deliveryAddress: null,
    selfDelivery: false,
    projectQuantity: null,
    projectPrice: null,
    status: 'REQUESTED',
    rejectedReason: null,
    cancelledReason: null,
    docketNo: null,
    courierName: null,
    transportMode: null,
    dispatchedAt: null,
    dispatchedById: null,
    reachedAt: null,
    teamNotifiedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    requestedById: 'user-1',
    dealId: 'deal-1',
    items: [],
    deal: { id: 'deal-1', owner: { id: 'owner-1', name: 'Deal Owner', email: 'owner@test.com' }, email: 'owner@test.com' },
    contact: { email: 'contact@test.com' },
    requestedBy: { id: 'user-1', name: 'Test User', email: 'requester@test.com' },
    ...overrides,
  } as never)
}

function mockDispatchRequest(overrides: Record<string, unknown> = {}) {
  return {
    id: 'sr-1',
    number: 1,
    organizationId: 'org-A',
    dealId: 'deal-1',
    companyId: 'company-1',
    contactId: 'contact-1',
    requestedById: 'user-1',
    customerName: 'Test Customer',
    customerLocation: 'Test Location',
    contactName: 'Test Contact',
    requestedDate: new Date(),
    validityDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    expectedDeliveryDate: null,
    instructions: null,
    deliveryAddress: null,
    selfDelivery: false,
    projectQuantity: null,
    projectPrice: null,
    status: 'DISPATCHED',
    rejectedReason: null,
    cancelledReason: null,
    docketNo: 'DN-123',
    courierName: 'Blue Dart',
    transportMode: 'Air',
    dispatchedAt: new Date(),
    dispatchedById: 'user-2',
    reachedAt: null,
    teamNotifiedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    items: [],
    deal: { owner: { id: 'owner-1', name: 'Deal Owner', email: 'owner@test.com' } },
    requestedBy: { id: 'user-1', name: 'Test User', email: 'requester@test.com' },
    ...overrides,
  } as never
}

function mockSampleRequestFindUnique(overrides: Record<string, unknown> = {}) {
  mockPrismaSampleRequestFindUnique.mockResolvedValue({
    id: 'sr-1',
    number: 1,
    organizationId: 'org-A',
    dealId: 'deal-1',
    companyId: 'company-1',
    contactId: 'contact-1',
    requestedById: 'user-1',
    customerName: 'Test Customer',
    customerLocation: 'Test Location',
    contactName: 'Test Contact',
    requestedDate: new Date(),
    validityDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    expectedDeliveryDate: null,
    instructions: null,
    deliveryAddress: null,
    selfDelivery: false,
    projectQuantity: null,
    projectPrice: null,
    status: 'REQUESTED',
    rejectedReason: null,
    cancelledReason: null,
    docketNo: null,
    courierName: null,
    transportMode: null,
    dispatchedAt: null,
    dispatchedById: null,
    reachedAt: null,
    teamNotifiedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    requestedById: 'user-1',
    dealId: 'deal-1',
    items: [],
    events: [],
    deal: { id: 'deal-1', owner: { id: 'owner-1', name: 'Deal Owner', email: 'owner@test.com' } },
    requestedBy: { id: 'user-1', name: 'Test User', email: 'requester@test.com' },
    contact: { email: 'contact@test.com' },
    ...overrides,
  } as never)
}

beforeEach(() => {
  vi.clearAllMocks()
  mockTransaction.mockImplementation(async (cb: (tx: unknown) => Promise<unknown>) => cb(txWithWrites()))
  mockPrismaSampleRequestCreate.mockResolvedValue({
    id: 'sr-1',
    number: 1,
    organizationId: 'org-A',
    dealId: 'deal-1',
    companyId: 'company-1',
    contactId: 'contact-1',
    requestedById: 'user-1',
    customerName: 'Test Customer',
    customerLocation: 'Test Location',
    contactName: 'Test Contact',
    requestedDate: new Date(),
    validityDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    expectedDeliveryDate: null,
    instructions: null,
    deliveryAddress: null,
    selfDelivery: false,
    projectQuantity: null,
    projectPrice: null,
    status: 'REQUESTED',
    rejectedReason: null,
    cancelledReason: null,
    docketNo: null,
    courierName: null,
    transportMode: null,
    dispatchedAt: null,
    dispatchedById: null,
    reachedAt: null,
    teamNotifiedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    requestedById: 'user-1',
    dealId: 'deal-1',
    items: [],
    events: [],
  } as never)
  mockPrismaSampleRequestUpdate.mockResolvedValue({} as never)
  mockPrismaSampleItemCreateMany.mockResolvedValue({} as never)
  mockPrismaSampleItemDeleteMany.mockResolvedValue({} as never)
  mockPrismaSampleRequestEventCreate.mockResolvedValue({} as never)
  mockPrismaActivityCreate.mockResolvedValue({ id: 'act-1' } as never)
  mockPrismaNotificationCreate.mockResolvedValue({} as never)
  mockPrismaSampleRequestEventFindFirst.mockResolvedValue(null)
  mockLogAudit.mockResolvedValue(undefined as never)
  mockSendEmail.mockResolvedValue({ delivered: true })
  mockCreateNotification.mockResolvedValue('notif-1')
  mockAdvanceDealStage.mockResolvedValue({ success: true })
  mockPrismaDealFindUnique.mockResolvedValue({ id: 'deal-1', stage: 'NEW', organizationId: 'org-A', name: 'Test Deal' } as never)
  mockPrismaCompanyFindFirst.mockResolvedValue({ id: 'company-1' } as never)
  mockPrismaContactFindFirst.mockResolvedValue({ id: 'contact-1', companyId: 'company-1' } as never)
  mockPrismaProductFindFirst.mockResolvedValue({ id: 'product-1' } as never)
  mockPrismaUserFindMany.mockResolvedValue([{ email: 'sample@team.com' }] as never)
  mockPrismaUserFindUnique.mockResolvedValue({ id: 'user-1', email: 'requester@test.com' } as never)
})

describe('Sample Request Service', () => {
  describe('createSampleRequest', () => {
    it('creates a sample request with items and events', async () => {
      mockDeal({ stage: 'NEW' })
      mockPrismaSampleRequestFindUnique.mockResolvedValue({
        id: 'sr-1',
        number: 1,
        organizationId: 'org-A',
        dealId: 'deal-1',
        companyId: 'company-1',
        contactId: 'contact-1',
        requestedById: 'user-1',
        customerName: 'Test Customer',
        customerLocation: 'Test Location',
        contactName: 'Test Contact',
        requestedDate: new Date(),
        validityDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        expectedDeliveryDate: null,
        instructions: null,
        deliveryAddress: null,
        selfDelivery: false,
        projectQuantity: null,
        projectPrice: null,
        status: 'REQUESTED',
        rejectedReason: null,
        cancelledReason: null,
        docketNo: null,
        courierName: null,
        transportMode: null,
        dispatchedAt: null,
        dispatchedById: null,
        reachedAt: null,
        teamNotifiedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        requestedById: 'user-1',
        dealId: 'deal-1',
        items: [],
        events: [],
      } as never)

      const input = {
        dealId: 'deal-1',
        customerName: 'Test Customer',
        customerLocation: 'Test Location',
        contactName: 'Test Contact',
        requestedDate: new Date(),
        validityDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        items: [
          { productId: 'product-1', productName: 'Product 1', supplierGroup: 'Group A', quantity: 10, uom: 'kg', batchCount: 1, price: 100 },
        ],
      }

      const result = await createSampleRequest(input, actor)

      expect(result.customerName).toBe('Test Customer')
      expect(result.status).toBe('REQUESTED')
      expect(mockPrismaSampleRequestCreate).toHaveBeenCalled()
      expect(mockPrismaSampleRequestCreate.mock.calls[0][0].data.items.create).toHaveLength(1)
      expect(mockPrismaSampleRequestCreate.mock.calls[0][0].data.items.create[0].amount).toBe(1000)
      expect(mockPrismaSampleRequestEventCreate).toHaveBeenCalled()
      expect(mockPrismaActivityCreate).toHaveBeenCalled()
      expect(mockAdvanceDealStage).toHaveBeenCalledWith(expect.objectContaining({ toStage: 'REQUESTED' }))
    })

    it('rejects creation when a product is inactive or missing', async () => {
      mockDeal()
      mockPrismaProductFindFirst.mockResolvedValue(null)

      await expect(createSampleRequest({
        dealId: 'deal-1',
        customerName: 'Test Customer',
        requestedDate: new Date(),
        validityDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        items: [{ productId: 'product-1', productName: 'Product 1', quantity: 1, uom: 'kg' }],
      }, actor)).rejects.toThrow('Product product-1 not found or is inactive')
    })

    it('rejects creation of a free-text line', async () => {
      mockDeal()

      await expect(createSampleRequest({
        dealId: 'deal-1',
        customerName: 'Test Customer',
        requestedDate: new Date(),
        validityDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        items: [{ productName: 'Free Text Product', quantity: 1, uom: 'kg' }],
      }, actor)).rejects.toThrow('Product is required for every line')
    })

    it('rejects creation when deal not found or not accessible', async () => {
      mockPrismaDealFindFirst.mockResolvedValue(null)

      const input = {
        dealId: 'deal-1',
        customerName: 'Test Customer',
        requestedDate: new Date(),
        validityDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        items: [{ productName: 'Product 1', quantity: 10, uom: 'kg' }],
      }

      await expect(createSampleRequest(input, actor)).rejects.toThrow('Deal not found or not accessible')
    })

    it('rejects creation when validity date is before requested date', async () => {
      mockDeal()

      const input = {
        dealId: 'deal-1',
        customerName: 'Test Customer',
        requestedDate: new Date(),
        validityDate: new Date(Date.now() - 24 * 60 * 60 * 1000), // yesterday
        items: [{ productName: 'Product 1', quantity: 10, uom: 'kg' }],
      }

      await expect(createSampleRequest(input, actor)).rejects.toThrow('Validity date must not be before requested date')
    })

    it('rejects creation when item quantity is not positive', async () => {
      mockDeal()

      const input = {
        dealId: 'deal-1',
        customerName: 'Test Customer',
        requestedDate: new Date(),
        validityDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        items: [{ productName: 'Product 1', quantity: 0, uom: 'kg' }],
      }

      await expect(createSampleRequest(input, actor)).rejects.toThrow('Item quantity must be greater than 0')
    })

    it('calculates amount server-side and ignores client totals', async () => {
      mockDeal()
      mockPrismaSampleRequestFindUnique.mockResolvedValue({
        id: 'sr-1',
        number: 1,
        organizationId: 'org-A',
        dealId: 'deal-1',
        companyId: 'company-1',
        contactId: 'contact-1',
        requestedById: 'user-1',
        customerName: 'Test Customer',
        customerLocation: 'Test Location',
        contactName: 'Test Contact',
        requestedDate: new Date(),
        validityDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        expectedDeliveryDate: null,
        instructions: null,
        deliveryAddress: null,
        selfDelivery: false,
        projectQuantity: null,
        projectPrice: null,
        status: 'REQUESTED',
        rejectedReason: null,
        cancelledReason: null,
        docketNo: null,
        courierName: null,
        transportMode: null,
        dispatchedAt: null,
        dispatchedById: null,
        reachedAt: null,
        teamNotifiedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        requestedById: 'user-1',
        dealId: 'deal-1',
        items: [],
        events: [],
      } as never)

      const input = {
        dealId: 'deal-1',
        customerName: 'Test Customer',
        requestedDate: new Date(),
        validityDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        items: [{ productId: 'product-1', productName: 'Product 1', quantity: 10, uom: 'kg', batchCount: 2, price: 100, amount: 5000 }], // Client sends wrong amount
      }

      await createSampleRequest(input, actor)

      const createCall = mockPrismaSampleRequestCreate.mock.calls[0][0]
      expect(createCall.data.items.create[0].amount).toBe(2000) // 10 × 2 batches × 100 = 2000, not 5000
    })

    it('sends email to sample team and sets teamNotifiedAt on success', async () => {
      mockDeal()
      mockPrismaSampleRequestFindUnique.mockResolvedValue({
        id: 'sr-1',
        number: 1,
        organizationId: 'org-A',
        dealId: 'deal-1',
        companyId: 'company-1',
        contactId: 'contact-1',
        requestedById: 'user-1',
        customerName: 'Test Customer',
        customerLocation: 'Test Location',
        contactName: 'Test Contact',
        requestedDate: new Date(),
        validityDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        expectedDeliveryDate: null,
        instructions: null,
        deliveryAddress: null,
        selfDelivery: false,
        projectQuantity: null,
        projectPrice: null,
        status: 'REQUESTED',
        rejectedReason: null,
        cancelledReason: null,
        docketNo: null,
        courierName: null,
        transportMode: null,
        dispatchedAt: null,
        dispatchedById: null,
        reachedAt: null,
        teamNotifiedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        requestedById: 'user-1',
        dealId: 'deal-1',
        items: [],
        events: [],
      } as never)
      mockPrismaUserFindMany.mockResolvedValue([{ email: 'sample1@team.com' }, { email: 'sample2@team.com' }] as never)

      await createSampleRequest({
        dealId: 'deal-1',
        customerName: 'Test Customer',
        requestedDate: new Date(),
        validityDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        items: [{ productId: 'product-1', productName: 'Product 1', quantity: 10, uom: 'kg' }],
      }, actor)

      expect(mockSendEmail).toHaveBeenCalledTimes(2)
      expect(mockPrismaSampleRequestUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'sr-1' }, data: { teamNotifiedAt: expect.any(Date) } })
      )
    })

    it('does not roll back request when email fails', async () => {
      mockDeal()
      mockPrismaSampleRequestFindUnique.mockResolvedValue({
        id: 'sr-1',
        number: 1,
        organizationId: 'org-A',
        dealId: 'deal-1',
        companyId: 'company-1',
        contactId: 'contact-1',
        requestedById: 'user-1',
        customerName: 'Test Customer',
        customerLocation: 'Test Location',
        contactName: 'Test Contact',
        requestedDate: new Date(),
        validityDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        expectedDeliveryDate: null,
        instructions: null,
        deliveryAddress: null,
        selfDelivery: false,
        projectQuantity: null,
        projectPrice: null,
        status: 'REQUESTED',
        rejectedReason: null,
        cancelledReason: null,
        docketNo: null,
        courierName: null,
        transportMode: null,
        dispatchedAt: null,
        dispatchedById: null,
        reachedAt: null,
        teamNotifiedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        requestedById: 'user-1',
        dealId: 'deal-1',
        items: [],
        events: [],
      } as never)
      mockSendEmail.mockRejectedValue(new Error('SMTP failed'))

      const result = await createSampleRequest({
        dealId: 'deal-1',
        customerName: 'Test Customer',
        requestedDate: new Date(),
        validityDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        items: [{ productId: 'product-1', productName: 'Product 1', quantity: 10, uom: 'kg' }],
      }, actor)

      expect(result.id).toBe('sr-1')
      expect(mockPrismaSampleRequestUpdate).not.toHaveBeenCalledWith(
        expect.objectContaining({ data: { teamNotifiedAt: expect.any(Date) } })
      )
    })
  })

  describe('updateSampleRequest', () => {
    it('updates sample request in REQUESTED status', async () => {
      mockSampleRequest({ status: 'REQUESTED', requestedById: 'user-1' })
      mockPrismaSampleRequestFindUnique.mockResolvedValue({
        id: 'sr-1',
        number: 1,
        organizationId: 'org-A',
        dealId: 'deal-1',
        companyId: 'company-1',
        contactId: 'contact-1',
        requestedById: 'user-1',
        customerName: 'Updated Customer',
        customerLocation: 'Test Location',
        contactName: 'Test Contact',
        requestedDate: new Date(),
        validityDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        expectedDeliveryDate: null,
        instructions: null,
        deliveryAddress: null,
        selfDelivery: false,
        projectQuantity: null,
        projectPrice: null,
        status: 'REQUESTED',
        rejectedReason: null,
        cancelledReason: null,
        docketNo: null,
        courierName: null,
        transportMode: null,
        dispatchedAt: null,
        dispatchedById: null,
        reachedAt: null,
        teamNotifiedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        requestedById: 'user-1',
        dealId: 'deal-1',
        items: [],
        events: [],
      } as never)
      mockPrismaSampleRequestUpdate.mockResolvedValue({} as never)

      const result = await updateSampleRequest('sr-1', { customerName: 'Updated Customer' }, actor)

      expect(result.customerName).toBe('Updated Customer')
    })

    it('calculates item amounts with batch count when updating items', async () => {
      mockSampleRequest({ status: 'REQUESTED', requestedById: 'user-1' })
      mockPrismaSampleRequestUpdate.mockResolvedValue({} as never)
      mockPrismaSampleRequestFindUnique.mockResolvedValue({} as never)

      await updateSampleRequest('sr-1', {
        items: [{ productId: 'product-1', productName: 'Product 1', quantity: 10, uom: 'kg', batchCount: 2, price: 100 }],
      }, actor)

      expect(mockPrismaSampleItemCreateMany).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.arrayContaining([
          expect.objectContaining({ batchCount: 2, amount: 2000 }),
        ]),
      }))
    })

    it('allows an unchanged legacy free-text line when updating', async () => {
      mockSampleRequest({
        status: 'REQUESTED',
        requestedById: 'user-1',
        items: [{ id: 'item-1', productId: null, productName: 'Old Free Text', quantity: 1, uom: 'kg', batchCount: 1, price: null }],
      })
      mockPrismaSampleRequestUpdate.mockResolvedValue({} as never)
      mockPrismaSampleRequestFindUnique.mockResolvedValue({} as never)

      await updateSampleRequest('sr-1', {
        items: [{ id: 'item-1', productId: null, productName: 'Old Free Text', quantity: 1, uom: 'kg', batchCount: 1, price: null }],
      }, actor)

      expect(mockPrismaSampleRequestUpdate).toHaveBeenCalled()
    })

    it('rejects a new free-text line when updating', async () => {
      mockSampleRequest({
        status: 'REQUESTED',
        requestedById: 'user-1',
        items: [{ id: 'item-1', productId: 'product-1', productName: 'Product 1', quantity: 1, uom: 'kg', batchCount: 1, price: 100 }],
      })

      await expect(updateSampleRequest('sr-1', {
        items: [
          { id: 'item-1', productId: 'product-1', productName: 'Product 1', quantity: 1, uom: 'kg', batchCount: 1, price: 100 },
          { id: 'item-2', productId: null, productName: 'New Free Text', quantity: 1, uom: 'kg', batchCount: 1, price: null },
        ],
      }, actor)).rejects.toThrow('Product is required for every line')
    })

    it('rejects update when status is not REQUESTED or PENDING_APPROVAL', async () => {
      mockSampleRequest({ status: 'DISPATCHED', requestedById: 'user-1' })

      await expect(updateSampleRequest('sr-1', { customerName: 'Updated' }, actor)).rejects.toThrow('can only be edited in REQUESTED or PENDING_APPROVAL status')
    })

    it('rejects update when validity date is before requested date', async () => {
      mockSampleRequest({ status: 'REQUESTED', requestedById: 'user-1', requestedDate: new Date() })

      await expect(updateSampleRequest('sr-1', {
        validityDate: new Date(Date.now() - 24 * 60 * 60 * 1000),
        requestedDate: new Date(),
      }, actor)).rejects.toThrow('Validity date must not be before requested date')
    })
  })

  describe('takeUpSampleAction', () => {
    it('allows SAMPLE_TEAM to take up REQUESTED request with an estimated dispatch date', async () => {
      const estimatedDispatchDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
      mockSampleRequestFindFirst({ status: 'REQUESTED' })
      mockPrismaSampleRequestFindUnique.mockResolvedValue({
        id: 'sr-1',
        number: 1,
        organizationId: 'org-A',
        dealId: 'deal-1',
        companyId: 'company-1',
        contactId: 'contact-1',
        requestedById: 'user-1',
        customerName: 'Test Customer',
        customerLocation: 'Test Location',
        contactName: 'Test Contact',
        requestedDate: new Date(),
        validityDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        expectedDeliveryDate: null,
        estimatedDispatchDate: new Date(`${estimatedDispatchDate}T00:00:00.000Z`),
        instructions: null,
        deliveryAddress: null,
        selfDelivery: false,
        projectQuantity: null,
        projectPrice: null,
        status: 'TEAM_IN_PROCESS',
        rejectedReason: null,
        cancelledReason: null,
        docketNo: null,
        courierName: null,
        transportMode: null,
        dispatchedAt: null,
        dispatchedById: null,
        reachedAt: null,
        teamNotifiedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        requestedById: 'user-1',
        dealId: 'deal-1',
        items: [],
        events: [],
        deal: { id: 'deal-1', owner: { id: 'owner-1', name: 'Deal Owner', email: 'owner@test.com' } },
        requestedBy: { id: 'user-1', name: 'Test User', email: 'requester@test.com' },
        contact: { email: 'contact@test.com' },
      } as never)
      mockPrismaSampleRequestUpdate.mockResolvedValue({} as never)

      const result = await takeUpSampleAction('sr-1', { estimatedDispatchDate, remark: 'Stock ready' }, sampleActor)

      expect(result.status).toBe('TEAM_IN_PROCESS')
      expect(result.mailWarning).toBeUndefined()
      expect(mockPrismaSampleRequestUpdate).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({
          status: 'TEAM_IN_PROCESS',
          estimatedDispatchDate: expect.any(Date),
        }),
      }))
      expect(mockSendEmail).toHaveBeenCalledWith(expect.objectContaining({
        to: 'owner@test.com',
        cc: 'contact@test.com,requester@test.com',
        subject: 'Sample in process: SR-000001 - Test Customer',
      }))
    })

    it('keeps the take-up date and returns a warning when the mail fails', async () => {
      const estimatedDispatchDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
      mockSampleRequestFindFirst({ status: 'REQUESTED' })
      mockSampleRequestFindUnique({
        status: 'TEAM_IN_PROCESS',
        estimatedDispatchDate: new Date(`${estimatedDispatchDate}T00:00:00.000Z`),
      })
      mockSendEmail.mockResolvedValue({ delivered: false })

      const result = await takeUpSampleAction('sr-1', { estimatedDispatchDate }, sampleActor)

      expect(result.status).toBe('TEAM_IN_PROCESS')
      expect(result.mailWarning).toContain('could not be sent')
      expect(mockPrismaSampleRequestUpdate).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ status: 'TEAM_IN_PROCESS' }),
      }))
    })

    it('rejects take up with a past estimated dispatch date', async () => {
      mockSampleRequestFindFirst({ status: 'REQUESTED' })

      await expect(takeUpSampleAction('sr-1', { estimatedDispatchDate: '2020-01-01' }, sampleActor))
        .rejects.toThrow('cannot be in the past')
      expect(mockPrismaSampleRequestUpdate).not.toHaveBeenCalled()
    })

    it('rejects take up by non-SAMPLE_TEAM', async () => {
      mockSampleRequestFindFirst({ status: 'REQUESTED' })

      await expect(takeUpSampleAction('sr-1', { estimatedDispatchDate: '2027-01-15' }, actor))
        .rejects.toThrow('Insufficient permissions')
      expect(mockPrismaSampleRequestUpdate).not.toHaveBeenCalled()
    })
  })

  describe('changeSampleDispatchDateAction', () => {
    it('changes the estimated dispatch date for TEAM_IN_PROCESS and notifies the sales person', async () => {
      const oldDate = new Date('2026-12-28T00:00:00.000Z')
      const newDate = new Date('2027-01-15T00:00:00.000Z')
      mockSampleRequestFindFirst({ status: 'TEAM_IN_PROCESS', estimatedDispatchDate: oldDate })
      mockSampleRequestFindUnique({ status: 'TEAM_IN_PROCESS', estimatedDispatchDate: newDate })

      const result = await changeSampleDispatchDateAction(
        'sr-1',
        { estimatedDispatchDate: '2027-01-15', remark: 'Stock arrived' },
        sampleActor
      )

      expect(result.status).toBe('TEAM_IN_PROCESS')
      expect(result.mailWarning).toBeUndefined()
      expect(mockPrismaSampleRequestUpdate).toHaveBeenCalledWith(expect.objectContaining({
        where: expect.objectContaining({ id: 'sr-1', estimatedDispatchDate: oldDate }),
        data: expect.objectContaining({ estimatedDispatchDate: newDate }),
      }))
      expect(mockSendEmail).toHaveBeenCalledWith(expect.objectContaining({
        to: 'owner@test.com',
        cc: 'contact@test.com,requester@test.com',
        subject: 'Sample dispatch date updated: SR-000001 - Test Customer',
      }))
      expect(mockCreateNotification).toHaveBeenCalledWith(expect.objectContaining({
        userId: 'owner-1',
        type: 'SAMPLE_UPDATE',
        title: 'Sample dispatch date changed',
      }))
      expect(mockCreateNotification).toHaveBeenCalledWith(expect.objectContaining({
        userId: 'user-1',
        type: 'SAMPLE_UPDATE',
        title: 'Sample dispatch date changed',
      }))
    })

    it('adds an estimated dispatch date when none is set', async () => {
      const newDate = new Date('2027-01-15T00:00:00.000Z')
      mockSampleRequestFindFirst({ status: 'TEAM_IN_PROCESS', estimatedDispatchDate: null })
      mockSampleRequestFindUnique({ status: 'TEAM_IN_PROCESS', estimatedDispatchDate: newDate })

      const result = await changeSampleDispatchDateAction(
        'sr-1',
        { estimatedDispatchDate: '2027-01-15', remark: 'Date confirmed' },
        sampleActor
      )

      expect(result.status).toBe('TEAM_IN_PROCESS')
      expect(mockPrismaSampleRequestUpdate).toHaveBeenCalledWith(expect.objectContaining({
        where: expect.objectContaining({ id: 'sr-1', estimatedDispatchDate: null }),
        data: expect.objectContaining({ estimatedDispatchDate: newDate }),
      }))
    })

    it('rejects a date change by a user outside SAMPLE_TEAM/ADMIN/SUPER_ADMIN', async () => {
      mockSampleRequestFindFirst({ status: 'TEAM_IN_PROCESS', estimatedDispatchDate: new Date('2026-12-28T00:00:00.000Z') })

      await expect(changeSampleDispatchDateAction('sr-1', { estimatedDispatchDate: '2027-01-15', remark: 'Stock arrived' }, actor))
        .rejects.toThrow('Insufficient permissions')
      expect(mockPrismaSampleRequestUpdate).not.toHaveBeenCalled()
    })

    it('keeps the updated date and returns a warning when the change mail fails', async () => {
      const newDate = new Date('2027-01-15T00:00:00.000Z')
      mockSampleRequestFindFirst({ status: 'TEAM_IN_PROCESS', estimatedDispatchDate: new Date('2026-12-28T00:00:00.000Z') })
      mockSampleRequestFindUnique({ status: 'TEAM_IN_PROCESS', estimatedDispatchDate: newDate })
      mockSendEmail.mockResolvedValue({ delivered: false })

      const result = await changeSampleDispatchDateAction(
        'sr-1',
        { estimatedDispatchDate: '2027-01-15', remark: 'Stock arrived' },
        sampleActor
      )

      expect(result.status).toBe('TEAM_IN_PROCESS')
      expect(result.mailWarning).toContain('could not be sent')
      expect(mockPrismaSampleRequestUpdate).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ estimatedDispatchDate: newDate }),
      }))
    })

    it('rejects a date change without a remark', async () => {
      mockSampleRequestFindFirst({ status: 'TEAM_IN_PROCESS', estimatedDispatchDate: new Date('2026-12-28T00:00:00.000Z') })

      await expect(changeSampleDispatchDateAction('sr-1', { estimatedDispatchDate: '2027-01-15', remark: '   ' }, sampleActor))
        .rejects.toThrow('Remark is required')
      expect(mockPrismaSampleRequestUpdate).not.toHaveBeenCalled()
    })

    it('rejects a date change outside TEAM_IN_PROCESS', async () => {
      mockSampleRequestFindFirst({ status: 'REQUESTED', estimatedDispatchDate: null })

      await expect(changeSampleDispatchDateAction('sr-1', { estimatedDispatchDate: '2027-01-15', remark: 'Stock arrived' }, sampleActor))
        .rejects.toThrow('can only be changed while the sample is in process')
      expect(mockPrismaSampleRequestUpdate).not.toHaveBeenCalled()
    })

    it('rejects a past estimated dispatch date', async () => {
      mockSampleRequestFindFirst({ status: 'TEAM_IN_PROCESS', estimatedDispatchDate: new Date('2026-12-28T00:00:00.000Z') })

      await expect(changeSampleDispatchDateAction('sr-1', { estimatedDispatchDate: '2020-01-01', remark: 'Stock arrived' }, sampleActor))
        .rejects.toThrow('cannot be in the past')
      expect(mockPrismaSampleRequestUpdate).not.toHaveBeenCalled()
    })

    it('resends the latest dispatch date change', async () => {
      mockSampleRequestFindFirst({ status: 'TEAM_IN_PROCESS', estimatedDispatchDate: new Date('2027-01-15T00:00:00.000Z') })
      mockPrismaSampleRequestEventFindFirst.mockResolvedValue({
        id: 'event-1',
        note: 'Estimated dispatch date changed from 2026-12-28 to 2027-01-15: Stock arrived',
        actorName: 'Sample Team User',
      } as never)
      mockSendEmail.mockResolvedValue({ delivered: true })

      const result = await resendDispatchDateChangeMailAction('sr-1', sampleActor)

      expect(result.success).toBe(true)
      expect(mockSendEmail).toHaveBeenCalledWith(expect.objectContaining({
        subject: 'Sample dispatch date updated: SR-000001 - Test Customer',
      }))
    })
  })

  describe('dispatchSampleAction', () => {
    it('dispatches with all required fields', async () => {
      mockSampleRequestFindFirst({ status: 'TEAM_IN_PROCESS', selfDelivery: false, contact: { id: 'contact-1', name: 'Test Contact', email: 'contact@test.com' } })
      mockPrismaSampleRequestFindUnique.mockResolvedValue({
        id: 'sr-1',
        number: 1,
        organizationId: 'org-A',
        dealId: 'deal-1',
        companyId: 'company-1',
        contactId: 'contact-1',
        requestedById: 'user-1',
        customerName: 'Test Customer',
        customerLocation: 'Test Location',
        contactName: 'Test Contact',
        requestedDate: new Date(),
        validityDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        expectedDeliveryDate: null,
        instructions: null,
        deliveryAddress: null,
        selfDelivery: false,
        projectQuantity: null,
        projectPrice: null,
        status: 'DISPATCHED',
        rejectedReason: null,
        cancelledReason: null,
        docketNo: 'DN-123',
        courierName: 'Blue Dart',
        transportMode: 'Air',
        dispatchedAt: new Date(),
        dispatchedById: 'user-2',
        reachedAt: null,
        teamNotifiedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        requestedById: 'user-1',
        dealId: 'deal-1',
        items: [],
        events: [],
      } as never)
      mockPrismaSampleRequestUpdate.mockResolvedValue({} as never)
      mockPrismaUserFindUnique.mockResolvedValue({ email: 'requester@test.com' } as never)

      const result = await dispatchSampleAction('sr-1', {
        docketNo: 'DN-123',
        courierName: 'Blue Dart',
        transportMode: 'Air',
        dispatchedAt: new Date(),
      }, sampleActor)

      expect(result.status).toBe('DISPATCHED')
      expect(mockCreateNotification).toHaveBeenCalled()
      expect(mockSendEmail).toHaveBeenCalledWith(expect.objectContaining({
        to: 'contact@test.com',
        cc: 'owner@test.com,requester@test.com',
        subject: 'Your sample has been dispatched - SR-000001 | Kawman ExAct',
      }))
    })

    it('keeps the dispatch recorded when the dispatch mail fails', async () => {
      mockSampleRequestFindFirst({ status: 'TEAM_IN_PROCESS', selfDelivery: false, contact: { id: 'contact-1', name: 'Test Contact', email: 'client@test.com' } })
      mockPrismaSampleRequestFindUnique.mockResolvedValue(mockDispatchRequest())
      mockPrismaSampleRequestUpdate.mockResolvedValue({} as never)
      mockSendEmail.mockResolvedValue({ delivered: false })

      const result = await dispatchSampleAction('sr-1', {
        docketNo: 'DN-123',
        courierName: 'Blue Dart',
        transportMode: 'Air',
        dispatchedAt: new Date(),
      }, sampleActor)

      expect(result.status).toBe('DISPATCHED')
      expect(mockPrismaSampleRequestUpdate).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ status: 'DISPATCHED' }),
      }))
      expect(mockSendEmail).toHaveBeenCalled()
    })

    it('rejects dispatch without docket/courier for non-self-delivery', async () => {
      mockSampleRequestFindFirst({ status: 'TEAM_IN_PROCESS', selfDelivery: false, contact: { id: 'contact-1', name: 'Test Contact', email: 'client@test.com' } })

      await expect(dispatchSampleAction('sr-1', {
        docketNo: '',
        courierName: '',
        transportMode: 'Air',
        dispatchedAt: new Date(),
      }, sampleActor)).rejects.toThrow('Dispatch requires docket number, courier name, and transport mode')
    })

    it('allows self-delivery without docket/courier but requires transport mode', async () => {
      mockSampleRequestFindFirst({ status: 'TEAM_IN_PROCESS', selfDelivery: true })
      mockPrismaSampleRequestFindUnique.mockResolvedValue({
        id: 'sr-1',
        number: 1,
        organizationId: 'org-A',
        dealId: 'deal-1',
        companyId: 'company-1',
        contactId: 'contact-1',
        requestedById: 'user-1',
        customerName: 'Test Customer',
        customerLocation: 'Test Location',
        contactName: 'Test Contact',
        requestedDate: new Date(),
        validityDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        expectedDeliveryDate: null,
        instructions: null,
        deliveryAddress: null,
        selfDelivery: true,
        projectQuantity: null,
        projectPrice: null,
        status: 'DISPATCHED',
        rejectedReason: null,
        cancelledReason: null,
        docketNo: '',
        courierName: '',
        transportMode: 'Self Pickup',
        dispatchedAt: new Date(),
        dispatchedById: 'user-2',
        reachedAt: null,
        teamNotifiedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        requestedById: 'user-1',
        dealId: 'deal-1',
        items: [],
        events: [],
      } as never)
      mockPrismaSampleRequestUpdate.mockResolvedValue({} as never)

      const result = await dispatchSampleAction('sr-1', {
        docketNo: '',
        courierName: '',
        transportMode: 'Self Pickup',
        dispatchedAt: new Date(),
      }, sampleActor)

      expect(result.status).toBe('DISPATCHED')
    })

    it('rejects self-delivery without transport mode', async () => {
      mockSampleRequestFindFirst({ status: 'TEAM_IN_PROCESS', selfDelivery: true })

      await expect(dispatchSampleAction('sr-1', {
        docketNo: '',
        courierName: '',
        transportMode: '',
        dispatchedAt: new Date(),
      }, sampleActor)).rejects.toThrow('Self-delivery requires transport mode')
    })
  })

  describe('markSampleReachedAction', () => {
    it('marks DISPATCHED request as REACHED and advances deal to IN_PROCESS/REACHED', async () => {
      mockSampleRequestFindFirst({ status: 'DISPATCHED', dealId: 'deal-1' })
      mockPrismaSampleRequestFindUnique.mockResolvedValue({
        id: 'sr-1',
        number: 1,
        organizationId: 'org-A',
        dealId: 'deal-1',
        companyId: 'company-1',
        contactId: 'contact-1',
        requestedById: 'user-1',
        customerName: 'Test Customer',
        customerLocation: 'Test Location',
        contactName: 'Test Contact',
        requestedDate: new Date(),
        validityDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        expectedDeliveryDate: null,
        instructions: null,
        deliveryAddress: null,
        selfDelivery: false,
        projectQuantity: null,
        projectPrice: null,
        status: 'REACHED',
        rejectedReason: null,
        cancelledReason: null,
        docketNo: 'DN-123',
        courierName: 'Blue Dart',
        transportMode: 'Air',
        dispatchedAt: new Date(),
        dispatchedById: 'user-2',
        reachedAt: new Date(),
        teamNotifiedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        requestedById: 'user-1',
        dealId: 'deal-1',
        items: [],
        events: [],
      } as never)
      mockPrismaSampleRequestUpdate.mockResolvedValue({} as never)

      const result = await markSampleReachedAction('sr-1', sampleActor)

      expect(result.status).toBe('REACHED')
      expect(mockAdvanceDealStage).toHaveBeenCalledWith(expect.objectContaining({
        toStage: 'IN_PROCESS',
        subStatus: 'REACHED',
      }))
    })

    it('rejects marking REACHED from non-DISPATCHED status', async () => {
      mockSampleRequestFindFirst({ status: 'TEAM_IN_PROCESS' })

      await expect(markSampleReachedAction('sr-1', sampleActor)).rejects.toThrow()
    })
  })

  describe('rejectSampleAction', () => {
    it('rejects REQUESTED/TEAM_IN_PROCESS with reason', async () => {
      mockSampleRequestFindFirst({ status: 'TEAM_IN_PROCESS' })
      mockPrismaSampleRequestFindUnique.mockResolvedValue({
        id: 'sr-1',
        number: 1,
        organizationId: 'org-A',
        dealId: 'deal-1',
        companyId: 'company-1',
        contactId: 'contact-1',
        requestedById: 'user-1',
        customerName: 'Test Customer',
        customerLocation: 'Test Location',
        contactName: 'Test Contact',
        requestedDate: new Date(),
        validityDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        expectedDeliveryDate: null,
        instructions: null,
        deliveryAddress: null,
        selfDelivery: false,
        projectQuantity: null,
        projectPrice: null,
        status: 'REJECTED',
        rejectedReason: 'Customer not interested',
        cancelledReason: null,
        docketNo: null,
        courierName: null,
        transportMode: null,
        dispatchedAt: null,
        dispatchedById: null,
        reachedAt: null,
        teamNotifiedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        requestedById: 'user-1',
        dealId: 'deal-1',
        items: [],
        events: [],
      } as never)
      mockPrismaSampleRequestUpdate.mockResolvedValue({} as never)

      const result = await rejectSampleAction('sr-1', 'Customer not interested', sampleActor)

      expect(result.status).toBe('REJECTED')
    })

    it('requires reason for rejection', async () => {
      mockSampleRequestFindFirst({ status: 'TEAM_IN_PROCESS' })

      await expect(rejectSampleAction('sr-1', '', sampleActor)).rejects.toThrow('requires a reason')
    })
  })

  describe('cancelSampleAction', () => {
    it('allows requester to cancel REQUESTED with reason', async () => {
      mockSampleRequestFindFirst({ status: 'REQUESTED', requestedById: 'user-1' })
      mockPrismaSampleRequestFindUnique.mockResolvedValue({
        id: 'sr-1',
        number: 1,
        organizationId: 'org-A',
        dealId: 'deal-1',
        companyId: 'company-1',
        contactId: 'contact-1',
        requestedById: 'user-1',
        customerName: 'Test Customer',
        customerLocation: 'Test Location',
        contactName: 'Test Contact',
        requestedDate: new Date(),
        validityDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        expectedDeliveryDate: null,
        instructions: null,
        deliveryAddress: null,
        selfDelivery: false,
        projectQuantity: null,
        projectPrice: null,
        status: 'CANCELLED',
        rejectedReason: null,
        cancelledReason: 'No longer needed',
        docketNo: null,
        courierName: null,
        transportMode: null,
        dispatchedAt: null,
        dispatchedById: null,
        reachedAt: null,
        teamNotifiedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        requestedById: 'user-1',
        dealId: 'deal-1',
        items: [],
        events: [],
      } as never)
      mockPrismaSampleRequestUpdate.mockResolvedValue({} as never)

      const result = await cancelSampleAction('sr-1', 'No longer needed', actor)

      expect(result.status).toBe('CANCELLED')
    })

    it('allows SAMPLE_TEAM to cancel', async () => {
      mockSampleRequestFindFirst({ status: 'REQUESTED', requestedById: 'user-1' })
      mockPrismaSampleRequestFindUnique.mockResolvedValue({
        id: 'sr-1',
        number: 1,
        organizationId: 'org-A',
        dealId: 'deal-1',
        companyId: 'company-1',
        contactId: 'contact-1',
        requestedById: 'user-1',
        customerName: 'Test Customer',
        customerLocation: 'Test Location',
        contactName: 'Test Contact',
        requestedDate: new Date(),
        validityDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        expectedDeliveryDate: null,
        instructions: null,
        deliveryAddress: null,
        selfDelivery: false,
        projectQuantity: null,
        projectPrice: null,
        status: 'CANCELLED',
        rejectedReason: null,
        cancelledReason: 'Team cancelled',
        docketNo: null,
        courierName: null,
        transportMode: null,
        dispatchedAt: null,
        dispatchedById: null,
        reachedAt: null,
        teamNotifiedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        requestedById: 'user-1',
        dealId: 'deal-1',
        items: [],
        events: [],
      } as never)
      mockPrismaSampleRequestUpdate.mockResolvedValue({} as never)

      const result = await cancelSampleAction('sr-1', 'Team cancelled', sampleActor)

      expect(result.status).toBe('CANCELLED')
    })

    it('rejects cancel without reason', async () => {
      mockSampleRequestFindFirst({ status: 'REQUESTED', requestedById: 'user-1' })

      await expect(cancelSampleAction('sr-1', '', actor)).rejects.toThrow('requires a reason')
    })

    it('rejects cancel by user without permission', async () => {
      mockSampleRequestFindFirst({ status: 'REQUESTED', requestedById: 'user-2' })
      const noPermActor = { ...actor, roles: ['VIEWER'] }

      await expect(cancelSampleAction('sr-1', 'reason', noPermActor)).rejects.toThrow('permission')
    })
  })

  describe('getSampleRequestsPage', () => {
    it('returns paginated requests with filters', async () => {
      mockPrismaSampleRequestFindMany.mockResolvedValue([{ id: 'sr-1', number: 1, status: 'REQUESTED' }] as never)
      mockPrismaSampleRequestCount.mockResolvedValue(1)

      const result = await getSampleRequestsPage({ status: 'REQUESTED' }, 1, 25, actor)

      expect(result.requests).toHaveLength(1)
      expect(result.total).toBe(1)
      expect(result.page).toBe(1)
    })

    it('applies period filter for monthly', async () => {
      mockPrismaSampleRequestFindMany.mockResolvedValue([])
      mockPrismaSampleRequestCount.mockResolvedValue(0)

      await getSampleRequestsPage({ period: 'monthly', year: 2024, month: 1 }, 1, 25, actor)

      expect(mockPrismaSampleRequestFindMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            createdAt: { gte: expect.any(Date) },
          }),
        })
      )
    })

    it('applies product filter', async () => {
      mockPrismaSampleRequestFindMany.mockResolvedValue([])
      mockPrismaSampleRequestCount.mockResolvedValue(0)

      await getSampleRequestsPage({ product: 'Product A' }, 1, 25, actor)

      expect(mockPrismaSampleRequestFindMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            items: { some: { productName: { contains: 'Product A', mode: 'insensitive' } } },
          }),
        })
      )
    })
  })

  describe('getSampleStatusCounts', () => {
    it('returns counts grouped by status', async () => {
      mockPrismaSampleRequestGroupBy.mockResolvedValue([
        { status: 'REQUESTED', _count: { _all: 5 } },
        { status: 'DISPATCHED', _count: { _all: 3 } },
      ] as never)

      const result = await getSampleStatusCounts({}, actor)

      expect(result.REQUESTED).toBe(5)
      expect(result.DISPATCHED).toBe(3)
      expect(result.total).toBe(8)
    })
  })

  describe('getSampleRequestsForDeal', () => {
    it('returns active requests for a deal', async () => {
      mockPrismaSampleRequestFindMany.mockResolvedValue([
        { id: 'sr-1', status: 'REQUESTED' },
        { id: 'sr-2', status: 'DISPATCHED' },
      ] as never)

      const result = await getSampleRequestsForDeal('deal-1', actor)

      expect(result).toHaveLength(2)
      expect(mockPrismaSampleRequestFindMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            dealId: 'deal-1',
            status: { notIn: ['CANCELLED', 'REJECTED'] },
          }),
        })
      )
    })
  })
})

describe('Sample Status Engine', () => {

  describe('canTransition', () => {
    it('allows REQUESTED -> TEAM_IN_PROCESS for SAMPLE_TEAM', () => {
      expect(canTransition('REQUESTED', 'TEAM_IN_PROCESS', ['SAMPLE_TEAM'])).toEqual({ ok: true })
    })

    it('allows REQUESTED -> CANCELLED for SALES_EXECUTIVE with reason', () => {
      expect(canTransition('REQUESTED', 'CANCELLED', ['SALES_EXECUTIVE'], { hasReason: true })).toEqual({ ok: true })
    })

    it('blocks REQUESTED -> CANCELLED without reason', () => {
      expect(canTransition('REQUESTED', 'CANCELLED', ['SALES_EXECUTIVE'])).toEqual({
        ok: false,
        error: 'Moving to CANCELLED requires a reason',
      })
    })

    it('allows TEAM_IN_PROCESS -> DISPATCHED for SAMPLE_TEAM with dispatch fields', () => {
      expect(canTransition('TEAM_IN_PROCESS', 'DISPATCHED', ['SAMPLE_TEAM'], { hasDispatchFields: true })).toEqual({ ok: true })
    })

    it('blocks TEAM_IN_PROCESS -> DISPATCHED without dispatch fields', () => {
      expect(canTransition('TEAM_IN_PROCESS', 'DISPATCHED', ['SAMPLE_TEAM'])).toEqual({
        ok: false,
        error: 'Dispatch requires docket number, courier name, and transport mode',
      })
    })

    it('allows self-delivery without docket/courier but with transport mode', () => {
      expect(canTransition('TEAM_IN_PROCESS', 'DISPATCHED', ['SAMPLE_TEAM'], { hasDispatchFields: true, selfDelivery: true })).toEqual({ ok: true })
    })

    it('blocks self-delivery without transport mode', () => {
      expect(canTransition('TEAM_IN_PROCESS', 'DISPATCHED', ['SAMPLE_TEAM'], { selfDelivery: true })).toEqual({
        ok: false,
        error: 'Self-delivery requires transport mode',
      })
    })

    it('allows DISPATCHED -> REACHED for SAMPLE_TEAM', () => {
      expect(canTransition('DISPATCHED', 'REACHED', ['SAMPLE_TEAM'])).toEqual({ ok: true })
    })

    it('blocks backward transitions', () => {
      expect(canTransition('TEAM_IN_PROCESS', 'REQUESTED', ['SAMPLE_TEAM'])).toEqual({
        ok: false,
        error: 'Cannot transition from TEAM_IN_PROCESS to REQUESTED',
      })
    })

    it('blocks transitions from final statuses', () => {
      expect(canTransition('REACHED', 'DISPATCHED', ['ADMIN'])).toEqual({
        ok: false,
        error: 'Cannot transition from REACHED to DISPATCHED',
      })
    })

    it('blocks transitions without required role', () => {
      expect(canTransition('REQUESTED', 'TEAM_IN_PROCESS', ['SALES_EXECUTIVE'])).toEqual({
        ok: false,
        error: 'Insufficient permissions to move from REQUESTED to TEAM_IN_PROCESS',
      })
    })
  })

  describe('getAllowedNextStatuses', () => {
    it('returns correct statuses for SAMPLE_TEAM from REQUESTED', () => {
      expect(getAllowedNextStatuses('REQUESTED', ['SAMPLE_TEAM']).sort()).toEqual(['TEAM_IN_PROCESS', 'CANCELLED'].sort())
    })

    it('returns CANCELLED for SALES_EXECUTIVE from REQUESTED', () => {
      expect(getAllowedNextStatuses('REQUESTED', ['SALES_EXECUTIVE'])).toEqual(['CANCELLED'])
    })

    it('returns empty for final statuses', () => {
      expect(getAllowedNextStatuses('REACHED', ['SAMPLE_TEAM'])).toEqual([])
    })
  })

  describe('isFinalStatus', () => {
    it('returns true for REACHED, REJECTED, CANCELLED', () => {
      expect(isFinalStatus('REACHED')).toBe(true)
      expect(isFinalStatus('REJECTED')).toBe(true)
      expect(isFinalStatus('CANCELLED')).toBe(true)
    })

    it('returns false for non-final statuses', () => {
      expect(isFinalStatus('REQUESTED')).toBe(false)
      expect(isFinalStatus('TEAM_IN_PROCESS')).toBe(false)
      expect(isFinalStatus('DISPATCHED')).toBe(false)
    })
  })

  describe('getSampleRequestDisplayId', () => {
    it('formats number as SR-XXXXXX', () => {
      expect(getSampleRequestDisplayId(1)).toBe('SR-000001')
      expect(getSampleRequestDisplayId(42)).toBe('SR-000042')
      expect(getSampleRequestDisplayId(123456)).toBe('SR-123456')
    })
  })
})

describe('Record Scope', () => {
  it('sales user cannot create a sample request for another user\'s deal', async () => {
    mockSampleRequestFindFirst({ status: 'REQUESTED', requestedById: 'user-2' }) // Different user
    mockPrismaDealFindFirst.mockResolvedValue({
      id: 'deal-1',
      organizationId: 'org-A',
      ownerId: 'user-2',
      companyId: 'company-1',
      contactId: 'contact-1',
      stage: 'NEW',
    } as never)

    await expect(createSampleRequest({
      dealId: 'deal-1',
      customerName: 'Test',
      requestedDate: new Date(),
      validityDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      items: [{ productName: 'P1', quantity: 1, uom: 'kg' }],
    }, actor)).rejects.toThrow()
  })

  it('sales user cannot change another user\'s request', async () => {
    mockSampleRequestFindFirst({ status: 'REQUESTED', requestedById: 'user-2' })
    mockPrismaSampleRequestFindUnique.mockResolvedValue({
      id: 'sr-1',
      number: 1,
      organizationId: 'org-A',
      dealId: 'deal-1',
      companyId: 'company-1',
      contactId: 'contact-1',
      requestedById: 'user-2',
      customerName: 'Test Customer',
      customerLocation: 'Test Location',
      contactName: 'Test Contact',
      requestedDate: new Date(),
      validityDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      expectedDeliveryDate: null,
      instructions: null,
      deliveryAddress: null,
      selfDelivery: false,
      projectQuantity: null,
      projectPrice: null,
      status: 'REQUESTED',
      rejectedReason: null,
      cancelledReason: null,
      docketNo: null,
      courierName: null,
      transportMode: null,
      dispatchedAt: null,
      dispatchedById: null,
      reachedAt: null,
      teamNotifiedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      requestedById: 'user-2',
      dealId: 'deal-1',
      items: [],
      events: [],
    } as never)

    await expect(updateSampleRequest('sr-1', { customerName: 'Test' }, actor)).rejects.toThrow()
  })
})

describe('Deal from Another Organization', () => {
  it('rejects creation with deal from another organization', async () => {
    mockPrismaDealFindFirst.mockResolvedValue({
      id: 'deal-1',
      organizationId: 'org-B', // Different org
      stage: 'NEW',
    } as never)

    await expect(createSampleRequest({
      dealId: 'deal-1',
      customerName: 'Test',
      requestedDate: new Date(),
      validityDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      items: [{ productName: 'P1', quantity: 1, uom: 'kg' }],
    }, actor)).rejects.toThrow('Deal not found or not accessible')
  })
})

describe('Mail Failure Does Not Lose Request', () => {
  it('still creates request when email fails', async () => {
    mockDeal()
    mockPrismaSampleRequestFindUnique.mockResolvedValue({
      id: 'sr-1',
      number: 1,
      organizationId: 'org-A',
      dealId: 'deal-1',
      companyId: 'company-1',
      contactId: 'contact-1',
      requestedById: 'user-1',
      customerName: 'Test Customer',
      customerLocation: 'Test Location',
      contactName: 'Test Contact',
      requestedDate: new Date(),
      validityDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      expectedDeliveryDate: null,
      instructions: null,
      deliveryAddress: null,
      selfDelivery: false,
      projectQuantity: null,
      projectPrice: null,
      status: 'REQUESTED',
      rejectedReason: null,
      cancelledReason: null,
      docketNo: null,
      courierName: null,
      transportMode: null,
      dispatchedAt: null,
      dispatchedById: null,
      reachedAt: null,
      teamNotifiedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      requestedById: 'user-1',
      dealId: 'deal-1',
      items: [],
      events: [],
    } as never)
    mockSendEmail.mockRejectedValue(new Error('SMTP failed'))

    const result = await createSampleRequest({
      dealId: 'deal-1',
      customerName: 'Test Customer',
      requestedDate: new Date(),
      validityDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      items: [{ productId: 'product-1', productName: 'Product 1', quantity: 10, uom: 'kg' }],
    }, actor)

    expect(result.id).toBe('sr-1')
  })
})

describe('Server-Side Amount Calculation', () => {
  it('calculates amount = quantity × batch count × price on server', async () => {
    mockDeal()
    mockPrismaSampleRequestFindUnique.mockResolvedValue({
      id: 'sr-1',
      number: 1,
      organizationId: 'org-A',
      dealId: 'deal-1',
      companyId: 'company-1',
      contactId: 'contact-1',
      requestedById: 'user-1',
      customerName: 'Test Customer',
      customerLocation: 'Test Location',
      contactName: 'Test Contact',
      requestedDate: new Date(),
      validityDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      expectedDeliveryDate: null,
      instructions: null,
      deliveryAddress: null,
      selfDelivery: false,
      projectQuantity: null,
      projectPrice: null,
      status: 'REQUESTED',
      rejectedReason: null,
      cancelledReason: null,
      docketNo: null,
      courierName: null,
      transportMode: null,
      dispatchedAt: null,
      dispatchedById: null,
      reachedAt: null,
      teamNotifiedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      requestedById: 'user-1',
      dealId: 'deal-1',
      items: [],
      events: [],
    } as never)

    await createSampleRequest({
      dealId: 'deal-1',
      customerName: 'Test Customer',
      requestedDate: new Date(),
      validityDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      items: [{ productId: 'product-1', productName: 'Product 1', quantity: 10, uom: 'kg', batchCount: 2, price: 100 }],
    }, actor)

    const createCall = mockPrismaSampleRequestCreate.mock.calls[0][0]
    expect(createCall.data.items.create[0].amount).toBe(2000)
  })
})

describe('Dispatch Validation', () => {
  it('rejects dispatch without docket/courier for non-self-delivery', async () => {
    mockSampleRequestFindFirst({ status: 'TEAM_IN_PROCESS', selfDelivery: false, contact: { id: 'contact-1', name: 'Test Contact', email: 'client@test.com' } })

    await expect(dispatchSampleAction('sr-1', {
      docketNo: '',
      courierName: '',
      transportMode: 'Air',
      dispatchedAt: new Date(),
    }, sampleActor)).rejects.toThrow('Dispatch requires docket number, courier name, and transport mode')
  })

  it('allows self-delivery without docket/courier', async () => {
    mockSampleRequestFindFirst({ status: 'TEAM_IN_PROCESS', selfDelivery: true })
    mockPrismaSampleRequestFindUnique.mockResolvedValue({
      id: 'sr-1',
      number: 1,
      organizationId: 'org-A',
      dealId: 'deal-1',
      companyId: 'company-1',
      contactId: 'contact-1',
      requestedById: 'user-1',
      customerName: 'Test Customer',
      customerLocation: 'Test Location',
      contactName: 'Test Contact',
      requestedDate: new Date(),
      validityDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      expectedDeliveryDate: null,
      instructions: null,
      deliveryAddress: null,
      selfDelivery: true,
      projectQuantity: null,
      projectPrice: null,
      status: 'DISPATCHED',
      rejectedReason: null,
      cancelledReason: null,
      docketNo: '',
      courierName: '',
      transportMode: 'Self Pickup',
      dispatchedAt: new Date(),
      dispatchedById: 'user-2',
      reachedAt: null,
      teamNotifiedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      requestedById: 'user-1',
      dealId: 'deal-1',
      items: [],
      events: [],
    } as never)
    mockPrismaSampleRequestUpdate.mockResolvedValue({} as never)

    const result = await dispatchSampleAction('sr-1', {
      docketNo: '',
      courierName: '',
      transportMode: 'Self Pickup',
      dispatchedAt: new Date(),
    }, sampleActor)

    expect(result.status).toBe('DISPATCHED')
  })
})
