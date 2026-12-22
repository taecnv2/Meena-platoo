import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronRight, Sparkles, X } from 'lucide-react'
import { Badge } from '@/components/Badge'
import { Button } from '@/components/Button'
import { Modal } from '@/components/Modal'
import { canOpenPath } from '@/constants/nav'
import { useAuth } from '@/features/auth/AuthContext'
import { AnnouncementDetails } from './AnnouncementDetails'
import type { Announcement } from './announcements'
import { useAnnouncements } from './useAnnouncements'

const headline = (items: Announcement[]) => (items.length === 1 ? items[0].title : `มีอะไรใหม่ ${items.length} เรื่อง`)

/** Unread announcements: a bar under the header, or a dialog when a way of working changed. */
export default function AnnouncementArea() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const { presentation, acknowledge } = useAnnouncements()
  const [isOpen, setIsOpen] = useState(false)

  if (presentation.kind === 'none') {
    return null
  }
  const { items } = presentation
  const acknowledgeAll = () => {
    setIsOpen(false)
    acknowledge(items.map((item) => item.id))
  }
  const actionOf = (item: Announcement) => (item.action && canOpenPath(user, item.action.path) ? item.action : null)
  const follow = (item: Announcement, path: string) => {
    setIsOpen(false)
    acknowledge([item.id], { snoozeRest: true })
    navigate(path)
  }

  const single = items.length === 1 ? items[0] : null
  const singleAction = single && actionOf(single)
  const hasChange = presentation.kind === 'dialog'

  return (
    <>
      {presentation.kind === 'bar' ? (
        <div
          role="status"
          className="mx-3 flex min-h-14 shrink-0 items-center gap-2.5 rounded-2xl border border-blue-300 bg-primary-light py-1.5 pl-3 pr-1 text-blue-900 lg:mx-0 print:hidden"
        >
          <Sparkles className="size-5 shrink-0" aria-hidden />
          <p className="min-w-0 flex-1 text-sm font-semibold">{headline(items)}</p>
          <Button type="button" variant="secondary" className="px-3 text-primary" onClick={() => setIsOpen(true)}>
            ดู
          </Button>
          <button
            type="button"
            onClick={acknowledgeAll}
            aria-label="ปิดประกาศ"
            className="flex size-11 shrink-0 items-center justify-center rounded-xl hover:bg-white/60"
          >
            <X className="size-5" />
          </button>
        </div>
      ) : null}

      <Modal
        isOpen={isOpen || hasChange}
        onClose={acknowledgeAll}
        isDismissable={!hasChange}
        title={!single ? headline(items) : hasChange ? 'วิธีทำงานเปลี่ยน อ่านก่อนเริ่มงาน' : 'มีอะไรใหม่'}
        footer={
          <>
            {single && singleAction ? (
              <Button
                type="button"
                variant={hasChange ? 'secondary' : 'primary'}
                className="order-last flex-1 sm:flex-none"
                onClick={() => follow(single, singleAction.path)}
              >
                {singleAction.label}
              </Button>
            ) : null}
            <Button
              type="button"
              variant={singleAction && !hasChange ? 'secondary' : 'primary'}
              className="flex-1 sm:flex-none"
              onClick={acknowledgeAll}
            >
              {single ? 'รับทราบ' : 'รับทราบทั้งหมด'}
            </Button>
          </>
        }
      >
        {single ? (
          <div className="flex flex-col gap-3">
            <h3 className="text-xl font-bold leading-relaxed text-text-primary">{single.title}</h3>
            <AnnouncementDetails item={single} />
          </div>
        ) : (
          <ul className="flex flex-col gap-2">
            {items.map((item) => {
              const action = actionOf(item)
              return (
                <li key={item.id}>
                  {item.kind === 'changed' ? (
                    <ChangedItem item={item} action={action} onFollow={(path) => follow(item, path)} />
                  ) : (
                    <NewItem item={item} onOpen={action ? () => follow(item, action.path) : undefined} />
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </Modal>
    </>
  )
}

interface ChangedItemProps {
  item: Announcement
  action: Announcement['action'] | null
  onFollow: (path: string) => void
}

function ChangedItem({ item, action, onFollow }: ChangedItemProps) {
  return (
    <div className="flex flex-col items-start gap-2 rounded-2xl bg-warning-light p-4">
      <Badge color="warning">วิธีทำงานเปลี่ยน</Badge>
      <h3 className="font-bold leading-relaxed text-amber-950">{item.title}</h3>
      <div className="w-full">
        <AnnouncementDetails item={item} />
      </div>
      {action ? (
        <button type="button" className="row-action -ml-3 text-primary" onClick={() => onFollow(action.path)}>
          {action.label}
          <ChevronRight className="size-4" />
        </button>
      ) : null}
    </div>
  )
}

/** One line of news; pressing it goes to the page, when there is one the user may open. */
function NewItem({ item, onOpen }: { item: Announcement; onOpen?: () => void }) {
  const text = (
    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
      <span className="font-semibold leading-relaxed text-text-primary">{item.title}</span>
      <span className="text-sm leading-relaxed text-text-secondary">{item.summary}</span>
    </span>
  )
  return onOpen ? (
    <button type="button" onClick={onOpen} className="flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left hover:bg-primary/5">
      {text}
      <ChevronRight className="size-5 shrink-0 text-primary" />
    </button>
  ) : (
    <div className="flex px-3 py-2.5">{text}</div>
  )
}
