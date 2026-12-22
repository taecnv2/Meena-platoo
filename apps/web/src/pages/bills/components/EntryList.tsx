import type { BillCreditNote, BillPayment } from '@/types/entities'
import { cn } from '@/utils/cn'
import { formatCurrency } from '@/utils/format'

interface EntryListProps<T> {
  entries: T[]
  emptyMessage: string
  canCancel: boolean
  userNames: Map<string, string>
  /** Main line and the line under it. */
  describe: (entry: T) => [string, string]
  onCancel: (entry: T) => void
}

/** Payments or credit notes of a bill; cancelled ones stay visible, struck through. */
export function EntryList<T extends BillPayment | BillCreditNote>({ entries, emptyMessage, canCancel, userNames, describe, onCancel }: EntryListProps<T>) {
  if (entries.length === 0) {
    return <p className="text-sm text-text-secondary">{emptyMessage}</p>
  }
  return (
    <ul className="flex flex-col divide-y divide-slate-200/70">
      {entries.map((entry) => {
        const [title, detail] = describe(entry)
        const isCancelled = entry.cancelledAt !== null
        return (
          <li key={entry._id} className="flex items-center gap-3 py-2.5">
            <span className="flex min-w-0 flex-1 flex-col">
              <span className={cn('font-medium', isCancelled && 'text-text-secondary line-through')}>{title}</span>
              <span className="text-sm text-text-secondary">
                {detail} · {userNames.get(entry.recordedBy) ?? '-'}
              </span>
              {isCancelled ? (
                <span className="text-sm text-amber-800">
                  ยกเลิกโดย {userNames.get(entry.cancelledBy ?? '') ?? '-'}: {entry.cancelReason}
                </span>
              ) : null}
            </span>
            <span className={cn('num font-semibold', isCancelled && 'text-text-secondary line-through')}>{formatCurrency(entry.amount)}</span>
            {canCancel && !isCancelled ? (
              <button type="button" className="row-action text-danger" onClick={() => onCancel(entry)}>
                ยกเลิก
              </button>
            ) : null}
          </li>
        )
      })}
    </ul>
  )
}
