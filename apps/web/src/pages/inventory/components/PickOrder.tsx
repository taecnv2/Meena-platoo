import { formatCalendarDate } from '@/utils/calendarDate'
import { formatQuantity } from '@/utils/format'
import { type ExpiryLot } from '@/types/entities'
import { planPick } from './planPick'

interface PickOrderProps {
  lots: ExpiryLot[]
  expired: ExpiryLot[]
  /** Stock that may be issued, base unit. */
  usable: number
  quantity: number
  unitName: string
}

/** Which dates to take from the shelf, in the order the system will deduct them. */
export function PickOrder({ lots, expired, usable, quantity, unitName }: PickOrderProps) {
  if (lots.length === 0) {
    return null
  }
  const picks = planPick(lots, usable, quantity)
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-primary-light/40 px-3 py-3 text-sm">
      {picks.length > 0 ? (
        <>
          <span className="font-semibold text-text-primary">หยิบตามลำดับนี้</span>
          <ol className="flex flex-col gap-1">
            {picks.map((pick, index) => (
              <li key={pick.expiresOn ?? 'undated'} className="flex justify-between gap-3">
                <span>
                  {index + 1}. {pick.expiresOn ? `หมดอายุ ${formatCalendarDate(pick.expiresOn)}` : 'ของที่ยังไม่มีวันหมดอายุ'}
                </span>
                <span className="num font-semibold">{formatQuantity(pick.quantity, unitName)}</span>
              </li>
            ))}
          </ol>
        </>
      ) : (
        <span className="text-text-secondary">ใส่จำนวนรวม แล้วระบบจะบอกว่าให้หยิบของวันไหนก่อน</span>
      )}
      {expired.length > 0 ? (
        <p className="font-medium text-red-700">
          ห้ามจ่าย: หมดอายุแล้ว{' '}
          {formatQuantity(
            expired.reduce((sum, lot) => sum + lot.quantity, 0),
            unitName,
          )}{' '}
          ให้แจ้งเป็นของเสียที่หน้าวันหมดอายุ
        </p>
      ) : null}
    </div>
  )
}
