import { NavLink } from 'react-router-dom'
import { FileText, Menu, Package, Search } from 'lucide-react'
import { useAuth } from '@/features/auth/AuthContext'
import { NAV_HOME, hasNavPermission } from '@/constants/nav'
import { PERMISSIONS } from '@/constants/permissions'
import { cn } from '@/utils/cn'

const tabClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    'flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 rounded-2xl text-[11px] font-medium transition-colors',
    isActive ? 'text-primary' : 'text-slate-500 hover:text-slate-800',
  )

export function MobileTabBar({ onOpenSearch, onOpenMenu }: { onOpenSearch: () => void; onOpenMenu: () => void }) {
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
