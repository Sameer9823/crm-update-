import { describe, it, expect } from 'vitest'
import { PERMISSIONS, ROLE_PERMISSIONS, type RoleName } from '@/lib/permissions-data'

describe('Permissions Snapshot', () => {
  const roles: RoleName[] = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'SALES_MANAGER', 'SALES_EXECUTIVE', 'MARKETING', 'HR', 'FINANCE', 'VIEWER']

  it('ROLE_PERMISSIONS matches expected structure for all roles', () => {
    for (const role of roles) {
      expect(ROLE_PERMISSIONS[role]).toBeDefined()
      expect(Array.isArray(ROLE_PERMISSIONS[role])).toBe(true)
    }
  })

  it('SUPER_ADMIN has all permissions', () => {
    const allPermNames = Object.values(PERMISSIONS).map((p) => p.name)
    for (const perm of allPermNames) {
      expect(ROLE_PERMISSIONS.SUPER_ADMIN).toContain(perm)
    }
  })

  it('SALES_EXECUTIVE has orders permissions but not cancel/view_all/export', () => {
    expect(ROLE_PERMISSIONS.SALES_EXECUTIVE).toContain('orders.view')
    expect(ROLE_PERMISSIONS.SALES_EXECUTIVE).toContain('orders.create')
    expect(ROLE_PERMISSIONS.SALES_EXECUTIVE).toContain('orders.update')
    expect(ROLE_PERMISSIONS.SALES_EXECUTIVE).not.toContain('orders.cancel')
    expect(ROLE_PERMISSIONS.SALES_EXECUTIVE).not.toContain('orders.view_all')
    expect(ROLE_PERMISSIONS.SALES_EXECUTIVE).not.toContain('orders.export')
  })

  it('SALES_MANAGER has all orders permissions', () => {
    expect(ROLE_PERMISSIONS.SALES_MANAGER).toContain('orders.view')
    expect(ROLE_PERMISSIONS.SALES_MANAGER).toContain('orders.create')
    expect(ROLE_PERMISSIONS.SALES_MANAGER).toContain('orders.update')
    expect(ROLE_PERMISSIONS.SALES_MANAGER).toContain('orders.cancel')
    expect(ROLE_PERMISSIONS.SALES_MANAGER).toContain('orders.view_all')
    expect(ROLE_PERMISSIONS.SALES_MANAGER).toContain('orders.export')
  })

  it('MANAGER has all orders permissions', () => {
    expect(ROLE_PERMISSIONS.MANAGER).toContain('orders.view')
    expect(ROLE_PERMISSIONS.MANAGER).toContain('orders.create')
    expect(ROLE_PERMISSIONS.MANAGER).toContain('orders.update')
    expect(ROLE_PERMISSIONS.MANAGER).toContain('orders.cancel')
    expect(ROLE_PERMISSIONS.MANAGER).toContain('orders.view_all')
    expect(ROLE_PERMISSIONS.MANAGER).toContain('orders.export')
  })

  it('ADMIN has all orders permissions', () => {
    expect(ROLE_PERMISSIONS.ADMIN).toContain('orders.view')
    expect(ROLE_PERMISSIONS.ADMIN).toContain('orders.create')
    expect(ROLE_PERMISSIONS.ADMIN).toContain('orders.update')
    expect(ROLE_PERMISSIONS.ADMIN).toContain('orders.cancel')
    expect(ROLE_PERMISSIONS.ADMIN).toContain('orders.view_all')
    expect(ROLE_PERMISSIONS.ADMIN).toContain('orders.export')
  })

  it('MARKETING, HR, FINANCE, VIEWER have only orders.view', () => {
    for (const role of ['MARKETING', 'HR', 'FINANCE', 'VIEWER'] as const) {
      expect(ROLE_PERMISSIONS[role]).toContain('orders.view')
      expect(ROLE_PERMISSIONS[role]).not.toContain('orders.create')
      expect(ROLE_PERMISSIONS[role]).not.toContain('orders.update')
      expect(ROLE_PERMISSIONS[role]).not.toContain('orders.cancel')
      expect(ROLE_PERMISSIONS[role]).not.toContain('orders.view_all')
      expect(ROLE_PERMISSIONS[role]).not.toContain('orders.export')
    }
  })

  it('no duplicate permissions in any role', () => {
    for (const role of Object.keys(ROLE_PERMISSIONS) as RoleName[]) {
      const perms = ROLE_PERMISSIONS[role]
      const unique = new Set(perms)
      expect(perms.length).toBe(unique.size)
    }
  })

  it('all permissions in ROLE_PERMISSIONS exist in PERMISSIONS', () => {
    const allPermNames = new Set(Object.values(PERMISSIONS).map((p) => p.name))
    for (const role of Object.keys(ROLE_PERMISSIONS) as RoleName[]) {
      for (const perm of ROLE_PERMISSIONS[role]) {
        expect(allPermNames.has(perm)).toBe(true)
      }
    }
  })

  it('MANAGER and SALES_MANAGER have expected permission differences', () => {
    // MANAGER has admin-like permissions, SALES_MANAGER has sample management permissions
    expect(ROLE_PERMISSIONS.MANAGER).toContain('settings.view')
    expect(ROLE_PERMISSIONS.MANAGER).toContain('users.view')
    expect(ROLE_PERMISSIONS.MANAGER).toContain('samples.view_all')
    expect(ROLE_PERMISSIONS.MANAGER).not.toContain('samples.create')
    expect(ROLE_PERMISSIONS.MANAGER).not.toContain('samples.update')
    expect(ROLE_PERMISSIONS.MANAGER).not.toContain('samples.cancel')

    expect(ROLE_PERMISSIONS.SALES_MANAGER).toContain('samples.create')
    expect(ROLE_PERMISSIONS.SALES_MANAGER).toContain('samples.update')
    expect(ROLE_PERMISSIONS.SALES_MANAGER).toContain('samples.cancel')
    expect(ROLE_PERMISSIONS.SALES_MANAGER).not.toContain('settings.view')
    expect(ROLE_PERMISSIONS.SALES_MANAGER).not.toContain('users.view')
    expect(ROLE_PERMISSIONS.SALES_MANAGER).not.toContain('samples.view_all')
  })
})