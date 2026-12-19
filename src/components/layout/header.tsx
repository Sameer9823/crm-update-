'use client'

import * as React from 'react'
import Link from 'next/link'
import { cn } from '@/lib/utils'
import {
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Bell,
  HelpCircle,
  Settings,
  User,
  LogOut,
  ChevronDown,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from '@/components/ui/dropdown-menu'
import { useRouter } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useShallow } from 'zustand/react/shallow'
import { useUIStore } from '@/stores/ui'
import { useSession, signOut } from '@/lib/auth-client'
import { getInitials, formatRelativeTime } from '@/lib/utils'
import { playNotificationSound } from '@/lib/notification-sound'
import { ThemeToggle } from './theme-toggle'
import { MailLink } from '@/components/ui/mail-link'

const NOTIF_COLOR: Record<string, string> = {
  NEW_LEAD: 'bg-[var(--color-primary)/15] text-[var(--color-primary)]',
  DEAL_UPDATED: 'bg-[var(--color-info-bg)] text-[var(--color-info)]',
  FOLLOW_UP_DUE: 'bg-[var(--color-warning-bg)] text-[var(--color-warning)]',
  FILE_SHARED: 'bg-[var(--color-info-bg)] text-[var(--color-info)]',
  FILE_UPLOADED: 'bg-[var(--color-info-bg)] text-[var(--color-info)]',
  AI_REPORT_READY: 'bg-[var(--color-primary)/15] text-[var(--color-primary)]',
  CHECK_IN_COMPLETED: 'bg-[var(--color-success-bg)] text-[var(--color-success)]',
  SECURITY_EVENT: 'bg-[var(--color-danger-bg)] text-[var(--color-danger)]',
  DAILY_REPORT_SUBMITTED: 'bg-[var(--color-info-bg)] text-[var(--color-info)]',
  VISIT_ASSIGNED: 'bg-[var(--color-warning-bg)] text-[var(--color-warning)]',
}

interface NotificationDTO {
  id: string
  type: string
  title: string
  message: string
  data?: { dailyReportId?: string; userId?: string; visitId?: string; assignedById?: string; scheduledAt?: string } | null
  createdAt: string
  isRead: boolean
}

function notifHref(n: NotificationDTO): string {
  if (n.type === 'VISIT_ASSIGNED' && n.data?.visitId) return '/field-sales/assigned'
  if (n.type === 'DAILY_REPORT_SUBMITTED' && n.data?.userId) return `/admin/my-team/${n.data.userId}`
  return '/notifications'
}

