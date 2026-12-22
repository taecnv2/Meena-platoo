import { Suspense, lazy, useEffect, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { ChevronRight, Menu, MessageCircleQuestion, Search, X } from 'lucide-react'
import { loadOptional } from '@/app/lazyPage'
import { preloadPath } from '@/app/pages'
import { BrandLogo } from '@/components/BrandLogo'
import { NotificationBell } from '@/components/NotificationBell'
import { CommandPalette } from '@/components/CommandPalette'
import { HelpChat } from '@/features/help/HelpChat'
import { openHelpChat } from '@/features/help/openHelpChat'
import { useAuth } from '@/features/auth/AuthContext'
import { QUICK_ACTIONS, findNavItemForPath, hasNavPermission } from '@/constants/nav'
import { usePinnedNav } from '@/features/pinned-nav/usePinnedNav'
import { MobileTabBar } from './MobileTabBar'
import { SidebarContent } from './SidebarContent'

const AnnouncementArea = lazy(() => loadOptional(() => import('@/features/announcements/AnnouncementArea')))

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
  const pinnedNav = usePinnedNav()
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
  const closeMobileNav = () => {
    pinnedNav.finishEditing()
    setIsMobileNavOpen(false)
  }

  return (
    <div
      onPointerOver={preloadLinkTarget}
      onFocus={preloadLinkTarget}
      className="flex h-dvh gap-4 lg:p-4 print:block print:h-auto print:p-0"
    >
      <aside className="glass hidden w-68 shrink-0 overflow-hidden rounded-3xl lg:flex print:hidden">
        <SidebarContent pinnedNav={pinnedNav} onOpenSearch={openSearch} />
      </aside>

      {isMobileNavOpen ? (
        <div className="fixed inset-0 z-40 flex lg:hidden print:hidden">
          <div className="absolute inset-0 bg-slate-900/35 backdrop-blur-sm" onClick={closeMobileNav} />
          <div className="glass-strong animate-rise relative m-3 mb-[calc(0.75rem+env(safe-area-inset-bottom))] flex w-80 max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-3xl">
            <button
              type="button"
              className="absolute right-3 top-4 z-10 flex size-10 items-center justify-center rounded-xl text-text-secondary hover:bg-slate-100"
              onClick={closeMobileNav}
              aria-label="ปิดเมนู"
            >
              <X className="size-5" />
            </button>
            <SidebarContent pinnedNav={pinnedNav} onNavigate={closeMobileNav} onOpenSearch={openSearch} />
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

      <MobileTabBar pins={pinnedNav.pins} onOpenSearch={openSearch} onOpenMenu={() => setIsMobileNavOpen(true)} />
      <CommandPalette isOpen={isSearchOpen} onClose={() => setIsSearchOpen(false)} />
      <HelpChat />
    </div>
  )
}
