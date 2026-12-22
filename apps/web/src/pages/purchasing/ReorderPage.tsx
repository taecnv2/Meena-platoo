import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { ArrowDownRight } from 'lucide-react'
import { procurementApi, type ReorderRow } from '@/api/endpoints/procurement'
import { getErrorMessage } from '@/api/errors'
import { Badge } from '@/components/Badge'
import { Button } from '@/components/Button'
import { Card, CardBody } from '@/components/Card'
import { EmptyState } from '@/components/EmptyState'
import { ErrorState } from '@/components/ErrorState'
import { LinkButton } from '@/components/LinkButton'
import { LoadingState } from '@/components/LoadingState'
import { PageHeader } from '@/components/PageHeader'
import { QuantityStepper } from '@/components/QuantityStepper'
import { Select } from '@/components/Select'
import { useToast } from '@/components/Toast'
import { PERMISSIONS } from '@/constants/permissions'
import { usePermission } from '@/hooks/usePermission'
import { cn } from '@/utils/cn'
import { formatCurrency, formatNumber, formatQuantity } from '@/utils/format'
import { useIngredients, useSuppliers, useUnits } from '@/hooks/useMasterData'
import { invalidateAfter } from '@/api/invalidation'
import { getBaseUnitName } from '@/utils/ingredientFormat'
import { busyWeekdays } from '@/utils/weekdayUsage'
import { useOnce } from '@/hooks/useOnce'

const DAY_CHOICES = [3, 7, 14]

interface Draft {
  isSelected?: boolean
  quantity?: string
  supplierId?: string
}

const round2 = (value: number) => Math.round(value * 100) / 100

