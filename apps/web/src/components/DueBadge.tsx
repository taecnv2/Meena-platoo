import { Badge } from './Badge'
import { formatShortDate } from '@/utils/calendarDate'

/** When an open order is due. `daysLate` is negative while there is still time. */
export function DueBadge({ expectedOn, daysLate }: { expectedOn: string | null; daysLate: number | null }) {
  if (!expectedOn || daysLate === null) {
    return <span className="text-text-secondary">ไม่ได้นัดไว้</span>
  }
  if (daysLate > 0) {
    return <Badge color="danger">เลยนัด {daysLate} วัน</Badge>
  }
  if (daysLate === 0) {
    return <Badge color="warning">วันนี้</Badge>
  }
  return <Badge>{formatShortDate(expectedOn)}</Badge>
}
