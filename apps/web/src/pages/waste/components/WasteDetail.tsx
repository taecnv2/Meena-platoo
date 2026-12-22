import { useQuery } from '@tanstack/react-query'
import { ImageOff } from 'lucide-react'
import { wasteApi, type WasteReview } from '@/api/endpoints/waste'
import { Alert } from '@/components/Alert'
import { Button } from '@/components/Button'
import { Card } from '@/components/Card'
import { WASTE_REASON_LABEL } from '@/constants/labels'
import { useIngredientNames, useZones } from '@/hooks/useMasterData'
import { useUserNames } from '@/hooks/useUserNames'
import type { Waste } from '@/types/entities'
import { formatShortDateTime } from '@/utils/calendarDate'
import { formatCurrency, formatNumber } from '@/utils/format'
import { IngredientLink } from '@/components/DetailLink'

interface WasteDetailProps {
  waste: Waste
  review: WasteReview['pending']['items'][number] | undefined
  canApprove: boolean
  onApprove: () => void
  onReject: () => void
}

/** Everything needed to decide on one report, without opening anything else. */
export function WasteDetail({ waste, review, canApprove, onApprove, onReject }: WasteDetailProps) {
  const { nameOf, quantityOf } = useIngredientNames()
  const { nameOf: zoneName } = useZones()
  const userNames = useUserNames()
  const quantity = (value: number) => quantityOf(waste.ingredientId, value)
  const isShort = Boolean(review && review.leftAfter < 0)
  const facts: Array<[string, string]> = [
    ['จำนวน', quantity(waste.quantity)],
    ['มูลค่าที่เสีย', waste.unitCost > 0 ? formatCurrency(waste.quantity * waste.unitCost) : 'ยังไม่มีราคา'],
    ['สาเหตุ', WASTE_REASON_LABEL[waste.reason]],
    ['โซน', zoneName(waste.zoneId)],
    ['แจ้งโดย', `${userNames.get(waste.reportedBy) ?? '-'} ${formatShortDateTime(waste.createdAt)}`],
    ...(review ? [['เหลือในโซนหลังตัด', isShort ? `มีแค่ ${quantity(review.zoneQuantity)}` : quantity(review.leftAfter)] as [string, string]] : []),
    ...(waste.remark ? [['หมายเหตุ', waste.remark] as [string, string]] : []),
  ]

  return (
    <Card className="flex min-w-0 flex-col gap-4 p-4 sm:p-5">
      <h2 className="text-lg font-bold">
        <IngredientLink id={waste.ingredientId}>{nameOf(waste.ingredientId)}</IngredientLink>
        <span className="num ml-2 whitespace-nowrap text-sm font-normal text-text-secondary">{waste.code}</span>
      </h2>
      <WastePicture waste={waste} name={nameOf(waste.ingredientId)} />
      <dl className="flex flex-col gap-2.5 text-sm">
        {facts.map(([label, value]) => (
          <div key={label} className="flex items-start justify-between gap-4">
            <dt className="shrink-0 text-text-secondary">{label}</dt>
            <dd className="text-right font-semibold text-text-primary">{value}</dd>
          </div>
        ))}
      </dl>
      {isShort ? (
        <Alert tone="danger">
          <p>ของในโซนนี้น้อยกว่าที่แจ้ง อนุมัติไม่ได้จนกว่าจะปรับยอดหรือรับของเข้า</p>
        </Alert>
      ) : null}
      {review && review.repeats.count > 1 ? (
        <Alert tone="warning">
          <p>
            แจ้งของนี้เป็นครั้งที่ {formatNumber(review.repeats.count)} ใน 7 วัน
            {review.repeats.value > 0 ? ` รวม ${formatCurrency(review.repeats.value)}` : ''} ควรดูว่าสั่งเยอะไปหรือเก็บไม่เย็นพอ
          </p>
        </Alert>
      ) : null}
      {canApprove ? (
        <div className="flex gap-2">
          <Button className="flex-1" disabled={isShort} onClick={onApprove}>
            อนุมัติและตัดสต๊อก
          </Button>
          <Button variant="secondary" onClick={onReject}>
            ไม่อนุมัติ
          </Button>
        </div>
      ) : (
        <p className="text-sm text-text-secondary">รอผู้จัดการอนุมัติ สต๊อกยังไม่ลด</p>
      )}
    </Card>
  )
}

export function WastePicture({ waste, name }: { waste: Waste; name: string }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ['waste-photo', waste._id],
    queryFn: () => wasteApi.photo(waste._id),
    enabled: Boolean(waste.hasPhoto),
    staleTime: Infinity,
    retry: false,
  })
  if (data) {
    return <img src={data.dataUrl} alt={`รูป ${name} ที่แจ้งเสีย`} className="max-h-80 w-full rounded-2xl bg-slate-100 object-contain" />
  }
  return (
    <div className="flex min-h-24 items-center justify-center gap-2 rounded-2xl bg-slate-100/80 px-4 text-sm text-text-secondary">
      {isLoading ? null : <ImageOff className="size-5" />}
      {!waste.hasPhoto ? 'ไม่ได้แนบรูป' : error ? 'เปิดรูปไม่ได้ รูปเก็บไว้ 180 วัน' : 'กำลังโหลดรูป...'}
    </div>
  )
}
