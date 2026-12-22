import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { CornerDownLeft, MessageCircleQuestion, Search, type LucideIcon } from 'lucide-react'
import { useAuth } from '@/features/auth/AuthContext'
import { openHelpChat } from '@/features/help/openHelpChat'
import { NAV_HOME, NAV_WHATS_NEW, QUICK_ACTIONS, getVisibleNavItems, hasNavPermission } from '@/constants/nav'
import { cn } from '@/utils/cn'

interface PaletteEntry {
  id: string
  label: string
  hint: string
  icon: LucideIcon
  keywords: string
  run: () => void
}

interface CommandPaletteProps {
  isOpen: boolean
  onClose: () => void
}

/** Thai has no letter case, so lowercasing only matters for the English words (Zone, Supplier, Excel...). */
function normalize(text: string): string {
  return text.toLowerCase().replace(/\s+/g, '')
}

/**
 * "ค้นหาเมนู" box (⌘K / Ctrl+K): jump to any page or everyday action the user is allowed to
 * open. Entries come from the same nav/permission lists as the sidebar, so it never offers a
 * page the user would be refused.
 */
export function CommandPalette({ isOpen, onClose }: CommandPaletteProps) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)

  const entries = useMemo<PaletteEntry[]>(() => {
    const go = (path: string) => () => navigate(path)
    const actions = QUICK_ACTIONS.filter((action) => hasNavPermission(user, action.permission)).map((action) => ({
      id: `action:${action.label}`,
      label: action.label,
      hint: 'ทางลัด',
      icon: action.icon,
      keywords: `${action.label} ${action.description}`,
      run: go(action.path),
    }))
    const pages = [
      { ...NAV_HOME, group: 'หน้าแรก' },
      { ...NAV_WHATS_NEW, group: 'ประกาศอัปเดต' },
      ...getVisibleNavItems(user),
    ].map((item) => ({
      id: `page:${item.path}`,
      label: item.label,
      hint: item.group,
      icon: item.icon,
      keywords: `${item.label} ${item.group}`,
      run: go(item.path),
    }))
    return [
      ...actions,
      ...pages,
      {
        id: 'help',
        label: 'ถามวิธีใช้งาน',
        hint: 'ผู้ช่วย',
        icon: MessageCircleQuestion,
        keywords: 'ถามวิธีใช้งาน ช่วยเหลือ help คู่มือ',
        run: openHelpChat,
      },
    ]
  }, [navigate, user])

  const results = useMemo(() => {
    const needle = normalize(query)
    return needle ? entries.filter((entry) => normalize(entry.keywords).includes(needle)) : entries
  }, [entries, query])

  useEffect(() => {
    if (isOpen) {
      setQuery('')
      setActiveIndex(0)
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }, [isOpen])

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex])

  if (!isOpen) {
    return null
  }

  const choose = (entry: PaletteEntry | undefined) => {
    if (!entry) {
      return
    }
    onClose()
    entry.run()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((index) => Math.min(index + 1, results.length - 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((index) => Math.max(index - 1, 0))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      choose(results[activeIndex])
    } else if (event.key === 'Escape') {
      event.preventDefault()
      onClose()
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/35 px-4 pt-[12vh] backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="ค้นหาเมนู"
        className="glass-strong animate-rise flex max-h-[70dvh] w-full max-w-xl flex-col overflow-hidden rounded-3xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-slate-200/70 px-5">
          <Search className="size-5 shrink-0 text-text-secondary" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setActiveIndex(0)
            }}
            onKeyDown={handleKeyDown}
            placeholder="พิมพ์ชื่อเมนู เช่น รับสินค้า, ใบเบิก, รายงานต้นทุน"
            aria-label="ค้นหาเมนู"
            role="combobox"
            aria-expanded="true"
            aria-controls="command-palette-list"
            aria-activedescendant={results[activeIndex] ? `cmd-${activeIndex}` : undefined}
            className="h-14 w-full bg-transparent text-base text-text-primary outline-none placeholder:text-text-secondary"
          />
          <kbd className="num hidden rounded-md bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600 sm:block">Esc</kbd>
        </div>
        <ul id="command-palette-list" ref={listRef} role="listbox" className="flex-1 overflow-y-auto p-2">
          {results.length === 0 ? (
            <li className="px-4 py-10 text-center text-sm text-text-secondary">ไม่พบเมนูที่ตรงกับ “{query}”</li>
          ) : (
            results.map((entry, index) => (
              <li
                key={entry.id}
                id={`cmd-${index}`}
                data-index={index}
                role="option"
                aria-selected={index === activeIndex}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => choose(entry)}
                className={cn(
                  'flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-3 text-sm',
                  index === activeIndex ? 'bg-primary text-white' : 'text-text-primary',
                )}
              >
                <entry.icon className={cn('size-4 shrink-0', index === activeIndex ? 'text-white' : 'text-primary')} />
                <span className="flex-1 font-medium">{entry.label}</span>
                <span className={cn('text-xs', index === activeIndex ? 'text-blue-100' : 'text-text-secondary')}>
                  {entry.hint}
                </span>
                {index === activeIndex ? <CornerDownLeft className="size-4 shrink-0" /> : null}
              </li>
            ))
          )}
        </ul>
      </div>
    </div>,
    document.body,
  )
}
