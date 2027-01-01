import type { RoleType } from '@/generated/prisma'

/** Every role an admin can assign. The Record type fails the build if a role is added to the schema and not here. */
const ROLES: Record<RoleType, true> = {
  SUPER_ADMIN: true,
  ADMIN: true,
  MANAGER: true,
  SALES_MANAGER: true,
  SALES_EXECUTIVE: true,
  SAMPLE_TEAM: true,
  PRODUCT_HEAD: true,
  BRANCH_HEAD: true,
  MARKETING: true,
  HR: true,
  FINANCE: true,
  VIEWER: true,
}

export const ROLE_TYPES = Object.keys(ROLES) as [RoleType, ...RoleType[]]