import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { requisitionsApi } from '@/api/endpoints/requisitions'
import { Badge } from '@/components/Badge'
import { Button } from '@/components/Button'
import { Card, CardBody, CardHeader } from '@/components/Card'
import { ErrorState } from '@/components/ErrorState'
import { LoadingState } from '@/components/LoadingState'
import { QuantityStepper } from '@/components/QuantityStepper'
import { formatCurrency, formatNumber } from '@/utils/format'
import type { Requisition } from '@/types/entities'

interface ApprovalPanelProps {
  requisition: Requisition
  ingredientName: (id: string) => string
  unitName: (code: string) => string
  fromZoneName: string
  toZoneName: string
  canReject: boolean
  isSaving: boolean
  onApprove: (items: Array<{ ingredientId: string; approvedQuantity: number }>) => void
  onReject: () => void
}

/** What was asked for next to what both zones really hold, with an editable approved quantity per line. */
export function ApprovalPanel({
  requisition,
  ingredientName,
  unitName,
  fromZoneName,
  toZoneName,
  canReject,
  isSaving,
  onApprove,
  onReject,
}: ApprovalPanelProps) {
  const [quantities, setQuantities] = useState<Record<string, string>>(() =>
    Object.fromEntries(requisition.items.map((item) => [item.ingredientId, String(item.requestedQuantity)])),
  )
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['requisitions', requisition._id, 'availability'],
    queryFn: () => requisitionsApi.availability(requisition._id),
  })

  if (isLoading) {
    return <LoadingState />
  }
  if (!data) {
    return <ErrorState error={error} onRetry={() => void refetch()} />
  }

  const stockById = new Map(data.map((row) => [row.ingredientId, row]))
  const rows = requisition.items.map((item) => {
    const text = quantities[item.ingredientId] ?? ''
    const stock = stockById.get(item.ingredientId)
    const approved = Number(text) || 0
    const available = stock?.available ?? 0
    // Stock already approved for another requisition is still on the shelf, but not free to promise again.
    const free = Math.max(0, Math.round((available - (stock?.reserved ?? 0)) * 10000) / 10000)
    return {
      item,
      text,
      approved,
      available,
      free,
      stock,
      isShort: approved > available,
      isPromised: approved > free && approved <= available,
      isInvalid: Number(text) < 0,
    }
  })
  const hasShort = rows.some((row) => row.isShort)
  const canFit = rows.some((row) => row.isShort || row.isPromised)
  const canApprove = !hasShort && !rows.some((row) => row.isInvalid) && rows.some((row) => row.approved > 0)
  const totalValue = rows.reduce((sum, row) => sum + row.approved * row.item.unitCost, 0)

  const fitToStock = () =>
    setQuantities((prev) => ({
      ...prev,
      ...Object.fromEntries(rows.filter((row) => row.isShort || row.isPromised).map((row) => [row.item.ingredientId, String(row.free)])),
    }))

  return (
    <Card>
      <CardHeader className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium text-text-primary">ตรวจจำนวนก่อนอนุมัติ</span>
        {canFit ? (
          <Button variant="secondary" size="sm" onClick={fitToStock}>
            ลดให้เท่าของที่เหลือให้เบิก
          </Button>
        ) : null}
      </CardHeader>
      <CardBody className="sm:overflow-x-auto">
        <table className="table-stack w-full text-left text-sm sm:min-w-[860px]">
          <thead className="text-text-secondary">
            <tr>
              <th className="py-2 pr-3 font-semibold">วัตถุดิบ</th>
              <th className="py-2 pr-3 font-semibold">{toZoneName} เหลือ</th>
              <th className="py-2 pr-3 font-semibold">{fromZoneName} มี</th>
              <th className="py-2 pr-3 font-semibold">ขอเบิก</th>
              <th className="py-2 pr-3 font-semibold">อนุมัติ</th>
              <th className="py-2 pr-3 font-semibold">{fromZoneName} จะเหลือ</th>
              <th className="py-2 font-semibold">ผลตรวจ</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/60">
            {rows.map(({ item, text, approved, available, stock, isShort, isPromised, isInvalid }) => {
              const name = ingredientName(item.ingredientId)
              return (
                <tr key={item.ingredientId}>
                  <td className="py-2 pr-3">
                    <div className="flex flex-col">
                      <span className="font-medium text-text-primary">{name}</span>
                      <span className="text-xs font-normal text-text-secondary">หน่วย: {unitName(item.unit)}</span>
                    </div>
                  </td>
                  <td className="num py-2 pr-3" data-label={`${toZoneName} เหลือ`}>
                    {formatNumber(stock?.requesterQuantity ?? 0)}
                  </td>
                  <td className="py-2 pr-3" data-label={`${fromZoneName} มี`}>
                    <div className="flex flex-col">
                      <span className="num">{formatNumber(available)}</span>
                      {stock && stock.reserved > 0 ? (
                        <span className="text-xs text-amber-700">รอจ่ายใบอื่น {formatNumber(stock.reserved)}</span>
                      ) : null}
                    </div>
                  </td>
                  <td className="num py-2 pr-3" data-label="ขอเบิก">
                    {formatNumber(item.requestedQuantity)}
                  </td>
                  <td className="py-2 pr-3" data-label="อนุมัติ">
                    <QuantityStepper
                      label={`จำนวนอนุมัติ ${name}`}
                      value={text}
                      isInvalid={isShort || isInvalid}
                      onChange={(value) => setQuantities((prev) => ({ ...prev, [item.ingredientId]: value }))}
                    />
                  </td>
                  <td className="num py-2 pr-3" data-label={`${fromZoneName} จะเหลือ`}>
                    {isShort ? '-' : formatNumber(available - approved)}
                  </td>
                  <td className="py-2" data-label="ผลตรวจ">
                    {isShort ? (
                      <Badge color="danger">ของไม่พอ</Badge>
                    ) : isPromised ? (
                      <Badge color="warning">ชนกับใบอื่น</Badge>
                    ) : approved <= 0 ? (
                      <Badge>ไม่ให้เบิก</Badge>
                    ) : approved < item.requestedQuantity ? (
                      <Badge color="warning">ให้บางส่วน</Badge>
                    ) : (
                      <Badge color="success">ให้ครบ</Badge>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </CardBody>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/70 px-5 py-4">
        <div className="flex flex-col text-sm text-text-secondary">
          <span>
            มูลค่าที่อนุมัติ <span className="num ml-1 text-lg font-bold text-text-primary">{formatCurrency(totalValue)}</span>
          </span>
          {hasShort ? <span className="font-medium text-danger">มีรายการที่อนุมัติเกินของที่มี</span> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          {canReject ? (
            <Button variant="secondary" onClick={onReject} disabled={isSaving}>
              ปฏิเสธ
            </Button>
          ) : null}
          <Button
            disabled={!canApprove}
            isLoading={isSaving}
            onClick={() => onApprove(rows.map((row) => ({ ingredientId: row.item.ingredientId, approvedQuantity: row.approved })))}
          >
            อนุมัติตามจำนวนนี้
          </Button>
        </div>
      </div>
    </Card>
  )
}
