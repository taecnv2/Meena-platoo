import { NavLink } from 'react-router-dom'
import { FileText, Menu, Search } from 'lucide-react'
import { useAuth } from '@/features/auth/AuthContext'
import { NAV_HOME, type NavItem } from '@/constants/nav'
import { bottomBarItems } from '@/features/pinned-nav/pinnedNav'
import { usePendingCounts } from '@/hooks/usePendingCounts'
import { cn } from '@/utils/cn'

const tabClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    'flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-2xl text-[11px] font-medium transition-colors',
    isActive ? 'text-primary' : 'text-slate-500 hover:text-slate-800',
  )

interface MobileTabBarProps {
  pins: NavItem[]
  onOpenSearch: () => void
  onOpenMenu: () => void
}

export function MobileTabBar({ pins, onOpenSearch, onOpenMenu }: MobileTabBarProps) {
  const { user } = useAuth()
  const pendingCounts = usePendingCounts()
  return (
    <nav
      aria-label="เมนูลัด"
      className="glass-strong fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-30 flex rounded-3xl p-1 lg:hidden print:hidden"
    >
      <NavLink to={NAV_HOME.path} className={tabClass}>
        <NAV_HOME.icon className="size-5" />
        {NAV_HOME.label}
      </NavLink>
      {bottomBarItems(pins, user).map((item) => {
        // This tab has always had its own icon.
        const Icon = item.path === '/requisitions' ? FileText : item.icon
        const pending = pendingCounts[item.path]
        return (
          <NavLink key={item.path} to={item.path} end className={tabClass}>
            <span className="relative">
              <Icon className="size-5" />
              {pending > 0 ? (
                <span
                  className="num absolute -top-1.5 left-3.5 rounded-full bg-amber-100 px-1.5 text-[11px] font-semibold text-amber-800"
                  aria-label={`รออนุมัติ ${pending} รายการ`}
                >
                  {pending}
                </span>
              ) : null}
            </span>
            <span className="max-w-full truncate">{item.shortLabel ?? item.label}</span>
          </NavLink>
        )
      })}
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
