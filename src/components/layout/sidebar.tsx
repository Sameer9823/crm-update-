'use client'

import * as React from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'
import {
  LayoutDashboard,
  Bot,
  FileSearch,
  FileBarChart,
  LineChart,
  Building2,
  User,
  Handshake,
  ClipboardList,
  MapPin,
  BarChart3,
  Calendar,
  Navigation,
  UserCheck,
  ClipboardCheck,
  ShieldCheck,
  Users,
  Briefcase,
  Building,
  Plug,
  History,
  Settings,
  ChevronLeft,
  ChevronRight,
  UserCog,
  X,
  Package,
  FileText,
  FileCheck,
  FileCode,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useUIStore } from '@/stores/ui'
import { usePermissions } from '@/lib/permissions'

interface NavLeaf {
  name: string
  href: string
  icon: React.ComponentType<{ className?: string }>
  badge?: 'New'
  permission?: string
  /** Extra path prefixes that should also light this item up. Used when a
   *  segment absorbed another route (e.g. /leads lives under Projects &amp; Pipeline). */
  matchPrefixes?: string[]
}

interface NavGroup {
  label?: string
  badge?: 'New'
  items: NavLeaf[]
  /** Only rendered when the current user has one of these permissions */
  requiresAnyPermission?: string[]
}

const NAV_GROUPS: NavGroup[] = [
  {
    requiresAnyPermission: ['dashboard.view'],
    items: [{ name: 'Dashboard', href: '/dashboard', icon: LayoutDashboard, permission: 'dashboard.view' }],
  },
  {
    label: 'AI Intelligence',
    items: [
      { name: 'AI Chat', href: '/ai/chat', icon: Bot },
      { name: 'AI Summary', href: '/ai/summary', icon: FileSearch },
      { name: 'AI Reports', href: '/ai/reports', icon: FileBarChart, badge: 'New' },
      { name: 'Data Analysis', href: '/ai/data-analysis', icon: LineChart },
    ],
  },
  {
    label: 'CRM & Sales',
    badge: 'New',
    items: [
      { name: 'Companies', href: '/companies', icon: Building2 },
      { name: 'Contacts', href: '/contacts', icon: User },
      {
        name: 'Projects & Pipeline',
        href: '/deals',
        icon: Handshake,
        matchPrefixes: ['/leads'],
      },
      { name: 'Follow-ups', href: '/follow-ups', icon: ClipboardList },
      { name: 'Calendar', href: '/calendar', icon: Calendar },
      { name: 'Field Visits', href: '/field-sales', icon: MapPin },
      { name: 'Sales Reports', href: '/reports/sales', icon: BarChart3 },
      { name: 'Product Sales', href: '/reports/sales/by-employee', icon: BarChart3, badge: 'New' },
      { name: 'Project Specifications', href: '/deals/specifications', icon: FileCode, permission: 'deals.view' },
    ],
  },
  {
    label: 'Sales Orders',
    requiresAnyPermission: ['orders.view'],
    items: [
      { name: 'Sales Orders', href: '/sales-orders', icon: FileText, permission: 'orders.view' },
      { name: 'Proforma Invoices', href: '/proforma-invoices', icon: FileCode, permission: 'orders.view' },
    ],
  },
  {
    label: 'Quotes',
    requiresAnyPermission: ['quotes.view'],
    items: [
      { name: 'Quotes', href: '/quotes', icon: FileText, permission: 'quotes.view' },
      { name: 'Quote Approvals', href: '/quotes/approvals', icon: FileCheck, permission: 'quotes.approve' },
    ],
  },
  {
    label: 'Samples',
    requiresAnyPermission: ['samples.view'],
    items: [
      { name: 'Sample Requests', href: '/samples', icon: Package, permission: 'samples.view' },
    ],
  },
  {
    label: 'Field Sales',
    badge: 'New',
    items: [
      { name: 'Assigned to Me', href: '/field-sales/assigned', icon: ShieldCheck },
      { name: 'Live Map', href: '/field-sales/live-map', icon: Navigation },
      { name: "Today's Visits", href: '/field-sales/visits', icon: MapPin },
      { name: 'Check-ins', href: '/field-sales/checkins', icon: UserCheck },
      { name: 'Visit Reports', href: '/field-sales/reports', icon: ClipboardCheck },
    ],
  },
  {
    label: 'My Workspace',
    items: [
      { name: 'My Profile', href: '/dashboard/my-profile', icon: User },
      { name: 'Submit Daily Report', href: '/dashboard/daily-report', icon: ClipboardCheck },
    ],
  },
  {
    label: 'My Team',
    requiresAnyPermission: ['team.view_all'],
    items: [
      { name: 'Team Dashboard', href: '/admin/my-team', icon: Users, permission: 'team.view_all' },
      { name: 'Daily Reports', href: '/admin/my-team/reports', icon: ClipboardCheck, permission: 'team.view_all' },
      { name: 'Team Members', href: '/admin/my-team/members', icon: UserCog, permission: 'team.view_all' },
    ],
  },
  {
    label: 'Administration',
    requiresAnyPermission: ['users.view', 'roles.view', 'organizations.view', 'settings.manage'],
    items: [
      { name: 'Admin Dashboard', href: '/admin/dashboard', icon: LayoutDashboard, permission: 'dashboard.view' },
      { name: 'Users', href: '/admin/users', icon: Users, permission: 'users.view' },
      { name: 'Roles & Permissions', href: '/admin/roles', icon: Briefcase, permission: 'roles.view' },
      { name: 'Organizations', href: '/admin/organizations', icon: Building, permission: 'organizations.view' },
      { name: 'Integrations', href: '/admin/integrations', icon: Plug, permission: 'organizations.view' },
      { name: 'Departments', href: '/admin/departments', icon: Building2, permission: 'organizations.view' },
      { name: 'Teams', href: '/admin/teams', icon: Users, permission: 'organizations.view' },
      { name: 'Billing Branches', href: '/admin/billing-branches', icon: FileText, permission: 'organizations.update' },
      { name: 'Terms Templates', href: '/admin/terms-templates', icon: FileCheck, permission: 'organizations.update' },
      { name: 'Activity Logs', href: '/admin/activity', icon: History, permission: 'audit_logs.view' },
      { name: 'System Settings', href: '/admin/settings', icon: Settings, permission: 'settings.manage' },
    ],
  },
]

