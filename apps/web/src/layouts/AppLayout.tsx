import { Suspense, lazy, useEffect, useState, type ReactNode } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { ChevronDown, ChevronRight, FileText, LogOut, Menu, MessageCircleQuestion, Package, Search, X } from 'lucide-react'
import { loadOptional } from '@/app/lazyPage'
import { preloadPath } from '@/app/pages'
import { BrandLogo } from '@/components/BrandLogo'
import { NotificationBell } from '@/components/NotificationBell'
import { CommandPalette } from '@/components/CommandPalette'
import { HelpChat } from '@/features/help/HelpChat'
import { openHelpChat } from '@/features/help/openHelpChat'
import { useAuth } from '@/features/auth/AuthContext'
import { NAV_GROUPS, NAV_HOME, NAV_STANDALONE, NAV_WHATS_NEW, QUICK_ACTIONS, findNavItemForPath, hasNavPermission } from '@/constants/nav'
import { usePendingCounts } from '@/hooks/usePendingCounts'
import { PERMISSIONS } from '@/constants/permissions'
import { cn } from '@/utils/cn'

const AnnouncementArea = lazy(() => loadOptional(() => import('@/features/announcements/AnnouncementArea')))

const COLLAPSED_GROUPS_KEY = 'meena.nav.collapsedGroups'

function readCollapsedGroups(): Set<string> {
  try {
    const raw = localStorage.getItem(COLLAPSED_GROUPS_KEY)
    return new Set(raw ? (JSON.parse(raw) as string[]) : [])
  } catch {
    return new Set()
  }
}

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    'flex min-h-10 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition-all',
    isActive
      ? 'bg-gradient-to-r from-primary to-accent text-white shadow-md shadow-primary/30'
      : 'text-slate-700 hover:bg-primary/8 hover:text-primary',
  )

function UserInitial({ name }: { name?: string }) {
  // Thai names may start with a vowel sign (เ, แ, ไ): show the first consonant instead.
  const initial = name?.match(/[ก-ฮA-Za-z0-9]/)?.[0]
  return (
    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary to-violet text-sm font-semibold text-white">
      {initial?.toUpperCase() ?? '?'}
    </span>
  )
}