export function ReorderPage() {
  const once = useOnce()
  const toast = useToast()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const canEditRules = usePermission(PERMISSIONS.INGREDIENTS_UPDATE)
  const [days, setDays] = useState(7)
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [isSaving, setIsSaving] = useState(false)

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['procurement', 'reorder', days],
    queryFn: () => procurementApi.reorder(days),
  })
  const { byId: ingredientMap } = useIngredients()
  const { rows: units, names: unitNameById } = useUnits()
  const { rows: suppliers, names: supplierNameById } = useSuppliers()

  const supplierOptions = (suppliers ?? [])
    .filter((supplier) => supplier.status === 'ACTIVE')
    .map((supplier) => ({ value: supplier._id, label: supplier.name }))

  const setDraft = (id: string, patch: Draft) => setDrafts((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }))

  /** Price per order unit: the supplier's latest, else the ingredient's cost in the system. */
  const priceFrom = (row: ReorderRow, supplierId: string) => {
    const last = row.prices.find((price) => price.supplierId === supplierId)?.unitCost
    return { isKnown: last !== undefined, value: round2((last ?? ingredientMap.get(row.ingredientId)?.defaultCost ?? 0) * row.factor) }
  }

  const lines = (data?.rows ?? []).map((row) => {
    const draft = drafts[row.ingredientId] ?? {}
    const quantityText = draft.quantity ?? String(row.suggestedQuantity)
    const quantity = Number(quantityText) || 0
    const supplierId = draft.supplierId ?? row.supplierId ?? ''
    const price = priceFrom(row, supplierId)
    const cheapest = row.prices[0]
    const saving =
      cheapest && price.isKnown && cheapest.supplierId !== supplierId
        ? round2((price.value - priceFrom(row, cheapest.supplierId).value) * quantity)
        : 0
    return {
      row,
      quantityText,
      quantity,
      supplierId,
      price,
      total: round2(quantity * price.value),
      isSelected: draft.isSelected ?? row.isUrgent,
      cheaper: saving > 0 && cheapest ? { supplierId: cheapest.supplierId, saving } : null,
    }
  })
  const selected = lines.filter((line) => line.isSelected)
  const isIncomplete = (line: (typeof lines)[number]) => !line.supplierId || !(line.quantity > 0)
  const incompleteCount = selected.filter(isIncomplete).length
  const orderCount = new Set(selected.map((line) => line.supplierId).filter(Boolean)).size
  const grandTotal = selected.reduce((sum, line) => sum + line.total, 0)
  const isAllSelected = lines.length > 0 && selected.length === lines.length

  const changeDays = (value: number) => {
    setDays(value)
    // Quantities are worked out again for the new period; chosen suppliers still stand.
    setDrafts((prev) => Object.fromEntries(Object.entries(prev).map(([id, draft]) => [id, { ...draft, quantity: undefined }])))
  }

  const createOrders = once(async () => {
    setIsSaving(true)
    try {
      const orders = await procurementApi.createOrders(
        selected.map((line) => ({
          supplierId: line.supplierId,
          ingredientId: line.row.ingredientId,
          orderedQuantity: line.quantity,
          unitId: line.row.unitId,
          unitCost: line.price.value,
        })),
      )
      toast.show('success', `สร้างใบสั่งซื้อ ${formatNumber(orders.length)} ใบแล้ว รออนุมัติ`)
      navigate('/purchasing')
    } catch (createError) {
      toast.show('error', getErrorMessage(createError))
    } finally {
      await invalidateAfter(queryClient, 'purchaseChanged')
      setIsSaving(false)
    }
  })

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="ควรสั่งซื้อ"
        description="คิดจากของที่เหลือ ของที่กำลังมา และวันไหนในสัปดาห์ที่ใช้มาก แก้จำนวนได้ก่อนสั่ง"
        actions={
          <>
            <LinkButton to="/purchasing/prices" variant="secondary">
              เทียบราคา
            </LinkButton>
            {canEditRules ? (
              <LinkButton to="/master-data/order-setup" variant="secondary">
                ตั้งค่า
              </LinkButton>
            ) : null}
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium text-text-primary">สั่งให้พอใช้</span>
        {DAY_CHOICES.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={days === value}
            onClick={() => changeDays(value)}
            className={cn(
              'min-h-11 rounded-full border px-4 text-sm font-medium transition-colors',
              days === value ? 'border-primary bg-primary text-white' : 'border-slate-300/80 bg-white/80 text-text-primary hover:bg-white',
            )}
          >
            {value} วัน
          </button>
        ))}
      </div>

      {isLoading ? (
        <LoadingState />
      ) : !data ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : lines.length === 0 ? (
        <Card>
          <EmptyState title="ยังไม่มีอะไรต้องสั่ง" description={`ของที่มีและที่กำลังมาพอใช้อีก ${days} วัน`} />
        </Card>
      ) : (
        <Card>
          <CardBody className="sm:overflow-x-auto">
            <table className="table-stack w-full text-left text-sm sm:min-w-[900px]">
              <thead className="text-text-secondary">
                <tr>
                  <th className="py-2 pr-3 font-semibold">วัตถุดิบ</th>
                  <th className="py-2 pr-3 font-semibold">เหลือ</th>
                  <th className="py-2 pr-3 font-semibold">พอใช้อีก</th>
                  <th className="py-2 pr-3 font-semibold">จำนวนที่สั่ง</th>
                  <th className="py-2 pr-3 font-semibold">Supplier</th>
                  <th className="py-2 text-right font-semibold">รวม</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60">
                {lines.map((line) => {
                  const { row } = line
                  const ingredient = ingredientMap.get(row.ingredientId)
                  const name = ingredient?.name ?? '-'
                  const baseUnit = getBaseUnitName(ingredient, units)
                  const orderUnit = unitNameById.get(row.unitId) ?? ''
                  const busyDays = row.usageByWeekday ? busyWeekdays(row.usageByWeekday) : null
                  const cheaperName = line.cheaper ? (supplierNameById.get(line.cheaper.supplierId) ?? '') : ''
                  return (
                    <tr key={row.ingredientId} className={cn('align-top', !line.isSelected && 'text-text-secondary')}>
                      <td className="py-3 pr-3">
                        <label className="flex cursor-pointer items-start gap-3">
                          <input
                            type="checkbox"
                            className="mt-0.5 size-5 shrink-0 accent-primary"
                            checked={line.isSelected}
                            onChange={(event) => setDraft(row.ingredientId, { isSelected: event.target.checked })}
                          />
                          <span className="flex flex-col gap-0.5">
                            <span className="font-semibold text-text-primary">{name}</span>
                            <span className="text-xs font-normal text-text-secondary">
                              {row.averageDailyUsage > 0
                                ? `ใช้เฉลี่ยวันละ ${formatQuantity(row.averageDailyUsage, baseUnit)}`
                                : 'ยังไม่มีประวัติการใช้ เติมให้ถึงขั้นต่ำ'}
                              {row.factor > 1 ? ` · 1 ${orderUnit} = ${formatQuantity(row.factor, baseUnit)}` : ''}
                            </span>
                            {row.expectedUsage && row.averageDailyUsage > 0 ? (
                              <span className="text-xs font-normal text-text-secondary">
                                รอบนี้คาดว่าใช้ {formatQuantity(row.expectedUsage, baseUnit)}
                                {busyDays ? ` ใช้มากวัน ${busyDays}` : ''}
                              </span>
                            ) : null}
                            {row.isCappedByShelfLife ? (
                              <span className="text-xs font-normal text-amber-700">
                                เก็บได้ {formatNumber(ingredient?.shelfLifeDays ?? 0)} วัน จึงแนะนำเท่าที่ใช้ทัน
                              </span>
                            ) : null}
                          </span>
                        </label>
                      </td>
                      <td className="py-3 pr-3" data-label="เหลือ">
                        <span className="flex flex-col">
                          <span className="num">{formatQuantity(row.onHand, baseUnit)}</span>
                          {row.incoming > 0 ? (
                            <span className="text-xs text-text-secondary">กำลังมา {formatQuantity(row.incoming, baseUnit)}</span>
                          ) : null}
                        </span>
                      </td>
                      <td className="py-3 pr-3" data-label="พอใช้อีก">
                        <span className="flex flex-col items-end gap-1 sm:items-start">
                          <span className="num">{row.daysLeft === null ? '-' : `${formatNumber(row.daysLeft)} วัน`}</span>
                          {row.isUrgent ? (
                            <span className="whitespace-nowrap">
                              <Badge color="danger">ควรสั่งวันนี้</Badge>
                            </span>
                          ) : null}
                        </span>
                      </td>
                      <td className="py-3 pr-3" data-label="จำนวนที่สั่ง">
                        <span className="flex items-center gap-2">
                          <QuantityStepper
                            label={`จำนวนที่สั่งของ ${name}`}
                            value={line.quantityText}
                            isInvalid={line.isSelected && !(line.quantity > 0)}
                            onChange={(quantity) => setDraft(row.ingredientId, { quantity, isSelected: true })}
                          />
                          <span className="whitespace-nowrap">{orderUnit}</span>
                        </span>
                      </td>
                      <td className="py-3 pr-3" data-label="Supplier">
                        <div className="flex w-56 flex-col gap-1 text-left">
                          <Select
                            id={`supplier-${row.ingredientId}`}
                            aria-label={`Supplier ของ ${name}`}
                            placeholder="เลือก Supplier"
                            options={supplierOptions}
                            value={line.supplierId}
                            error={line.isSelected && !line.supplierId ? 'ยังไม่ได้เลือก' : undefined}
                            onChange={(event) => setDraft(row.ingredientId, { supplierId: event.target.value })}
                          />
                          {line.supplierId ? (
                            <span className="text-xs text-text-secondary">
                              {formatCurrency(line.price.value)} ต่อ{orderUnit}
                              {line.price.isKnown ? '' : ' (ยังไม่เคยซื้อจากเจ้านี้ ใช้ราคาในระบบ)'}
                            </span>
                          ) : null}
                          {line.cheaper ? (
                            <button
                              type="button"
                              className="flex min-h-11 items-center gap-1 text-left text-sm font-medium text-green-700 hover:underline"
                              onClick={() => setDraft(row.ingredientId, { supplierId: line.cheaper?.supplierId })}
                            >
                              <ArrowDownRight className="size-4 shrink-0" />
                              เปลี่ยนเป็น {cheaperName} ถูกกว่า {formatCurrency(line.cheaper.saving)}
                            </button>
                          ) : null}
                        </div>
                      </td>
                      <td className="num py-3 text-right font-semibold" data-label="รวม">
                        {formatCurrency(line.total)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </CardBody>
        </Card>
      )}

      {lines.length > 0 ? (
        <Card>
          <CardBody className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col text-sm">
              <span className="font-semibold text-text-primary">
                เลือกแล้ว {formatNumber(selected.length)} รายการ
                {orderCount > 0 ? ` จะได้ใบสั่งซื้อ ${formatNumber(orderCount)} ใบ แยกตาม Supplier` : ''}
              </span>
              <span className={incompleteCount > 0 ? 'text-red-700' : 'text-text-secondary'}>
                {incompleteCount > 0
                  ? `อีก ${formatNumber(incompleteCount)} รายการยังไม่มี Supplier หรือจำนวน`
                  : 'ใบสั่งซื้อยังต้องอนุมัติก่อนเหมือนเดิม'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button
                variant="ghost"
                onClick={() =>
                  setDrafts((prev) =>
                    Object.fromEntries(
                      lines.map(({ row }) => [row.ingredientId, { ...prev[row.ingredientId], isSelected: !isAllSelected }]),
                    ),
                  )
                }
              >
                {isAllSelected ? 'ไม่เลือกเลย' : 'เลือกทั้งหมด'}
              </Button>
              <span className="num text-xl font-bold text-text-primary">{formatCurrency(grandTotal)}</span>
              <Button
                size="lg"
                onClick={() => void createOrders()}
                isLoading={isSaving}
                disabled={selected.length === 0 || incompleteCount > 0}
              >
                สร้างใบสั่งซื้อ
              </Button>
            </div>
          </CardBody>
        </Card>
      ) : null}
    </div>
  )
}