function NavBadge() {
  return (
    <span className="ml-auto text-[10px] font-semibold tracking-wide text-[var(--color-text-on-primary)] bg-[var(--color-primary)] border border-[var(--color-primary)] rounded px-1.5 py-0.5">
      New
    </span>
  )
}

function NavLink({
  item,
  collapsed,
  active,
  onNavigate,
}: {
  item: NavLeaf
  collapsed: boolean
  active: boolean
  onNavigate?: () => void
}) {
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      className={cn(
        'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors min-h-[40px] touch-target relative',
        active
          ? 'bg-[var(--color-bg-sidebar-active)] text-[var(--color-text-sidebar)] before:absolute before:left-0 before:top-1/2 before:-translate-y-1/2 before:h-6 before:w-[3px] before:bg-[var(--color-primary)] before:rounded-r-md'
          : 'text-[var(--color-text-sidebar)]/65 hover:bg-[var(--color-bg-sidebar-hover)] hover:text-[var(--color-text-sidebar)] active:bg-[var(--color-bg-sidebar-active)]'
      )}
      aria-current={active ? 'page' : undefined}
    >
      <item.icon className="h-[18px] w-[18px] shrink-0" />
      {!collapsed && <span className="truncate">{item.name}</span>}
      {!collapsed && item.badge && <NavBadge />}
    </Link>
  )
}

/**
 * The deepest nav href that covers the current pathname. A plain prefix match
 * lights up every ancestor — `/reports/sales/by-employee` would highlight both
 * "Product Sales" and "Sales Reports" — so only the longest match is active.
 */
function deepestActiveHref(pathname: string): string | null {
  let best: string | null = null
  for (const group of NAV_GROUPS) {
    for (const item of group.items) {
      const prefixes = [item.href, ...(item.matchPrefixes ?? [])]
      const matched = prefixes.some((p) => pathname === p || pathname.startsWith(p + '/'))
      if (!matched) continue
      const score = Math.max(...prefixes.map((p) => p.length))
      if (best === null || score > best.length) best = item.href
    }
  }
  return best
}

