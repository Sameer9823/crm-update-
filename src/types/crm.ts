// CRM domain types. Mirror prisma/schema.prisma enums/fields so the
// eventual Prisma query results can be mapped into these shapes with
// minimal translation. See src/services/{lead,company,contact,deal}.service.ts.

export type DealStage = 'NEW' | 'INTRODUCTION' | 'PROJECT_OPPORTUNITY' | 'REQUESTED' | 'IN_PROCESS' | 'APPROVED' | 'WON' | 'LOST' | 'REJECTED'
export type DealPriority = 'LOW' | 'MEDIUM' | 'HIGH'

// Lead uses the same stages as Deal since a deal IS the lead
export type LeadStatus = DealStage

export type Segment = 'NUTRACEUTICAL' | 'PHARMACEUTICAL' | 'COSMETICS' | 'FUNCTIONAL' | 'OTHER'

export const SEGMENTS: Segment[] = ['NUTRACEUTICAL', 'PHARMACEUTICAL', 'COSMETICS', 'FUNCTIONAL', 'OTHER']

export const SEGMENT_LABEL: Record<Segment, string> = {
  NUTRACEUTICAL: 'Nutraceutical',
  PHARMACEUTICAL: 'Pharmaceutical',
  COSMETICS: 'Cosmetics',
  FUNCTIONAL: 'Functional',
  OTHER: 'Other',
}

export interface Lead {
  id: string
  name: string
  company: string
  email: string
  phone: string
  source: string
  owner: string
  ownerInitials: string
  ownerId: string
  status: LeadStatus
  segment: string | null
  createdAt: string
  lastActivityAt: string
  notes: string | null
  contactPerson: string | null
  designation: string | null
  meetingDate: string | null
  meetingAt: string | null
  productsDiscussed: string[]
  customProductNames: string[]
  keyDiscussion: string | null
  requirement: string | null
  grade: string | null
  cdaStatus: string | null
  samplingStatus: string | null
  rdFeedback: string | null
  remark: string | null
  nextFollowUp: string | null
  loaStatus: string | null
  location: string | null
  region: string | null
  purposeOfVisit: string | null
}

export interface Company {
   id: string
   name: string
   industry: string
   website: string
   phone: string
   phone2: string
   email: string
   email2: string
    city: string
    state: string
    country: string
    address: string
pinCode: string
    employees: number
   revenue: number
   gstin?: string
    owner: string
   ownerInitials: string
   status: 'ACTIVE' | 'INACTIVE'
   createdAt: string
}

export interface Contact {
  id: string
  name: string
  company: string
  designation: string
  department: string
  email: string
  email2: string
  phone: string
  phone2: string
  mobile: string
mobile2: string
   address: string
   companyId?: string | null
   isPrimary?: boolean
    owner: string
  ownerInitials: string
  status: 'ACTIVE' | 'INACTIVE'
  segment: string | null
  lastActivityAt: string
}

export interface Deal {
  id: string
  projectId: number
  quotationId?: string
  name: string
  company: string
  contact: string
  value: number
  probability: number
  stage: DealStage
  owner: string
  ownerInitials: string
  expectedClose: string
  priority: DealPriority
  paymentStatus?: string
   /** Enquiry detail, merged in from the old lead form — a deal IS the lead. */
   email: string
   email2: string
   phone: string
   phone2: string
   source: string
  contactPerson: string | null
  designation: string | null
  department: string | null
  city: string | null
  country: string | null
  pinCode: string | null
  cdaStatus: string | null
  samplingStatus: string | null
  grade: string | null
  application: string | null
  applicationOther: string | null
  loaStatus: string | null
  nextFollowUp: string | null
  purposeOfVisit: string | null
  keyDiscussion: string | null
  requirement: string | null
  meetingAt: string | null
  meetingDate: string | null
  meetingMode: string | null
  rdFeedback: string | null
  remark: string | null
  productsDiscussed: string[]
  customProductNames: string[]
  createdAt: string
  lastActivityAt: string
  segment: string | null
  location: string | null
  competitorDetails: string | null
  specsUrl: string | null
  branch: string | null
  inProcessSubStatus: string | null
  subStatus: string | null
  score: number
  notes: string | null
  // Document counts
  documentCount: number
  specificationCount: number
  salesOrderCount: number
  proformaInvoiceCount: number
  // Core form fields
  qtyYr: number | null
  uom: string | null
  pricePerQty: number | null
  projectType: string | null
  customProjectType: string | null
  purposeOfProject: string | null
  customPurpose: string | null
  customApplication: string | null
  // Competitor fields
  competitorName: string | null
  competitorProduct: string | null
  competitorNotes: string | null
  competitorFiles: string[] | null
  genericName: string | null
}
