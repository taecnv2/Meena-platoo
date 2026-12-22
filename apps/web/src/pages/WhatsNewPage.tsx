import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { Badge } from '@/components/Badge'
import { Card } from '@/components/Card'
import { EmptyState } from '@/components/EmptyState'
import { PageHeader } from '@/components/PageHeader'
import { NAV_WHATS_NEW, canOpenPath } from '@/constants/nav'
import { AnnouncementDetails } from '@/features/announcements/AnnouncementDetails'
import { ANNOUNCEMENTS } from '@/features/announcements/announcements'
import { visibleTo } from '@/features/announcements/pickAnnouncements'
import { useAuth } from '@/features/auth/AuthContext'
import { formatCalendarDate } from '@/utils/calendarDate'

/** Every announcement that concerns this user, read or not, by day. */
export function WhatsNewPage() {
  const { user } = useAuth()
  const items = user ? visibleTo(user, ANNOUNCEMENTS) : []
  const dates = [...new Set(items.map((item) => item.date))]

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <PageHeader title={NAV_WHATS_NEW.label} description="เรื่องที่เพิ่มหรือเปลี่ยนในระบบ เฉพาะที่เกี่ยวกับงานของคุณ" />
      {items.length === 0 ? (
        <Card>
          <EmptyState title="ยังไม่มีเรื่องใหม่" />
        </Card>
      ) : null}
      {dates.map((date) => (
        <section key={date} className="flex flex-col gap-2.5">
          <h2 className="px-1 text-sm font-semibold text-text-secondary">{formatCalendarDate(date)}</h2>
          {items
            .filter((item) => item.date === date)
            .map((item) => (
              <article key={item.id} className="glass-row flex flex-col items-start gap-2 rounded-2xl p-4">
                {item.kind === 'changed' ? <Badge color="warning">วิธีทำงานเปลี่ยน</Badge> : null}
                <h3 className="font-bold leading-relaxed text-text-primary">{item.title}</h3>
                <div className="w-full">
                  <AnnouncementDetails item={item} />
                </div>
                {item.action && item.action.path !== NAV_WHATS_NEW.path && canOpenPath(user, item.action.path) ? (
                  <Link to={item.action.path} className="row-action -ml-3 text-primary">
                    {item.action.label}
                    <ChevronRight className="size-4" />
                  </Link>
                ) : null}
              </article>
            ))}
        </section>
      ))}
    </div>
  )
}
