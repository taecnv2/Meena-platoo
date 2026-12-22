import { formatCalendarDate, today } from '@/utils/calendarDate'
import type { Announcement } from './announcements'

/** The body of one announcement: what it is, how it changed and how to use it. */
export function AnnouncementDetails({ item }: { item: Announcement }) {
  return (
    <div className="flex flex-col gap-3 text-text-primary">
      <p className="leading-relaxed text-slate-700">{item.summary}</p>
      {item.kind === 'changed' ? (
        <dl className="divide-y divide-border rounded-2xl border border-border bg-white/70">
          <div className="px-4 py-3">
            <dt className="text-sm font-semibold text-text-secondary">เดิม</dt>
            <dd className="leading-relaxed text-slate-600">{item.before}</dd>
          </div>
          <div className="px-4 py-3">
            <dt className="text-sm font-semibold text-primary">
              {item.date === today() ? 'ตั้งแต่วันนี้' : `ตั้งแต่ ${formatCalendarDate(item.date)}`}
            </dt>
            <dd className="font-semibold leading-relaxed">{item.after}</dd>
          </div>
        </dl>
      ) : null}
      {item.steps ? (
        <ol className="flex list-decimal flex-col gap-1 pl-5 leading-relaxed text-slate-700">
          {item.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      ) : null}
    </div>
  )
}
