import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { Bell, ChevronRight } from 'lucide-react'
import { notificationsApi } from '@/api/endpoints/notifications'
import { formatDateTime } from '@/utils/format'
import { cn } from '@/utils/cn'
import type { AppNotification, NotificationType } from '@/types/entities'

const NEEDS_ACTION: NotificationType[] = [
  'REQUISITION_PENDING',
  'REQUISITION_READY',
  'PURCHASE_PENDING',
  'WASTE_PENDING',
  'STOCK_COUNT_PENDING',
  'STOCK_COUNT_RECOUNT',
  'STOCK_COUNT_DUE',
  'BILL_DUE',
]

const ABOUT_STOCK: NotificationType[] = ['STOCK_LOW', 'STOCK_EXPIRING', 'REORDER_DUE', 'PRICE_UP', 'SALES_SHORTAGE']

/** The page where this notification is dealt with. */
function targetPath({ type, entity, entityId }: AppNotification): string | null {
  switch (type) {
    case 'STOCK_LOW':
      // A zone's own minimum: show that zone.
      return entity === 'Zone' && entityId ? `/inventory/balances?zone=${entityId}&status=low` : '/inventory/balances'
    case 'STOCK_EXPIRING':
      return '/inventory/expiry'
    case 'REORDER_DUE':
      return '/purchasing/reorder'
    case 'BILL_DUE':
      return '/purchasing/bills'
    case 'SALES_SHORTAGE':
      return '/stock-counts/new'
    case 'PRICE_UP':
      return entityId ? `/purchasing/prices?ingredientId=${entityId}` : '/purchasing/prices'
  }
  switch (entity) {
    case 'Requisition':
      return entityId ? `/requisitions/${entityId}` : '/requisitions'
    case 'PurchaseOrder':
      return entityId ? `/purchasing/${entityId}` : '/purchasing'
    case 'StockCount':
      return entityId ? `/stock-counts/${entityId}` : '/stock-counts'
    case 'Waste':
      return '/waste'
    default:
      return null
  }
}

function groupNotifications(notifications: AppNotification[]) {
  const unread = notifications.filter((item) => !item.isRead)
  return [
    { title: 'รอคุณจัดการ', items: unread.filter((item) => NEEDS_ACTION.includes(item.type)) },
    { title: 'ของในร้าน', items: unread.filter((item) => ABOUT_STOCK.includes(item.type)) },
    { title: 'ความคืบหน้า', items: unread.filter((item) => !NEEDS_ACTION.includes(item.type) && !ABOUT_STOCK.includes(item.type)) },
    { title: 'อ่านแล้ว', items: notifications.filter((item) => item.isRead) },
  ].filter((group) => group.items.length > 0)
}

export function NotificationBell() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [isOpen, setIsOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  // The header's glass effect traps position: fixed, so an overlay couldn't catch clicks outside it.
  useEffect(() => {
    if (!isOpen) {
      return
    }
    const handlePointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false)
      }
    }
    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen])

  const { data: unreadCount } = useQuery({
    queryKey: ['notifications', 'unread-count'],
    queryFn: notificationsApi.unreadCount,
    refetchInterval: 30_000,
  })
  const { data: notifications } = useQuery({
    queryKey: ['notifications', 'list'],
    queryFn: () => notificationsApi.list(),
    enabled: isOpen,
    staleTime: 0,
  })

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['notifications'] })

  const handleOpenItem = async (notification: AppNotification) => {
    const path = targetPath(notification)
    if (path) {
      setIsOpen(false)
      navigate(path)
    }
    if (!notification.isRead) {
      await notificationsApi.markRead(notification._id)
      await invalidate()
    }
  }

  const handleMarkAllRead = async () => {
    await notificationsApi.markAllRead()
    await invalidate()
  }

  const count = unreadCount?.count ?? 0

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setIsOpen((open) => !open)}
        className="relative flex size-10 items-center justify-center rounded-xl bg-white/70 text-text-secondary transition-colors hover:bg-white hover:text-primary"
        aria-label={count > 0 ? `การแจ้งเตือน ยังไม่อ่าน ${count} เรื่อง` : 'การแจ้งเตือน'}
        aria-expanded={isOpen}
      >
        <Bell className="size-5" />
        {count > 0 ? (
          <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-medium text-white">
            {count > 9 ? '9+' : count}
          </span>
        ) : null}
      </button>

      {isOpen ? (
        <div className="absolute right-0 top-full z-50 mt-2 max-h-[70dvh] w-96 max-w-[calc(100vw-3.5rem)] overflow-y-auto rounded-2xl border border-border bg-white shadow-xl">
          <div className="flex items-center justify-between border-b border-border px-4 py-2">
            <span className="font-semibold text-text-primary">การแจ้งเตือน</span>
            {count > 0 ? (
              <button type="button" className="row-action text-primary" onClick={() => void handleMarkAllRead()}>
                อ่านทั้งหมด
              </button>
            ) : null}
          </div>
          {(notifications ?? []).length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-text-secondary">ไม่มีการแจ้งเตือน</p>
          ) : (
            groupNotifications(notifications ?? []).map((group) => (
              <section key={group.title}>
                <h3 className="px-4 pb-1 pt-3 text-xs font-semibold text-text-secondary">{group.title}</h3>
                {group.items.map((notification) => (
                  <button
                    key={notification._id}
                    type="button"
                    onClick={() => void handleOpenItem(notification)}
                    className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-primary/5"
                  >
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className={cn('text-sm text-text-primary', !notification.isRead && 'font-semibold')}>{notification.title}</span>
                      <span className="text-sm text-text-secondary">{notification.message}</span>
                      <span className="text-xs text-text-secondary">{formatDateTime(notification.createdAt)}</span>
                    </span>
                    {targetPath(notification) ? <ChevronRight className="size-4 shrink-0 text-slate-400" /> : null}
                  </button>
                ))}
              </section>
            ))
          )}
        </div>
      ) : null}
    </div>
  )
}
