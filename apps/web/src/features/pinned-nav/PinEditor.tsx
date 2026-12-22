import { ArrowDown, ArrowUp, Pin, X } from 'lucide-react'
import { NAV_GROUPS, NAV_STANDALONE, hasNavPermission, type NavItem } from '@/constants/nav'
import { useAuth } from '@/features/auth/AuthContext'
import { cn } from '@/utils/cn'
import { BAR_SLOTS, MAX_PINS } from './pinnedNav'
import type { PinnedNav } from './usePinnedNav'

const iconButton =
  'flex size-11 shrink-0 items-center justify-center rounded-xl text-slate-700 hover:bg-white disabled:text-slate-300 disabled:hover:bg-transparent'

/** Takes the place of the menu while its favourites are being chosen and ordered. */
export function PinEditor({ nav }: { nav: PinnedNav }) {
  const { user } = useAuth()
  const isFull = nav.pins.length >= MAX_PINS

  const renderPinToggle = (item: NavItem) => {
    const isPinned = nav.pins.some((pin) => pin.path === item.path)
    return (
      <button
        key={item.path}
        type="button"
        aria-pressed={isPinned}
        aria-label={`ปัก ${item.label}`}
        disabled={isFull && !isPinned}
        onClick={() => nav.toggle(item.path)}
        className="flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm font-medium text-slate-700 hover:bg-primary/8 disabled:text-slate-400 disabled:hover:bg-transparent"
      >
        <item.icon className="size-4 shrink-0" />
        <span className="flex-1">{item.label}</span>
        <Pin className={cn('size-5 shrink-0', isPinned && 'fill-primary text-primary')} />
      </button>
    )
  }

  return (
    <>
      <div className="flex items-center gap-3 px-5 pb-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-bold text-text-primary">แก้ไขเมนูโปรด</h2>
          <p className="num text-xs text-slate-600" aria-live="polite">
            ปักแล้ว {nav.pins.length} จาก {MAX_PINS}
          </p>
        </div>
        <button
          type="button"
          onClick={nav.finishEditing}
          className="h-11 rounded-xl bg-primary px-5 text-sm font-semibold text-white hover:bg-primary-hover"
        >
          เสร็จ
        </button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-3 pb-4">
        <div className="rounded-2xl bg-primary/8 p-1">
          {nav.pins.length === 0 ? (
            <p className="px-3 py-3 text-sm text-slate-600">กดหมุดท้ายเมนูด้านล่างเพื่อปัก</p>
          ) : (
            <ol>
              {nav.pins.map((item, index) => (
                <li key={item.path} className="flex min-h-13 items-center pl-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-text-primary">{item.label}</p>
                    {index < BAR_SLOTS ? <p className="text-xs font-semibold text-primary">แถบล่างมือถือ</p> : null}
                  </div>
                  <button
                    type="button"
                    aria-label={`เลื่อน ${item.label} ขึ้น`}
                    disabled={index === 0}
                    onClick={() => nav.move(item.path, -1)}
                    className={iconButton}
                  >
                    <ArrowUp className="size-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={`เลื่อน ${item.label} ลง`}
                    disabled={index === nav.pins.length - 1}
                    onClick={() => nav.move(item.path, 1)}
                    className={iconButton}
                  >
                    <ArrowDown className="size-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={`ถอด ${item.label}`}
                    onClick={() => nav.toggle(item.path)}
                    className={cn(iconButton, 'text-danger')}
                  >
                    <X className="size-4" />
                  </button>
                </li>
              ))}
            </ol>
          )}
        </div>
        {isFull ? (
          <p className="rounded-xl bg-warning-light px-3 py-2.5 text-xs text-amber-800">
            ปักครบ {MAX_PINS} อันแล้ว ถอดบางอันก่อนถึงจะปักเพิ่มได้
          </p>
        ) : null}
        {hasNavPermission(user, NAV_STANDALONE.permission) ? renderPinToggle(NAV_STANDALONE) : null}
        {NAV_GROUPS.map((group) => {
          const items = group.items.filter((item) => hasNavPermission(user, item.permission))
          return items.length > 0 ? (
            <section key={group.label} aria-label={group.label} className="mt-2">
              <h3 className="flex min-h-9 items-center px-3 text-xs font-semibold text-slate-500">{group.label}</h3>
              {items.map(renderPinToggle)}
            </section>
          ) : null
        })}
      </div>
    </>
  )
}