function SidebarContent({ onNavigate, onOpenSearch }: { onNavigate?: () => void; onOpenSearch: () => void }) {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const pendingCounts = usePendingCounts()
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(readCollapsedGroups)

  const toggleGroup = (label: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev)
      if (next.has(label)) {
        next.delete(label)
      } else {
        next.add(label)
      }
      localStorage.setItem(COLLAPSED_GROUPS_KEY, JSON.stringify([...next]))
      return next
    })
  }

  const handleLogout = () => {
    void logout().then(() => navigate('/login'))
  }

  return (
    <div className="flex h-full min-h-0 w-full flex-col">
      <div className="px-5 pb-3 pt-5">
        <BrandLogo variant="full" />
      </div>
      <div className="px-3 pb-2">
        <button
          type="button"
          onClick={() => {
            onNavigate?.()
            onOpenSearch()
          }}
          className="flex h-11 w-full items-center gap-2.5 rounded-xl border border-slate-200/80 bg-white/80 px-3 text-sm text-text-secondary transition-colors hover:border-primary/40 hover:text-primary"
        >
          <Search className="size-4 shrink-0" />
          <span className="flex-1 text-left">ค้นหาเมนู</span>
          <kbd className="num hidden rounded-md bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600 lg:inline">⌘K</kbd>
        </button>
      </div>

      <nav aria-label="เมนูหลัก" className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-3 py-2">
        <NavLink to={NAV_HOME.path} className={navLinkClass} onClick={onNavigate}>
          <NAV_HOME.icon className="size-4 shrink-0" />
          {NAV_HOME.label}
        </NavLink>
        {hasNavPermission(user, NAV_STANDALONE.permission) ? (
          <NavLink to={NAV_STANDALONE.path} className={navLinkClass} onClick={onNavigate}>
            <NAV_STANDALONE.icon className="size-4 shrink-0" />
            {NAV_STANDALONE.label}
          </NavLink>
        ) : null}
        {NAV_GROUPS.map((group) => {
          const items = group.items.filter((item) => hasNavPermission(user, item.permission))
          if (items.length === 0) {
            return null
          }
          const isExpanded = !collapsedGroups.has(group.label)
          return (
            <div key={group.label} className="mt-2">
              <button
                type="button"
                onClick={() => toggleGroup(group.label)}
                aria-expanded={isExpanded}
                className="flex min-h-9 w-full items-center gap-2 rounded-xl px-3 text-xs font-semibold tracking-wide text-slate-500 hover:text-slate-800"
              >
                <group.icon className="size-4 shrink-0" />
                <span className="flex-1 text-left">{group.label}</span>
                <ChevronDown className={cn('size-4 shrink-0 transition-transform', !isExpanded && '-rotate-90')} />
              </button>
              <div
                className="grid transition-[grid-template-rows] duration-200 ease-in-out"
                style={{ gridTemplateRows: isExpanded ? '1fr' : '0fr' }}
              >
                <div className="overflow-hidden">
                  <div className="flex flex-col gap-0.5 py-1">
                    {items.map((item) => (
                      <NavLink key={item.path} to={item.path} end className={navLinkClass} onClick={onNavigate}>
                        <item.icon className="size-4 shrink-0" />
                        <span className="flex-1">{item.label}</span>
                        {pendingCounts[item.path] > 0 ? (
                          <span
                            className="num rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800"
                            aria-label={`รออนุมัติ ${pendingCounts[item.path]} รายการ`}
                          >
                            {pendingCounts[item.path]}
                          </span>
                        ) : null}
                      </NavLink>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )
        })}
      </nav>

      <div className="flex flex-col gap-3 border-t border-slate-200/70 p-3">
        <NavLink to={NAV_WHATS_NEW.path} className={navLinkClass} onClick={onNavigate}>
          <NAV_WHATS_NEW.icon className="size-4 shrink-0" />
          {NAV_WHATS_NEW.label}
        </NavLink>
        <div className="hidden flex-col gap-2 rounded-2xl bg-gradient-to-br from-primary/12 lg:flex to-violet/12 p-3">
          <span className="text-sm font-semibold text-text-primary">ใช้งานไม่เป็น?</span>
          <span className="text-xs leading-relaxed text-slate-600">พิมพ์ถามเป็นภาษาไทยได้เลย เช่น “รับของเข้าห้องเย็นยังไง”</span>
          <button
            type="button"
            onClick={() => {
              onNavigate?.()
              openHelpChat()
            }}
            className="flex h-10 items-center justify-center gap-2 rounded-xl bg-white text-sm font-semibold text-primary shadow-sm hover:bg-primary-light"
          >
            <MessageCircleQuestion className="size-4" />
            ถามวิธีใช้งาน
          </button>
        </div>
        <div className="flex items-center gap-2.5 px-1">
          <UserInitial name={user?.name || user?.username} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-text-primary">{user?.name || user?.username}</p>
            <p className="truncate text-xs text-text-secondary">
              {user?.username} · {user?.roleName}
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            aria-label="ออกจากระบบ"
            title="ออกจากระบบ"
            className="flex size-10 items-center justify-center rounded-xl text-text-secondary hover:bg-danger-light hover:text-danger"
          >
            <LogOut className="size-4" />
          </button>
        </div>
      </div>
    </div>
  )
}

const tabClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    'flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 rounded-2xl text-[11px] font-medium transition-colors',
    isActive ? 'text-primary' : 'text-slate-500 hover:text-slate-800',
  )

function MobileTabBar({ onOpenSearch, onOpenMenu }: { onOpenSearch: () => void; onOpenMenu: () => void }) {
  const { user } = useAuth()
  return (
    <nav
      aria-label="เมนูลัด"
      className="glass-strong fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-30 flex rounded-3xl p-1 lg:hidden print:hidden"
    >
      <NavLink to={NAV_HOME.path} className={tabClass}>
        <NAV_HOME.icon className="size-5" />
        {NAV_HOME.label}
      </NavLink>
      {hasNavPermission(user, PERMISSIONS.INVENTORY_READ) ? (
        <NavLink to="/inventory/balances" className={tabClass}>
          <Package className="size-5" />
          สต๊อก
        </NavLink>
      ) : null}
      {hasNavPermission(user, PERMISSIONS.REQUISITION_READ) ? (
        <NavLink to="/requisitions" end className={tabClass}>
          <FileText className="size-5" />
          ใบเบิก
        </NavLink>
      ) : null}
      <button type="button" onClick={onOpenSearch} className={tabClass({ isActive: false })}>
        <Search className="size-5" />
        ค้นหา
      </button>
      <button type="button" onClick={onOpenMenu} className={tabClass({ isActive: false })}>
        <Menu className="size-5" />
        เมนู
      </button>
    </nav>
  )
}

/** Fetches the page behind a menu or button link as soon as it is pointed at, touched or focused. */
function preloadLinkTarget(event: { target: EventTarget }) {
  const link = event.target instanceof Element ? event.target.closest('a') : null
  if (link && link.origin === window.location.origin) {
    preloadPath(link.pathname)
  }
}

export function AppLayout({ children }: { children: ReactNode }) {
  const location = useLocation()
  const { user } = useAuth()
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false)
  const [isSearchOpen, setIsSearchOpen] = useState(false)
  const current = findNavItemForPath(location.pathname)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setIsSearchOpen((open) => !open)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  // The everyday jobs open instantly: fetch their pages while the browser has nothing better to do.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      QUICK_ACTIONS.filter((action) => hasNavPermission(user, action.permission)).forEach((action) => preloadPath(action.path))
    }, 2000)
    return () => window.clearTimeout(timer)
  }, [user])

  const openSearch = () => setIsSearchOpen(true)

  return (
    <div
      onPointerOver={preloadLinkTarget}
      onFocus={preloadLinkTarget}
      className="flex h-dvh gap-4 lg:p-4 print:block print:h-auto print:p-0"
    >
      <aside className="glass hidden w-68 shrink-0 overflow-hidden rounded-3xl lg:flex print:hidden">
        <SidebarContent onOpenSearch={openSearch} />
      </aside>

      {isMobileNavOpen ? (
        <div className="fixed inset-0 z-40 flex lg:hidden print:hidden">
          <div className="absolute inset-0 bg-slate-900/35 backdrop-blur-sm" onClick={() => setIsMobileNavOpen(false)} />
          <div className="glass-strong animate-rise relative m-3 mb-[calc(0.75rem+env(safe-area-inset-bottom))] flex w-80 max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-3xl">
            <button
              type="button"
              className="absolute right-3 top-4 z-10 flex size-10 items-center justify-center rounded-xl text-text-secondary hover:bg-slate-100"
              onClick={() => setIsMobileNavOpen(false)}
              aria-label="ปิดเมนู"
            >
              <X className="size-5" />
            </button>
            <SidebarContent onNavigate={() => setIsMobileNavOpen(false)} onOpenSearch={openSearch} />
          </div>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col gap-4 print:block">
        <header className="glass relative z-30 mx-3 mt-3 flex min-h-16 shrink-0 items-center justify-between gap-3 rounded-2xl px-3 sm:px-5 lg:m-0 print:hidden">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              className="flex size-10 items-center justify-center rounded-xl text-text-secondary hover:bg-white lg:hidden"
              onClick={() => setIsMobileNavOpen(true)}
              aria-label="เปิดเมนู"
            >
              <Menu className="size-5" />
            </button>
            <div className="lg:hidden">
              <BrandLogo variant="mobile" />
            </div>
            <nav aria-label="ตำแหน่งปัจจุบัน" className="hidden min-w-0 items-center gap-1.5 text-sm sm:flex">
              {current?.group ? (
                <>
                  <span className="truncate text-text-secondary">{current.group}</span>
                  <ChevronRight className="size-4 shrink-0 text-slate-400" />
                </>
              ) : null}
              <span className="truncate font-semibold text-text-primary">{current?.label ?? 'Meena Inventory'}</span>
            </nav>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={openSearch}
              aria-label="ค้นหาเมนู"
              className="flex h-10 items-center gap-2 rounded-xl bg-white/70 px-3 text-sm text-text-secondary transition-colors hover:bg-white hover:text-primary"
            >
              <Search className="size-4" />
              <span className="hidden md:inline">ค้นหา</span>
              <kbd className="num hidden rounded-md bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600 md:inline">⌘K</kbd>
            </button>
            <button
              type="button"
              onClick={openHelpChat}
              aria-label="ถามวิธีใช้งาน"
              className="flex size-10 items-center justify-center rounded-xl bg-white/70 text-text-secondary transition-colors hover:bg-white hover:text-primary lg:hidden"
            >
              <MessageCircleQuestion className="size-5" />
            </button>
            <NotificationBell />
          </div>
        </header>
        <Suspense fallback={null}>
          <AnnouncementArea />
        </Suspense>
        <main className="flex-1 overflow-y-auto px-3 pb-[calc(7rem+env(safe-area-inset-bottom))] sm:px-4 lg:px-1 lg:pb-20 print:overflow-visible print:p-0">
          {children}
        </main>
      </div>

      <MobileTabBar onOpenSearch={openSearch} onOpenMenu={() => setIsMobileNavOpen(true)} />
      <CommandPalette isOpen={isSearchOpen} onClose={() => setIsSearchOpen(false)} />
      <HelpChat />
    </div>
  )
}
