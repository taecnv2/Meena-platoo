import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { inventoryApi } from '@/api/endpoints/inventory'
import { Badge } from '@/components/Badge'
import { Button } from '@/components/Button'
import { Card, CardBody } from '@/components/Card'
import { EmptyState } from '@/components/EmptyState'
import { ErrorState } from '@/components/ErrorState'
import { LinkButton } from '@/components/LinkButton'
import { LoadingState } from '@/components/LoadingState'
import { PageHeader } from '@/components/PageHeader'
import { StatusTile } from '@/components/StatusTile'
import { PERMISSIONS } from '@/constants/permissions'
import { usePermission } from '@/hooks/usePermission'
import type { ExpiryLot } from '@/types/entities'
import { formatCalendarDate } from '@/utils/calendarDate'
import { formatCurrency, formatNumber, formatQuantity } from '@/utils/format'
import { useIngredients, useSuppliers, useUnits, useZones } from '@/hooks/useMasterData'
import { invalidateAfter } from '@/api/invalidation'
import { getBaseUnitName } from '@/utils/ingredientFormat'
import { type Dialog, LotDialog } from './components/LotDialog'

type Filter = 'all' | 'expired' | 'expiring' | 'risk'

const isAtRisk = (lot: ExpiryLot) => lot.status !== 'EXPIRED' && (lot.atRiskQuantity ?? 0) > 0

const MATCHES: Record<Filter, (lot: ExpiryLot) => boolean> = {
  all: () => true,
  expired: (lot) => lot.status === 'EXPIRED',
  expiring: (lot) => lot.status === 'EXPIRING',
  risk: isAtRisk,
}

