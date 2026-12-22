import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronDown, Trash2 } from 'lucide-react'
import { inventoryApi, stockMovementsApi } from '@/api/endpoints/inventory'
import { ingredientsApi } from '@/api/endpoints/ingredients'
import { unitsApi } from '@/api/endpoints/units'
import { zonesApi } from '@/api/endpoints/zones'
import { getErrorMessage } from '@/api/errors'
import { Button } from '@/components/Button'
import { Card, CardBody } from '@/components/Card'
import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { DateRangeFilter } from '@/components/DateRangeFilter'
import { IngredientAdder } from '@/components/IngredientAdder'
import { Input } from '@/components/Input'
import { PageHeader } from '@/components/PageHeader'
import { QuantityStepper } from '@/components/QuantityStepper'
import { Select } from '@/components/Select'
import { UnitSelect } from '@/components/UnitSelect'
import { useToast } from '@/components/Toast'
import { useAccessibleZoneIds } from '@/hooks/useZoneAccess'
import { useUserNames } from '@/hooks/useUserNames'
import { STOCK_OUT_REASON_LABEL } from '@/constants/labels'
import { formatCalendarDate } from '@/utils/calendarDate'
import { cn } from '@/utils/cn'
import type { DateRangeValue } from '@/utils/dateRange'
import { formatDateTime, formatNumber, formatQuantity } from '@/utils/format'
import { getUnitOptions } from '@/utils/units'
import { STOCK_OUT_REASONS, type ExpiryLot, type StockMovement, type StockOutReason } from '@/types/entities'
import { planPick } from './components/planPick'
import {
  buildUnitNameByCode,
  formatKeyedQuantity,
  formatMovementReason,
  formatWeight,
  getBaseUnitName,
  toOptionalNumber,
} from './components/inventoryFormat'

interface IssueLine {
  ingredientId: string
  unitId: string
  quantity: string
  weight: string
  remark: string
  isOpen: boolean
}

