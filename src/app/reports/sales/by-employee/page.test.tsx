import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactElement } from 'react'

const m = vi.hoisted(() => ({ report: vi.fn(), permissions: [] as string[] }))

vi.mock('@/lib/session', () => ({ getSession: async () => ({ user: { permissions: m.permissions } }) }))
vi.mock('@/services/crm-reports.service', () => ({ getProductSalesByEmployee: m.report, PRODUCT_SALES_DEFAULT_WINDOW_DAYS: 30 }))
vi.mock('@/components/layout', () => ({ MainLayout: () => null }))
vi.mock('@/components/crm/page-header', () => ({ PageHeader: () => null }))
vi.mock('@/components/report-engine/export-menu', () => ({ ExportMenu: () => null }))
vi.mock('@/components/reports/product-sales-by-employee-view', () => ({ ProductSalesByEmployeeView: () => null }))
vi.mock('@/lib/report-engine/builders/product-sales', () => ({ buildProductSalesReport: () => ({}) }))

import Page from './page'

const row = { ownerId: 'u1', ownerName: 'Asha', productId: 'p1', productName: 'Zinc', quantity: 2, revenue: 100, cost: 60, profit: 40, margin: 0.4 }

// The props handed to the client view, i.e. what actually reaches the browser.
async function viewProps(params: Record<string, string>) {
  const tree = (await Page({ searchParams: Promise.resolve(params) })) as ReactElement<{ children: ReactElement<{ children: ReactElement[] }> }>
  return tree.props.children.props.children[1].props as unknown as { data: Record<string, unknown>; from: string; to: string }
}

beforeEach(() => {
  m.permissions = []
  m.report.mockReset()
  m.report.mockResolvedValue({ rows: [row], employeeTotals: [row], productTotals: [row], grandTotal: row })
})

describe('product sales page', () => {
  it('does not send cost figures to a user without reports.view_all', async () => {
    const { data } = await viewProps({})
    expect(JSON.stringify(data)).not.toMatch(/"cost":60|"profit":40|"margin":0.4/)
    expect(JSON.stringify(data)).toContain('"revenue":100')
  })

  it('sends them to a user with reports.view_all', async () => {
    m.permissions = ['reports.view_all']
    const { data } = await viewProps({})
    expect(data.grandTotal).toMatchObject({ cost: 60, profit: 40 })
  })

  it('cuts the picked days at IST midnight', async () => {
    const props = await viewProps({ from: '2027-01-01', to: '2027-01-31' })
    expect(m.report).toHaveBeenCalledWith({
      from: new Date('2026-12-31T18:30:00.000Z'),
      to: new Date('2027-01-31T18:30:00.000Z'),
    })
    expect(props).toMatchObject({ from: '2027-01-01', to: '2027-01-31' })
  })
})