export function ExpiryPage() {
  const queryClient = useQueryClient()
  const canEditDates = usePermission(PERMISSIONS.INVENTORY_ADJUST)
  const canReportWaste = usePermission(PERMISSIONS.WASTE_CREATE)
  const canEditRules = usePermission(PERMISSIONS.INGREDIENTS_UPDATE)
  const [filter, setFilter] = useState<Filter>('all')
  const [dialog, setDialog] = useState<Dialog | null>(null)

  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['inventory', 'lots'], queryFn: inventoryApi.lots })
  const { rows: ingredients, byId: ingredientMap } = useIngredients()
  const { rows: units } = useUnits()
  const { names: zoneNameById } = useZones()
  const { names: supplierNameById } = useSuppliers()

  if (isLoading) {
    return <LoadingState />
  }
  if (!data) {
    return <ErrorState error={error} onRetry={() => void refetch()} />
  }

  const { lots, undated, warningDays } = data
  const nameOf = (ingredientId: string) => ingredientMap.get(ingredientId)?.name ?? '-'
  const quantityOf = (ingredientId: string, quantity: number) =>
    formatQuantity(quantity, getBaseUnitName(ingredientMap.get(ingredientId), units))
  const count = (key: Filter) => lots.filter(MATCHES[key]).length
  const value = (key: Filter) =>
    lots.filter(MATCHES[key]).reduce((sum, lot) => sum + (key === 'risk' ? (lot.atRiskValue ?? 0) : lot.value), 0)
  const shown = lots.filter(MATCHES[filter])
  const isTrackingAnything = (ingredients ?? []).some((ingredient) => ingredient.trackExpiry)
  const hasActions = canEditDates || canReportWaste

  const tiles = [
    { key: 'all', label: 'ของสดทั้งหมด', tone: 'default' },
    { key: 'expired', label: 'หมดอายุแล้ว', tone: 'danger' },
    { key: 'expiring', label: `หมดใน ${formatNumber(warningDays)} วัน`, tone: 'warning' },
    { key: 'risk', label: 'อาจใช้ไม่ทัน', tone: 'warning' },
  ] as const

  const closeAndRefresh = async () => {
    setDialog(null)
    await invalidateAfter(queryClient, 'stockChanged', 'wasteChanged')
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="วันหมดอายุ"
        description="ของที่หมดก่อนอยู่บนสุด ระบบจะตัดของที่หมดก่อนออกก่อนเสมอ"
        actions={
          canEditRules ? (
            <LinkButton to="/master-data/order-setup" variant="secondary">
              เลือกของที่ต้องใส่วันหมดอายุ
            </LinkButton>
          ) : null
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map(({ key, label, tone }) => (
          <StatusTile
            key={key}
            label={label}
            value={`${formatNumber(count(key))} ล็อต`}
            hint={formatCurrency(value(key))}
            tone={count(key) > 0 ? tone : 'default'}
            isActive={filter === key}
            onClick={() => setFilter(key)}
          />
        ))}
      </div>

      {shown.length === 0 ? (
        <Card>
          <EmptyState
            title={
              filter !== 'all'
                ? 'ไม่มีของในกลุ่มนี้'
                : isTrackingAnything
                  ? 'ยังไม่มีของที่มีวันหมดอายุ'
                  : 'ยังไม่ได้เลือกว่าของชนิดไหนต้องใส่วันหมดอายุ'
            }
            description={
              filter !== 'all'
                ? undefined
                : isTrackingAnything
                  ? 'วันหมดอายุจะขึ้นที่นี่เมื่อรับของสดเข้าสต๊อก'
                  : 'เปิดเฉพาะของสดที่เสียง่าย ของแห้งไม่ต้องใส่'
            }
          />
        </Card>
      ) : (
        <Card>
          <CardBody className="sm:overflow-x-auto">
            <table className="table-stack w-full text-left text-sm sm:min-w-[900px]">
              <thead className="text-text-secondary">
                <tr>
                  <th className="py-2 pr-3 font-semibold">วัตถุดิบ</th>
                  <th className="py-2 pr-3 font-semibold">โซน</th>
                  <th className="py-2 pr-3 font-semibold">รับเข้า</th>
                  <th className="py-2 pr-3 font-semibold">หมดอายุ</th>
                  <th className="py-2 pr-3 font-semibold">เหลือ</th>
                  <th className="py-2 pr-3 font-semibold">มูลค่า</th>
                  <th className="py-2 pr-3 font-semibold">จะใช้ทันไหม</th>
                  {hasActions ? <th className="py-2 font-semibold">จัดการ</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60">
                {shown.map((lot) => (
                  <tr key={lot.id}>
                    <td className="py-3 pr-3">
                      <span className="flex flex-col">
                        <span className="font-semibold text-text-primary">{nameOf(lot.ingredientId)}</span>
                        {lot.supplierId && supplierNameById.has(lot.supplierId) ? (
                          <span className="text-xs font-normal text-text-secondary">จาก {supplierNameById.get(lot.supplierId)}</span>
                        ) : null}
                      </span>
                    </td>
                    <td className="py-3 pr-3" data-label="โซน">
                      {zoneNameById.get(lot.zoneId) ?? '-'}
                    </td>
                    <td className="py-3 pr-3" data-label="รับเข้า">
                      {formatCalendarDate(lot.receivedOn)}
                    </td>
                    <td className="py-3 pr-3" data-label="หมดอายุ">
                      <span className="flex flex-col items-end gap-1 sm:items-start">
                        {formatCalendarDate(lot.expiresOn)}
                        <DaysLeftBadge lot={lot} />
                      </span>
                    </td>
                    <td className="num py-3 pr-3" data-label="เหลือ">
                      {quantityOf(lot.ingredientId, lot.quantity)}
                    </td>
                    <td className="num py-3 pr-3" data-label="มูลค่า">
                      {formatCurrency(lot.value)}
                    </td>
                    <td className="py-3 pr-3" data-label="จะใช้ทันไหม">
                      {lot.status === 'EXPIRED' ? (
                        <span className="font-medium text-red-700">ห้ามใช้</span>
                      ) : lot.atRiskQuantity === null ? (
                        <span className="text-text-secondary">ยังไม่มีประวัติการใช้</span>
                      ) : lot.atRiskQuantity > 0 ? (
                        <span className="font-medium text-amber-700">
                          อาจเหลือ {quantityOf(lot.ingredientId, lot.atRiskQuantity)} ({formatCurrency(lot.atRiskValue ?? 0)})
                        </span>
                      ) : (
                        <span className="text-green-700">ใช้ทัน</span>
                      )}
                    </td>
                    {hasActions ? (
                      <td className="py-3" data-label="จัดการ">
                        {lot.isWastePending ? (
                          <Badge color="warning">รออนุมัติของเสีย</Badge>
                        ) : (
                          <span className="flex flex-wrap justify-end gap-2 sm:justify-start">
                            {canEditDates ? (
                              <Button size="sm" variant="secondary" onClick={() => setDialog({ kind: 'date', lot })}>
                                แก้วันหมดอายุ
                              </Button>
                            ) : null}
                            {canReportWaste ? (
                              <Button
                                size="sm"
                                variant={lot.status === 'EXPIRED' ? 'danger' : 'secondary'}
                                onClick={() => setDialog({ kind: 'waste', lot })}
                              >
                                แจ้งเป็นของเสีย
                              </Button>
                            ) : null}
                          </span>
                        )}
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </CardBody>
        </Card>
      )}

      {undated.length > 0 ? (
        <Card>
          <CardBody className="flex flex-col gap-3">
            <div>
              <h2 className="text-lg font-semibold text-text-primary">ของสดที่ยังไม่มีวันหมดอายุ</h2>
              <p className="text-sm text-text-secondary">เป็นของที่มีอยู่ก่อนเปิดใช้ หรือเจอเพิ่มตอนตรวจนับ ระบบจะตัดของกลุ่มนี้ออกก่อน</p>
            </div>
            <ul className="flex flex-col divide-y divide-slate-200/60">
              {undated.map((stock) => (
                <li
                  key={`${stock.ingredientId}-${stock.zoneId}`}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                >
                  <span className="flex flex-col">
                    <span className="font-semibold text-text-primary">{nameOf(stock.ingredientId)}</span>
                    <span className="text-text-secondary">
                      {zoneNameById.get(stock.zoneId) ?? '-'} · {quantityOf(stock.ingredientId, stock.quantity)}
                    </span>
                  </span>
                  {canEditDates ? (
                    <Button size="sm" variant="secondary" onClick={() => setDialog({ kind: 'undated', stock })}>
                      ใส่วันหมดอายุ
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      ) : null}

      {dialog ? (
        <LotDialog
          dialog={dialog}
          today={data.today}
          name={nameOf(dialog.kind === 'undated' ? dialog.stock.ingredientId : dialog.lot.ingredientId)}
          unitName={getBaseUnitName(
            ingredientMap.get(dialog.kind === 'undated' ? dialog.stock.ingredientId : dialog.lot.ingredientId),
            units,
          )}
          shelfLifeDays={
            ingredientMap.get(dialog.kind === 'undated' ? dialog.stock.ingredientId : dialog.lot.ingredientId)?.shelfLifeDays ?? null
          }
          onClose={() => setDialog(null)}
          onSaved={() => void closeAndRefresh()}
        />
      ) : null}
    </div>
  )
}

function DaysLeftBadge({ lot }: { lot: ExpiryLot }) {
  if (lot.status === 'EXPIRED') {
    return <Badge color="danger">หมดแล้ว {formatNumber(-lot.daysLeft)} วัน</Badge>
  }
  const text = lot.daysLeft === 0 ? 'หมดวันนี้' : `อีก ${formatNumber(lot.daysLeft)} วัน`
  return <Badge color={lot.status === 'EXPIRING' ? 'warning' : 'gray'}>{text}</Badge>
}