export function StockOutPage() {
  const toast = useToast()
  const queryClient = useQueryClient()
  const userNames = useUserNames()
  const accessibleZoneIds = useAccessibleZoneIds()
  const [zoneChoice, setZoneChoice] = useState('')
  const [reason, setReason] = useState<StockOutReason>('KITCHEN_USE')
  const [lines, setLines] = useState<IssueLine[]>([])
  const [showErrors, setShowErrors] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [dateRange, setDateRange] = useState<DateRangeValue>({ dateFrom: null, dateTo: null })

  const { data: ingredients } = useQuery({ queryKey: ['ingredients'], queryFn: ingredientsApi.list })
  const { data: zones } = useQuery({ queryKey: ['zones'], queryFn: zonesApi.list })
  const { data: units } = useQuery({ queryKey: ['units'], queryFn: unitsApi.list })
  const ingredientMap = useMemo(() => new Map((ingredients ?? []).map((i) => [i._id, i])), [ingredients])
  const zoneMap = useMemo(() => new Map((zones ?? []).map((z) => [z._id, z.name])), [zones])
  const unitNameByCode = useMemo(() => buildUnitNameByCode(units), [units])

  const accessibleZones = (zones ?? []).filter(
    (z) => z.status === 'ACTIVE' && (!accessibleZoneIds || accessibleZoneIds.includes(z._id)),
  )
  const zoneId = zoneChoice || (accessibleZones.length === 1 ? accessibleZones[0]._id : '')

  const { data: balances } = useQuery({
    queryKey: ['inventory', 'balances', zoneId],
    queryFn: () => inventoryApi.balances({ zoneId }),
    enabled: Boolean(zoneId),
  })
  const { data: expiry } = useQuery({ queryKey: ['inventory', 'lots'], queryFn: inventoryApi.lots })
  /** Dated stock in this zone, soonest expiry first. */
  const lotsById = useMemo(() => {
    const byId = new Map<string, ExpiryLot[]>()
    for (const lot of expiry?.lots ?? []) {
      if (lot.zoneId === zoneId) {
        byId.set(lot.ingredientId, [...(byId.get(lot.ingredientId) ?? []), lot])
      }
    }
    return byId
  }, [expiry, zoneId])
  const expiredLotsOf = (ingredientId: string) => (lotsById.get(ingredientId) ?? []).filter((lot) => lot.status === 'EXPIRED')
  /** On hand minus expired goods, which can't be issued. */
  const stockById = useMemo(
    () =>
      new Map(
        (balances ?? []).map((row) => {
          const expired = (lotsById.get(row.ingredientId) ?? [])
            .filter((lot) => lot.status === 'EXPIRED')
            .reduce((sum, lot) => sum + lot.quantity, 0)
          return [row.ingredientId, Math.max(0, Math.round((row.quantity - expired) * 10000) / 10000)]
        }),
      ),
    [balances, lotsById],
  )
  // Only what is really in the zone can be issued.
  const issuable = useMemo(
    () => (ingredients ?? []).filter((ingredient) => (stockById.get(ingredient._id) ?? 0) > 0),
    [ingredients, stockById],
  )

  const { data: history, isLoading: isHistoryLoading, error: historyError, refetch: refetchHistory } = useQuery({
    queryKey: ['stock-movements', 'STOCK_OUT', dateRange.dateFrom, dateRange.dateTo],
    queryFn: () =>
      stockMovementsApi.list({
        movementType: 'STOCK_OUT',
        dateFrom: dateRange.dateFrom ?? undefined,
        dateTo: dateRange.dateTo ?? undefined,
      }),
  })

  const updateLine = (ingredientId: string, patch: Partial<IssueLine>) =>
    setLines((prev) => prev.map((line) => (line.ingredientId === ingredientId ? { ...line, ...patch } : line)))

  const baseQuantityOf = (line: IssueLine) => {
    const factor =
      getUnitOptions(ingredientMap.get(line.ingredientId), units).find((option) => option.unitId === line.unitId)?.factor ?? 1
    return (Number(line.quantity) || 0) * factor
  }
  /** What stays in the zone after this line, in the base unit. */
  const remainingOf = (line: IssueLine) =>
    Math.round(((stockById.get(line.ingredientId) ?? 0) - baseQuantityOf(line)) * 10000) / 10000
  const errorOf = (line: IssueLine) =>
    remainingOf(line) < 0 ? 'เกินของที่มี' : showErrors && !(Number(line.quantity) > 0) ? 'ใส่จำนวนที่มากกว่า 0' : null
  const hasErrors = lines.some((line) => remainingOf(line) < 0 || !(Number(line.quantity) > 0) || Number(line.weight) < 0)

  const save = async () => {
    setShowErrors(true)
    if (!zoneId || lines.length === 0 || hasErrors) {
      return
    }
    setIsSaving(true)
    try {
      await inventoryApi.stockOutBulk({
        zoneId,
        reason,
        items: lines.map((line) => ({
          ingredientId: line.ingredientId,
          unitId: line.unitId || undefined,
          quantity: Number(line.quantity),
          weight: toOptionalNumber(line.weight),
          remark: line.remark.trim() || undefined,
        })),
      })
      toast.show('success', `จ่ายสินค้า ${formatNumber(lines.length)} รายการออกจากสต๊อกแล้ว`)
      setLines([])
      setShowErrors(false)
    } catch (error) {
      toast.show('error', getErrorMessage(error))
    } finally {
      setIsSaving(false)
      await Promise.all(
        ['stock-movements', 'inventory', 'dashboard'].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
      )
    }
  }

  const historyColumns: Array<DataTableColumn<StockMovement>> = [
    { key: 'date', header: 'วันที่', render: (row) => formatDateTime(row.createdAt) },
    { key: 'ingredient', header: 'วัตถุดิบ', render: (row) => ingredientMap.get(row.ingredientId)?.name ?? '-' },
    { key: 'zone', header: 'โซน', render: (row) => zoneMap.get(row.zoneId) ?? '-' },
    { key: 'quantity', header: 'จำนวน', render: (row) => formatKeyedQuantity(row, unitNameByCode) },
    { key: 'reason', header: 'เหตุผล', render: (row) => formatMovementReason(row.reason) ?? '-' },
    { key: 'weight', header: 'น้ำหนัก (กก.)', render: (row) => formatWeight(row.weight) },
    { key: 'performedBy', header: 'ผู้จ่าย', render: (row) => userNames.get(row.performedBy) ?? '-' },
    { key: 'remark', header: 'หมายเหตุ', render: (row) => row.remark || '-' },
  ]

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="จ่ายสินค้า" description="ตัดของออกจากสต๊อกได้หลายรายการในครั้งเดียว" />
      <Card className="relative z-10 max-w-3xl">
        <CardBody className="flex flex-col gap-5">
          <div className="sm:max-w-xs">
            <Select
              id="issue-zone"
              label="จ่ายจากโซน"
              placeholder="เลือกโซน"
              options={accessibleZones.map((z) => ({ value: z._id, label: z.name }))}
              value={zoneId}
              error={showErrors && !zoneId ? 'กรุณาเลือกโซน' : undefined}
              onChange={(event) => {
                setZoneChoice(event.target.value)
                setLines([])
              }}
            />
          </div>

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium text-text-primary">จ่ายเพื่อ</legend>
            <div className="flex flex-wrap gap-2">
              {STOCK_OUT_REASONS.map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={reason === value}
                  onClick={() => setReason(value)}
                  className={cn(
                    'min-h-11 rounded-full border px-4 text-sm font-medium transition-colors',
                    reason === value ? 'border-primary bg-primary text-white' : 'border-slate-300/80 bg-white/80 text-text-primary hover:bg-white',
                  )}
                >
                  {STOCK_OUT_REASON_LABEL[value]}
                </button>
              ))}
            </div>
            {reason === 'KITCHEN_USE' || reason === 'SALE' ? (
              <p className="text-sm text-text-secondary">ถ้าร้านบันทึกยอดขายในระบบ ของที่อยู่ในสูตรถูกตัดให้แล้ว ไม่ต้องจ่ายซ้ำที่นี่</p>
            ) : null}
          </fieldset>

          {lines.length > 0 ? (
            <ul className="flex flex-col divide-y divide-slate-200/70 border-y border-slate-200/70">
              {lines.map((line) => {
                const ingredient = ingredientMap.get(line.ingredientId)
                const name = ingredient?.name ?? '-'
                const baseUnit = getBaseUnitName(ingredient, units)
                const error = errorOf(line)
                return (
                  <li key={line.ingredientId} className="flex flex-col gap-3 py-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex flex-col">
                        <span className="font-semibold text-text-primary">{name}</span>
                        <span className="text-sm text-text-secondary">
                          มี {formatNumber(stockById.get(line.ingredientId) ?? 0)}
                          {remainingOf(line) >= 0 ? ` · จะเหลือ ${formatQuantity(remainingOf(line), baseUnit)}` : ` ${baseUnit}`}
                        </span>
                      </div>
                      <div className="flex items-center">
                        <button
                          type="button"
                          className="row-action text-text-secondary"
                          aria-expanded={line.isOpen}
                          onClick={() => updateLine(line.ingredientId, { isOpen: !line.isOpen })}
                        >
                          เพิ่มเติม <ChevronDown className={cn('size-4 transition-transform', line.isOpen && 'rotate-180')} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setLines((prev) => prev.filter((row) => row.ingredientId !== line.ingredientId))}
                          aria-label={`ลบ ${name}`}
                          className="flex size-11 items-center justify-center rounded-xl text-danger hover:bg-danger-light"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-start gap-3">
                      <div className="flex flex-col gap-1">
                        <QuantityStepper
                          label={`จำนวน ${name}`}
                          value={line.quantity}
                          isInvalid={Boolean(error)}
                          onChange={(quantity) => updateLine(line.ingredientId, { quantity })}
                        />
                        {error ? <span className="text-sm text-danger">{error}</span> : null}
                      </div>
                      <div className="min-w-40 flex-1 sm:max-w-60">
                        <UnitSelect
                          id={`issue-unit-${line.ingredientId}`}
                          aria-label={`หน่วยของ ${name}`}
                          label=""
                          ingredient={ingredient}
                          units={units}
                          quantity={Number(line.quantity) || 0}
                          value={line.unitId}
                          onChange={(event) => updateLine(line.ingredientId, { unitId: event.target.value })}
                        />
                      </div>
                    </div>
                    <PickOrder
                      lots={lotsById.get(line.ingredientId) ?? []}
                      expired={expiredLotsOf(line.ingredientId)}
                      usable={stockById.get(line.ingredientId) ?? 0}
                      quantity={remainingOf(line) >= 0 ? baseQuantityOf(line) : 0}
                      unitName={baseUnit}
                    />
                    {line.isOpen ? (
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <Input
                          id={`issue-weight-${line.ingredientId}`}
                          label="น้ำหนัก (กก.)"
                          type="number"
                          min="0"
                          step="any"
                          value={line.weight}
                          error={Number(line.weight) < 0 ? 'ต้องไม่ติดลบ' : undefined}
                          onChange={(event) => updateLine(line.ingredientId, { weight: event.target.value })}
                        />
                        <Input
                          id={`issue-remark-${line.ingredientId}`}
                          label="หมายเหตุ"
                          value={line.remark}
                          onChange={(event) => updateLine(line.ingredientId, { remark: event.target.value })}
                        />
                      </div>
                    ) : null}
                  </li>
                )
              })}
            </ul>
          ) : null}

          {!zoneId ? (
            <p className="text-sm text-text-secondary">เลือกโซนก่อน แล้วจะเพิ่มวัตถุดิบที่มีในโซนนั้นได้</p>
          ) : balances && issuable.length === 0 ? (
            <p className="text-sm text-text-secondary">โซนนี้ยังไม่มีของในสต๊อก</p>
          ) : (
            <IngredientAdder
              ingredients={issuable}
              excludeIds={lines.map((line) => line.ingredientId)}
              error={showErrors && lines.length === 0 ? 'เพิ่มอย่างน้อย 1 รายการ' : undefined}
              onAdd={(ingredient) =>
                setLines((prev) => [
                  ...prev,
                  { ingredientId: ingredient._id, unitId: ingredient.baseUnitId, quantity: '', weight: '', remark: '', isOpen: false },
                ])
              }
            />
          )}

          <Button size="lg" onClick={() => void save()} isLoading={isSaving}>
            {lines.length > 0 ? `บันทึกจ่ายสินค้า ${formatNumber(lines.length)} รายการ` : 'บันทึกจ่ายสินค้า'}
          </Button>
        </CardBody>
      </Card>

      <div className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold text-text-primary">ประวัติการจ่ายสินค้า</h2>
        <DateRangeFilter value={dateRange} onChange={setDateRange} />
        <DataTable
          columns={historyColumns}
          rows={history ?? []}
          rowKey={(row) => row._id}
          isLoading={isHistoryLoading}
          error={historyError}
          onRetry={() => void refetchHistory()}
          emptyMessage="ยังไม่มีประวัติการจ่ายสินค้า"
        />
      </div>
    </div>
  )
}

interface PickOrderProps {
  lots: ExpiryLot[]
  expired: ExpiryLot[]
  /** Stock that may be issued, base unit. */
  usable: number
  quantity: number
  unitName: string
}

/** Which dates to take from the shelf, in the order the system will deduct them. */
function PickOrder({ lots, expired, usable, quantity, unitName }: PickOrderProps) {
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
          ห้ามจ่าย: หมดอายุแล้ว {formatQuantity(expired.reduce((sum, lot) => sum + lot.quantity, 0), unitName)} ให้แจ้งเป็นของเสียที่หน้าวันหมดอายุ
        </p>
      ) : null}
    </div>
  )
}