export function Sidebar() {
  const { sidebarCollapsed, toggleSidebar, setMobileDrawerOpen } = useUIStore()
  const { hasPermission, hasAnyPermission } = usePermissions()
  const pathname = usePathname()

  // Permission-based rendering differs between the server HTML (no session)
  // and the client, so the nav is only filtered after hydration. useSyncExternalStore
  // reports "server" during SSR and "client" after hydration without the
  // setState-in-effect (and extra render pass) that a `mounted` flag needs.
  const mounted = React.useSyncExternalStore(
    React.useCallback(() => () => {}, []),
    () => true,
    () => false
  )

  const closeDrawer = React.useCallback(() => setMobileDrawerOpen(false), [setMobileDrawerOpen])

  // Only compute visibleGroups after hydration to prevent SSR mismatch
  // During SSR, render all groups (permissions will be filtered client-side after mount)
  const visibleGroups = mounted
    ? NAV_GROUPS.filter(
        (group) => !group.requiresAnyPermission || hasAnyPermission(group.requiresAnyPermission)
      )
        .map((group) => ({
          ...group,
          items: group.items.filter((item) => !item.permission || hasPermission(item.permission)),
        }))
        .filter((group) => group.items.length > 0)
    : NAV_GROUPS

  const activeHref = deepestActiveHref(pathname)

  return (
    <aside
      className={cn(
        'flex h-full w-full flex-col bg-[var(--color-bg-sidebar)] border-r border-[var(--color-border)] lg:transition-all lg:duration-300',
        sidebarCollapsed ? 'lg:w-20' : 'lg:w-[220px]'
      )}
      aria-label="Main navigation"
    >
      <div className="flex h-16 items-center justify-between px-4 border-b border-[var(--color-border)] shrink-0">
        {!sidebarCollapsed ? (
          <Link href="/dashboard" className="flex items-center gap-2.5 min-w-0" onClick={closeDrawer}>
            <img
              src="/KAWMANLOGO.png"
              alt="Kawman ExAct Logo"
              className="h-24 w-36 shrink-0 object-contain"
            />
          </Link>
        ) : (
          <div className="h-10 w-10 rounded-full bg-gradient-to-br from-[var(--color-primary)] to-[var(--color-primary-hover)] flex items-center justify-center text-[var(--color-text-on-primary)] font-bold text-sm shadow-[0_0_16px_rgba(90,52,32,0.5)]">
            K
          </div>
        )}
        {/* Mobile: X to close */}
        <Button
          variant="ghost"
          size="icon"
          onClick={closeDrawer}
          className="lg:hidden text-[var(--color-text-sidebar)]/60 hover:text-[var(--color-text-sidebar)] h-9 w-9 shrink-0 min-h-[40px] touch-target"
          aria-label="Close menu"
        >
          <X className="h-5 w-5" />
        </Button>
        {/* Desktop: collapse toggle */}
        {!sidebarCollapsed && (
          <Button
            variant="ghost"
            size="icon"
            onClick={toggleSidebar}
            className="hidden lg:inline-flex text-[var(--color-text-sidebar)]/50 hover:text-[var(--color-text-sidebar)] h-7 w-7 min-h-[40px] touch-target"
            aria-label="Collapse sidebar"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
        )}
        {sidebarCollapsed && (
          <Button
            variant="ghost"
            size="icon"
            onClick={toggleSidebar}
            className="hidden lg:inline-flex text-[var(--color-text-sidebar)]/50 hover:text-[var(--color-text-sidebar)] h-7 w-7 mx-auto min-h-[40px] touch-target"
            aria-label="Expand sidebar"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        )}
      </div>

      {sidebarCollapsed && (
      <div className="hidden lg:flex justify-center py-2 border-b border-[var(--color-border)]">
        <Button
          variant="ghost"
          size="icon"
          onClick={toggleSidebar}
          className="text-[var(--color-text-sidebar)]/50 hover:text-[var(--color-text-sidebar)] h-7 w-7 min-h-[40px] touch-target"
          aria-label="Expand sidebar"
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
      )}

      <nav
        className="flex-1 overflow-y-auto scrollbar-hide px-3 py-4 space-y-5 overscroll-contain min-h-0"
        role="navigation"
        aria-label="Main navigation"
      >
        {visibleGroups.map((group, idx) => (
          <div key={group.label ?? `group-${idx}`}>
            {group.label && !sidebarCollapsed && (
              <div className="flex items-center px-3 mb-1.5 shrink-0">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-text-sidebar)]/35">
                  {group.label}
                </span>
                {group.badge && <NavBadge />}
              </div>
            )}
            <div className="space-y-0.5">
              {group.items.map((item) => (
                <NavLink
                  key={item.name + item.href}
                  item={item}
                  collapsed={sidebarCollapsed}
                  active={activeHref === item.href}
                  onNavigate={closeDrawer}
                />
              ))}
            </div>
          </div>
        ))}
      </nav>
    </aside>
  )
}