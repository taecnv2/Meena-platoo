import { useState } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { ChevronDown, LogOut, MessageCircleQuestion, Pin, Search } from 'lucide-react'
import { BrandLogo } from '@/components/BrandLogo'
import { openHelpChat } from '@/features/help/openHelpChat'
import { useAuth } from '@/features/auth/AuthContext'
import { NAV_GROUPS, NAV_HOME, NAV_STANDALONE, NAV_WHATS_NEW, hasNavPermission, type NavItem } from '@/constants/nav'
import { PinEditor } from '@/features/pinned-nav/PinEditor'
import type { PinnedNav } from '@/features/pinned-nav/usePinnedNav'
import { usePendingCounts } from '@/hooks/usePendingCounts'
import { cn } from '@/utils/cn'
import { navLinkClass } from './navLinkClass'

const COLLAPSED_GROUPS_KEY = 'meena.nav.collapsedGroups'

function readCollapsedGroups(): Set<string> {
  try {
    const raw = localStorage.getItem(COLLAPSED_GROUPS_KEY)
    return new Set(raw ? (JSON.parse(raw) as string[]) : [])
  } catch {
    return new Set()
  }
}

function UserInitial({ name }: { name?: string }) {
  // Thai names may start with a vowel sign (เ, แ, ไ): show the first consonant instead.
  const initial = name?.match(/[ก-ฮA-Za-z0-9]/)?.[0]
  return (
    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary to-violet text-sm font-semibold text-white">
      {initial?.toUpperCase() ?? '?'}
    </span>
  )
}

interface SidebarContentProps {
  pinnedNav: PinnedNav
  onNavigate?: () => void
  onOpenSearch: () => void
}

export function SidebarContent({ pinnedNav, onNavigate, onOpenSearch }: SidebarContentProps) {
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

  const { pins } = pinnedNav

  const renderLink = (item: NavItem, isPinnedRow = false) => (
    <NavLink
      key={item.path}
      to={item.path}
      end
      // A pinned page is listed twice; only its row at the top is highlighted.
      className={({ isActive }) =>
        navLinkClass({ isActive: isActive && (isPinnedRow || !pins.some((pin) => pin.path === item.path)) })
      }
      onClick={onNavigate}
    >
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
  )

  const logo = (
    <div className="px-5 pb-3 pt-5">
      <BrandLogo variant="full" />
    </div>
  )

  if (pinnedNav.isEditing) {
    return (
      <div className="flex h-full min-h-0 w-full flex-col">
        {logo}
        <PinEditor nav={pinnedNav} />
      </div>
    )
  }

  return (
    <div className="flex h-full min-h-0 w-full flex-col">
      {logo}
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
        {pins.length > 0 ? (
          <section aria-label="เมนูโปรด" className="mb-1 flex shrink-0 flex-col gap-0.5 rounded-2xl bg-primary/8 p-1">
            <div className="flex items-center gap-2 pl-3 text-xs font-semibold text-primary-hover">
              <Pin className="size-4 shrink-0" />
              <span className="flex-1">เมนูโปรด</span>
              <button
                type="button"
                onClick={pinnedNav.startEditing}
                disabled={pinnedNav.isSaving}
                aria-label="แก้ไขเมนูโปรด"
                className="min-h-11 rounded-xl px-3 hover:bg-white/70 disabled:opacity-50"
              >
                แก้ไข
              </button>
            </div>
            {pins.map((item) => renderLink(item, true))}
          </section>
        ) : (
          <button
            type="button"
            onClick={pinnedNav.startEditing}
            disabled={pinnedNav.isSaving}
            className="mb-1 flex min-h-11 shrink-0 items-center gap-2.5 rounded-xl border border-dashed border-primary/40 px-3 text-sm font-medium text-primary hover:bg-primary/8 disabled:opacity-50"
          >
            <Pin className="size-4 shrink-0" />
            ปักเมนูที่ใช้บ่อย
          </button>
        )}
        <NavLink to={NAV_HOME.path} className={navLinkClass} onClick={onNavigate}>
          <NAV_HOME.icon className="size-4 shrink-0" />
          {NAV_HOME.label}
        </NavLink>
        {hasNavPermission(user, NAV_STANDALONE.permission) ? renderLink(NAV_STANDALONE) : null}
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
                    {items.map((item) => renderLink(item))}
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