export function Header() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const { sidebarCollapsed, toggleSidebar, toggleMobileDrawer, toggleCommandPalette } = useUIStore(
    useShallow((s) => ({
      sidebarCollapsed: s.sidebarCollapsed,
      toggleSidebar: s.toggleSidebar,
      toggleMobileDrawer: s.toggleMobileDrawer,
      toggleCommandPalette: s.toggleCommandPalette,
    }))
  )
  const { data: session } = useSession()
  const user = session?.user

  const { data: notifications = [] } = useQuery<NotificationDTO[]>({
    queryKey: ['notifications'],
      queryFn: async () => {
        const res = await fetch('/api/notifications')
        if (!res.ok) return []
        const data = await res.json()
        return data.notifications ?? []
      },
    enabled: !!user,
    refetchInterval: 15_000,
  })

  // Play a sound when new unread notifications arrive
  const seenIdsRef = React.useRef<Set<string>>(new Set())
  React.useEffect(() => {
    if (!user) return
    const newUnread = notifications.filter((n) => !n.isRead && !seenIdsRef.current.has(n.id))
    if (newUnread.length > 0) {
      playNotificationSound()
    }
    notifications.forEach((n) => seenIdsRef.current.add(n.id))
  })

  const unreadCount = notifications.filter((n) => !n.isRead).length

  function removeNotification(id: string) {
    queryClient.setQueryData<NotificationDTO[]>(['notifications'], (prev) => (prev ? prev.filter((n) => n.id !== id) : prev))
    fetch('/api/notifications', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) })
      .then(() => queryClient.invalidateQueries({ queryKey: ['notifications'] }))
      .catch(() => queryClient.invalidateQueries({ queryKey: ['notifications'] }))
  }

  function markRead(id: string) {
    // After super admin / admin has seen and opened the notification, remove it (don't keep it as read)
    removeNotification(id)
  }

  function markAllRead() {
    if (unreadCount === 0) return
    queryClient.setQueryData<NotificationDTO[]>(['notifications'], () => [])
    fetch('/api/notifications', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) })
      .then(() => queryClient.invalidateQueries({ queryKey: ['notifications'] }))
      .catch(() => queryClient.invalidateQueries({ queryKey: ['notifications'] }))
  }

  async function handleLogout() {
    // End field session: mark live location stopped so map drops pin promptly (also clears throttle)
    try {
      await fetch('/api/field-sales/live-location', { method: 'DELETE' })
    } catch {}
    try {
      localStorage.removeItem('fieldTrackingEnabled')
    } catch {}
    await signOut()
    router.push('/login')
    router.refresh()
  }

  React.useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        toggleCommandPalette()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [toggleCommandPalette])

  return (
    <header
      className={cn(
        'fixed top-0 right-0 z-30 h-16 bg-[var(--color-bg-page)]/95 backdrop-blur-xl border-b border-[var(--color-border)] transition-all duration-300 flex items-center',
        sidebarCollapsed ? 'lg:left-16' : 'lg:left-[220px]',
        'left-0'
      )}
    >
      <div className="flex w-full items-center gap-2 sm:gap-4 px-3 sm:px-4 h-full min-w-0">
        <Button
          variant="ghost"
          size="icon"
          onClick={toggleMobileDrawer}
          className="lg:hidden text-[var(--color-text-main)]/60 hover:text-[var(--color-text-main)] shrink-0 min-h-[40px] touch-target"
          aria-label="Toggle menu"
        >
          <Menu className="h-5 w-5" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          onClick={toggleSidebar}
          className="hidden lg:inline-flex text-[var(--color-text-main)]/50 hover:text-[var(--color-text-main)] shrink-0 min-h-[40px] touch-target"
          aria-label={sidebarCollapsed ? 'Open sidebar' : 'Close sidebar'}
          title={sidebarCollapsed ? 'Open sidebar' : 'Close sidebar'}
        >
          {sidebarCollapsed ? <PanelLeftOpen className="h-5 w-5" /> : <PanelLeftClose className="h-5 w-5" />}
        </Button>

        {/* Desktop search pill - hidden on very small screens */}
        <button
          onClick={toggleCommandPalette}
          className="hidden sm:flex flex-1 max-w-xl min-w-0 items-center gap-2.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-hover)] px-3.5 py-2 text-left transition-colors hover:border-[var(--color-border-strong)] min-h-[40px] touch-target"
          aria-label="Open global search"
        >
          <Search className="h-4 w-4 text-[var(--color-text-muted)] shrink-0" />
          <span className="text-sm text-[var(--color-text-muted)] flex-1 truncate min-w-0">
            Search documents, leads, companies...
          </span>
          <kbd className="hidden md:inline-flex items-center gap-0.5 rounded border border-[var(--color-border)] bg-[var(--color-bg-active)] px-1.5 py-0.5 text-[11px] text-[var(--color-text-muted)] font-medium shrink-0">
            ⌘K
          </kbd>
        </button>

        {/* Mobile search icon — visible only below sm */}
        <Button
          variant="ghost"
          size="icon"
          onClick={toggleCommandPalette}
          className="sm:hidden text-[var(--color-text-main)]/60 hover:text-[var(--color-text-main)] shrink-0 min-h-[40px] touch-target"
          aria-label="Search"
        >
          <Search className="h-5 w-5" />
        </Button>

        <div className="flex items-center gap-1 sm:gap-1.5 ml-auto shrink-0">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="relative text-[var(--color-text-main)]/60 hover:text-[var(--color-text-main)] min-h-[40px] touch-target">
                <Bell className="h-5 w-5" />
                {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 rounded-full bg-[var(--color-danger)] text-white text-[10px] font-bold flex items-center justify-center px-1 leading-none">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-80 bg-[var(--color-bg-dropdown)] border-[var(--color-border)]">
              <div className="flex items-center justify-between px-2 py-1.5">
                <DropdownMenuLabel className="text-[var(--color-text-main)] p-0">Notifications</DropdownMenuLabel>
                {unreadCount > 0 && (
                  <button
                    onClick={(e) => { e.preventDefault(); markAllRead() }}
                    className="text-xs text-[var(--color-primary)] hover:text-[var(--color-primary-hover)] font-medium min-h-[40px] touch-target"
                  >
                    Clear all
                  </button>
                )}
              </div>
              <DropdownMenuSeparator className="border-[var(--color-border)]" />
              {notifications.length === 0 && (
                <div className="px-2 py-6 text-center text-sm text-[var(--color-text-muted)]">You&apos;re all caught up.</div>
              )}
              {notifications.slice(0, 6).map((notification) => (
                <DropdownMenuItem key={notification.id} asChild className="p-0 focus:bg-[var(--color-bg-hover)] data-[highlighted]:bg-[var(--color-bg-hover)]">
                  <Link href={notifHref(notification)} onClick={() => markRead(notification.id)} className="flex items-start gap-3 px-2 py-2.5 w-full text-left hover:bg-[var(--color-bg-hover)] rounded-sm min-h-[40px] touch-target">
                    <div className={cn('h-8 w-8 shrink-0 rounded-full flex items-center justify-center', NOTIF_COLOR[notification.type] ?? 'bg-[var(--color-bg-hover)] text-[var(--color-text-muted)]')}>
                      <Bell className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[var(--color-text-main)] truncate">{notification.title}</p>
                      <p className="text-xs text-[var(--color-text-muted)] line-clamp-2">{notification.message}</p>
                      <p className="text-xs text-[var(--color-text-muted)]/70 mt-0.5">{formatRelativeTime(notification.createdAt)}</p>
                    </div>
                    {!notification.isRead && <span className="mt-1.5 h-2 w-2 rounded-full bg-[var(--color-primary)] shrink-0" aria-hidden="true" />}
                  </Link>
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator className="border-[var(--color-border)]" />
              <DropdownMenuItem asChild className="justify-center text-[var(--color-primary)] hover:bg-[var(--color-bg-hover)] focus:bg-[var(--color-bg-hover)] min-h-[40px] touch-target">
                <Link href="/notifications">View all notifications</Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Help and Settings moved into user menu on mobile, shown as icons on desktop */}
          <Link href="/help" aria-label="Help">
            <Button variant="ghost" size="icon" className="text-[var(--color-text-main)]/60 hover:text-[var(--color-text-main)] hidden sm:inline-flex min-h-[40px] touch-target" aria-label="Help">
              <HelpCircle className="h-5 w-5" />
            </Button>
          </Link>
          <Link href="/settings" aria-label="Settings">
            <Button variant="ghost" size="icon" className="text-[var(--color-text-main)]/60 hover:text-[var(--color-text-main)] hidden sm:inline-flex min-h-[40px] touch-target" aria-label="Settings">
              <Settings className="h-5 w-5" />
            </Button>
          </Link>

          <ThemeToggle />

          <div className="w-px h-6 bg-[var(--color-border)] mx-1 hidden sm:block" />

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="flex items-center gap-2.5 rounded-lg pl-1 pr-2 py-1 hover:bg-[var(--color-bg-hover)] transition-colors min-h-[40px] touch-target">
                {user?.image ? (
                  // eslint-disable-next-line @next/next/no-img-element -- Cloudinary URL, not a local optimizable asset
                  <img src={user.image} alt={user?.name ?? 'Avatar'} className="h-8 w-8 rounded-full object-cover border border-[var(--color-border)] shrink-0" />
                ) : (
                  <div className="h-8 w-8 rounded-full bg-[var(--color-primary)] flex items-center justify-center shrink-0">
                    <span className="text-[var(--color-text-on-primary)] font-medium text-xs">
                      {user?.name ? getInitials(user.name) : 'U'}
                    </span>
                  </div>
                )}
                <div className="hidden md:block text-left leading-tight min-w-0">
                  <p className="text-sm font-medium text-[var(--color-text-main)] truncate">{user?.name ?? 'Account'}</p>
                   <MailLink
                     email={user?.email ?? ''}
                     className={user?.email ? 'text-xs text-[var(--color-text-muted)] hover:text-[var(--color-text-main)] transition-colors truncate block' : 'text-xs text-[var(--color-text-muted)] truncate'}
                   >
                     {user?.email ?? ''}
                   </MailLink>
                </div>
                <ChevronDown className="h-4 w-4 text-[var(--color-text-muted)] hidden md:block" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="bg-[var(--color-bg-dropdown)] border-[var(--color-border)] min-w-[180px]">
              <DropdownMenuLabel className="text-[var(--color-text-main)]">Account</DropdownMenuLabel>
              <DropdownMenuSeparator className="border-[var(--color-border)]" />
              <DropdownMenuItem asChild className="text-[var(--color-text-main)]/70 hover:bg-[var(--color-bg-hover)] focus:bg-[var(--color-bg-hover)] min-h-[40px] touch-target">
                <Link href="/settings/profile" className="flex items-center gap-2 w-full">
                  <User className="h-4 w-4" />
                  Profile
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild className="text-[var(--color-text-main)]/70 hover:bg-[var(--color-bg-hover)] focus:bg-[var(--color-bg-hover)] min-h-[40px] touch-target">
                <Link href="/settings" className="flex items-center gap-2 w-full">
                  <Settings className="h-4 w-4" />
                  Settings
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild className="text-[var(--color-text-main)]/70 hover:bg-[var(--color-bg-hover)] focus:bg-[var(--color-bg-hover)] min-h-[40px] touch-target">
                <Link href="/help" className="flex items-center gap-2 w-full">
                  <HelpCircle className="h-4 w-4" />
                  Help
                </Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator className="border-[var(--color-border)]" />
              <DropdownMenuItem
                onClick={handleLogout}
                className="text-[var(--color-danger)] hover:bg-[var(--color-bg-hover)] focus:bg-[var(--color-bg-hover)] flex items-center gap-2 w-full min-h-[40px] touch-target"
              >
                <LogOut className="h-4 w-4" />
                Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  )
}