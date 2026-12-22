import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router-dom'
import { inventoryApi, stockMovementsApi } from '@/api/endpoints/inventory'
import { purchasingApi } from '@/api/endpoints/purchasing'
import { getErrorMessage } from '@/api/errors'
import { Button } from '@/components/Button'
import { Card, CardBody } from '@/components/Card'
import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { DateRangeFilter } from '@/components/DateRangeFilter'
import { ErrorState } from '@/components/ErrorState'
import { IngredientAdder } from '@/components/IngredientAdder'
import { Input } from '@/components/Input'
import { LinkButton } from '@/components/LinkButton'
import { LoadingState } from '@/components/LoadingState'
import { PageHeader } from '@/components/PageHeader'
import { Select } from '@/components/Select'
import { UnitSelect } from '@/components/UnitSelect'
import { useToast } from '@/components/Toast'
import { usePermission } from '@/hooks/usePermission'
import { useUserNames } from '@/hooks/useUserNames'
import { useAccessibleZoneIds } from '@/hooks/useZoneAccess'
import { PERMISSIONS } from '@/constants/permissions'
import { WAREHOUSE_ZONE_CODE } from '@/constants/zones'
import type { DateRangeValue } from '@/utils/dateRange'
import { formatCurrency, formatDateTime, formatNumber, formatQuantity } from '@/utils/format'
import { getUnitOptions } from '@/utils/units'
import type { PurchaseOrder, StockMovement } from '@/types/entities'
import { useIngredients, useSuppliers, useUnits, useZones } from '@/hooks/useMasterData'
import { invalidateAfter } from '@/api/invalidation'
import { formatKeyedQuantity, toOptionalNumber } from '@/utils/ingredientFormat'
import {
  expiryError,
  expiryOf,
  findShortLines,
  isBadAmount,
  lineTotal,
  orderToLines,
  quantityError,
  type ReceiveLine,
} from './receiveLines'
import { ReceiveLineRow } from './components/ReceiveLineRow'
import { toDateParams } from '@/utils/dateRange'
import { useOnce } from '@/hooks/useOnce'

const RECEIVABLE_STATUSES = ['APPROVED', 'PARTIALLY_RECEIVED']

/**
 * Receives a whole delivery at once. On /purchasing/:id/receive the lines come from that order;
 * on /inventory/stock-in the list starts empty.
 */
export function StockInPage() {
  const { id: orderId } = useParams<{ id: string }>()
  const {
    data: order,
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ['purchasing', orderId],
    queryFn: () => purchasingApi.get(orderId as string),
    enabled: Boolean(orderId),
  })
  const { rows: units } = useUnits()
  // The order as it was when receiving began. If saving the order part completes it but the extra
  // goods fail, the form has to stay open with what was typed.
  const [opened, setOpened] = useState<PurchaseOrder | null>(null)
  if (order && order._id !== opened?._id && RECEIVABLE_STATUSES.includes(order.status)) {
    setOpened(order)
  }

  if (!orderId) {
    return <ReceiveForm key="free" />
  }
  if (isLoading || !units) {
    return <LoadingState />
  }
  if (!order) {
    return (
      <ErrorState
        error={error}
        onRetry={() => void refetch()}
        itemLabel="ใบสั่งซื้อ"
        backTo={{ path: '/purchasing', label: 'กลับไปรายการใบสั่งซื้อ' }}
      />
    )
  }
  if (opened?._id !== order._id) {
    return (
      <Card className="max-w-lg">
        <CardBody className="flex flex-col items-start gap-3">
          <p className="text-sm text-text-primary">ใบสั่งซื้อ {order.code} รับสินค้าเพิ่มไม่ได้ เพราะยังไม่อนุมัติหรือปิดไปแล้ว</p>
          <LinkButton to={`/purchasing/${order._id}`} variant="secondary">
            ดูใบสั่งซื้อ
          </LinkButton>
        </CardBody>
      </Card>
    )
  }
  return <ReceiveForm key={opened._id} order={opened} orderLines={orderToLines(opened, units)} />
}

function ReceiveForm({ order, orderLines = [] }: { order?: PurchaseOrder; orderLines?: ReceiveLine[] }) {
  const once = useOnce()
  const toast = useToast()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const userNames = useUserNames()
  const accessibleZoneIds = useAccessibleZoneIds()
  const canReadOrders = usePermission(PERMISSIONS.PURCHASING_READ)
  const canReceiveOrders = usePermission(PERMISSIONS.PURCHASING_RECEIVE)
  const canReceiveFreely = usePermission(PERMISSIONS.INVENTORY_CREATE)
  const canSeeStock = usePermission(PERMISSIONS.INVENTORY_READ)

  const [zoneChoice, setZoneChoice] = useState('')
  const [supplierId, setSupplierId] = useState(order?.supplierId ?? '')
  const [invoiceNo, setInvoiceNo] = useState('')
  const [lines, setLines] = useState<ReceiveLine[]>(orderLines)
  const [closeShortage, setCloseShortage] = useState(false)
  const [showErrors, setShowErrors] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [dateRange, setDateRange] = useState<DateRangeValue>({ dateFrom: null, dateTo: null })

  const { rows: ingredients, byId: ingredientMap } = useIngredients()
  const { rows: units, nameByCode: unitNameByCode } = useUnits()
  const { rows: zones, isLoading: isZonesLoading, error: isZonesError, names: zoneMap } = useZones()
  // Some roles cannot read suppliers; a failed or empty list simply hides the supplier field.
  const { rows: suppliers, names: supplierMap } = useSuppliers()
  const { data: orders } = useQuery({
    queryKey: ['purchasing', 'list'],
    queryFn: () => purchasingApi.list(),
    enabled: !order && canReadOrders && canReceiveOrders,
  })
  const { data: overview } = useQuery({
    queryKey: ['inventory', 'overview'],
    queryFn: inventoryApi.overview,
    enabled: canSeeStock,
  })
  const {
    data: history,
    isLoading: isHistoryLoading,
    error: historyError,
    refetch: refetchHistory,
  } = useQuery({
    queryKey: ['stock-movements', 'STOCK_IN', dateRange.dateFrom, dateRange.dateTo],
    queryFn: () =>
      stockMovementsApi.list({
        movementType: 'STOCK_IN',
        ...toDateParams(dateRange),
      }),
    enabled: !order && canSeeStock,
  })

  const lastCostMap = useMemo(() => new Map((overview?.rows ?? []).map((row) => [row.ingredientId, row.lastPurchaseCost])), [overview])
  const activeSuppliers = (suppliers ?? []).filter((s) => s.status === 'ACTIVE')
  const openOrders = (orders ?? []).filter((row) => RECEIVABLE_STATUSES.includes(row.status))

  // Goods can be received into the warehouse, or any active zone flagged allowReceiving, that this user can access.
  const receivableZones = useMemo(
    () =>
      (zones ?? [])
        .filter((z) => z.status === 'ACTIVE' && (z.code === WAREHOUSE_ZONE_CODE || z.allowReceiving))
        .filter((z) => !accessibleZoneIds || accessibleZoneIds.includes(z._id))
        .sort((a, b) => Number(b.code === WAREHOUSE_ZONE_CODE) - Number(a.code === WAREHOUSE_ZONE_CODE)),
    [zones, accessibleZoneIds],
  )
  const zoneId = zoneChoice || (receivableZones.find((zone) => zone._id === order?.deliveryZoneId) ?? receivableZones[0])?._id || ''

  const updateLine = (ingredientId: string, patch: Partial<ReceiveLine>) =>
    setLines((prev) => prev.map((line) => (line.ingredientId === ingredientId ? { ...line, ...patch } : line)))
  const removeLine = (ingredientId: string) => setLines((prev) => prev.filter((line) => line.ingredientId !== ingredientId))

  const unitOf = (line: ReceiveLine) =>
    line.ordered
      ? { name: line.ordered.unitName, factor: line.ordered.factor }
      : (getUnitOptions(ingredientMap.get(line.ingredientId), units).find((option) => option.unitId === line.unitId) ?? {
          name: '',
          factor: 1,
        })
  /** Last purchase price restated per the unit on this line, so ลัง compares with ลัง. */
  const lastCostOf = (line: ReceiveLine) => {
    const perBase = lastCostMap.get(line.ingredientId)
    return perBase ? Math.round(perBase * unitOf(line).factor * 100) / 100 : null
  }

  const arrivedOrderLines = lines.filter((line) => line.ordered && Number(line.quantity) > 0)
  const extraLines = lines.filter((line) => !line.ordered)
  const hasErrors = lines.some(
    (line) =>
      quantityError(line) ||
      expiryError(line, ingredientMap.get(line.ingredientId)) ||
      isBadAmount(line.unitCost) ||
      isBadAmount(line.weight),
  )
  const shortLines = findShortLines(orderLines, lines)
  const grandTotal = lines.reduce((sum, line) => sum + lineTotal(line), 0)
  const canSubmit = arrivedOrderLines.length + extraLines.length > 0

  const save = once(async () => {
    setShowErrors(true)
    if (hasErrors || !zoneId || !canSubmit) {
      return
    }
    setIsSaving(true)
    let orderSaved = false
    try {
      if (order && arrivedOrderLines.length > 0) {
        await purchasingApi.receive(order._id, {
          zoneId,
          invoiceNo: invoiceNo.trim() || undefined,
          closeShortage: shortLines.length > 0 && closeShortage ? true : undefined,
          items: arrivedOrderLines.map((line) => ({
            ingredientId: line.ingredientId,
            quantity: Number(line.quantity),
            unitCost: toOptionalNumber(line.unitCost),
            expiresOn: expiryOf(line, ingredientMap.get(line.ingredientId)) || undefined,
          })),
        })
        orderSaved = true
      }
      if (extraLines.length > 0) {
        await inventoryApi.stockInBulk({
          zoneId,
          supplierId: supplierId || undefined,
          invoiceNo: invoiceNo.trim() || undefined,
          items: extraLines.map((line) => ({
            ingredientId: line.ingredientId,
            unitId: line.unitId || undefined,
            quantity: Number(line.quantity),
            unitCost: toOptionalNumber(line.unitCost),
            weight: toOptionalNumber(line.weight),
            expiresOn: expiryOf(line, ingredientMap.get(line.ingredientId)) || undefined,
            remark: line.remark.trim() || undefined,
          })),
        })
      }
      toast.show('success', `รับสินค้า ${formatNumber(arrivedOrderLines.length + extraLines.length)} รายการเข้าสต๊อกแล้ว`)
      if (order) {
        navigate(`/purchasing/${order._id}`)
      } else {
        setLines([])
        setInvoiceNo('')
        setShowErrors(false)
      }
    } catch (error) {
      if (orderSaved) {
        // The order part is in: keep only the extras so saving again can't receive the order twice.
        setLines(extraLines)
        toast.show('error', `รับของตามใบสั่งซื้อแล้ว แต่ของนอกใบสั่งยังไม่ได้บันทึก: ${getErrorMessage(error)}`)
      } else {
        toast.show('error', getErrorMessage(error))
      }
    } finally {
      await invalidateAfter(queryClient, 'stockChanged', 'purchaseChanged')
      setIsSaving(false)
    }
  })

  const historyColumns: Array<DataTableColumn<StockMovement>> = [
    { key: 'date', header: 'วันที่', render: (row) => formatDateTime(row.createdAt) },
    { key: 'ingredient', header: 'วัตถุดิบ', render: (row) => ingredientMap.get(row.ingredientId)?.name ?? '-' },
    { key: 'zone', header: 'โซน', render: (row) => zoneMap.get(row.zoneId) ?? '-' },
    { key: 'quantity', header: 'จำนวน', render: (row) => formatKeyedQuantity(row, unitNameByCode) },
    { key: 'unitCost', header: 'ต้นทุนต่อหน่วยหลัก', render: (row) => formatCurrency(row.unitCost) },
    { key: 'supplier', header: 'Supplier', render: (row) => (row.supplierId ? (supplierMap.get(row.supplierId) ?? '-') : '-') },
    { key: 'invoiceNo', header: 'เลขที่บิล', render: (row) => row.invoiceNo || '-' },
    { key: 'performedBy', header: 'ผู้รับ', render: (row) => userNames.get(row.performedBy) ?? '-' },
    { key: 'remark', header: 'หมายเหตุ', render: (row) => row.remark || '-' },
  ]

  if (isZonesError) {
    return <p className="text-sm text-danger">โหลดรายการโซนไม่สำเร็จ กรุณารีเฟรชหน้านี้อีกครั้ง</p>
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={order ? `รับสินค้าตาม ${order.code}` : 'รับสินค้า'}
        description="ใส่ได้หลายรายการในบิลเดียว แก้จำนวนและราคาตามของที่มาจริง"
        actions={
          order ? (
            <LinkButton to={`/purchasing/${order._id}`} variant="ghost">
              กลับ
            </LinkButton>
          ) : null
        }
      />

      {!isZonesLoading && receivableZones.length === 0 ? (
        <Card className="max-w-lg">
          <CardBody>
            <p className="text-sm text-text-secondary">คุณไม่มีสิทธิ์เข้าถึงคลังสินค้าหรือโซนที่รับสินค้าได้ จึงไม่สามารถรับสินค้าได้</p>
          </CardBody>
        </Card>
      ) : (
        <Card className="relative z-10">
          <CardBody className="flex flex-col gap-5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {!order && openOrders.length > 0 ? (
                <Select
                  id="receive-order"
                  label="ใบสั่งซื้อ (ถ้ามี)"
                  placeholder="ไม่ได้สั่งไว้ในระบบ"
                  options={openOrders.map((row) => ({
                    value: row._id,
                    label: `${row.code}${supplierMap.get(row.supplierId) ? ` · ${supplierMap.get(row.supplierId)}` : ''}`,
                  }))}
                  value=""
                  onChange={(event) => navigate(`/purchasing/${event.target.value}/receive`)}
                />
              ) : null}
              {order ? (
                <div className="flex flex-col gap-1.5 text-sm">
                  <span className="font-medium text-text-primary">Supplier</span>
                  <span className="flex h-11 items-center">{supplierMap.get(order.supplierId) ?? '-'}</span>
                </div>
              ) : activeSuppliers.length > 0 ? (
                <Select
                  id="receive-supplier"
                  label="Supplier (ถ้ามี)"
                  placeholder="ไม่ระบุ"
                  options={activeSuppliers.map((s) => ({ value: s._id, label: s.name }))}
                  value={supplierId}
                  onChange={(event) => setSupplierId(event.target.value)}
                />
              ) : null}
              <Input
                id="receive-invoice"
                label="เลขที่บิล (ถ้ามี)"
                placeholder="เลขบนใบส่งของ"
                value={invoiceNo}
                onChange={(event) => setInvoiceNo(event.target.value)}
              />
              <Select
                id="receive-zone"
                label="รับเข้าโซน"
                options={receivableZones.map((z) => ({ value: z._id, label: z.name }))}
                value={zoneId}
                onChange={(event) => setZoneChoice(event.target.value)}
              />
            </div>

            {lines.length > 0 ? (
              <ul className="flex flex-col divide-y divide-slate-200/70 border-y border-slate-200/70">
                {lines.map((line) => (
                  <ReceiveLineRow
                    key={line.ingredientId}
                    line={line}
                    name={ingredientMap.get(line.ingredientId)?.name ?? '-'}
                    unitName={unitOf(line).name}
                    lastCost={lastCostOf(line)}
                    total={lineTotal(line)}
                    shelfLifeDays={ingredientMap.get(line.ingredientId)?.shelfLifeDays ?? null}
                    expiresOn={expiryOf(line, ingredientMap.get(line.ingredientId))}
                    expiryError={
                      showErrors || line.expiresOn !== undefined ? expiryError(line, ingredientMap.get(line.ingredientId)) : undefined
                    }
                    quantityError={showErrors || line.ordered ? quantityError(line) : undefined}
                    onChange={(patch) => updateLine(line.ingredientId, patch)}
                    onRemove={line.ordered ? undefined : () => removeLine(line.ingredientId)}
                    unitField={
                      line.ordered ? null : (
                        <UnitSelect
                          id={`unit-${line.ingredientId}`}
                          ingredient={ingredientMap.get(line.ingredientId)}
                          units={units}
                          quantity={Number(line.quantity) || 0}
                          value={line.unitId}
                          onChange={(event) => updateLine(line.ingredientId, { unitId: event.target.value })}
                        />
                      )
                    }
                  />
                ))}
              </ul>
            ) : null}

            {canReceiveFreely ? (
              <div className="max-w-xl">
                <IngredientAdder
                  ingredients={ingredients}
                  excludeIds={[...lines, ...orderLines].map((line) => line.ingredientId)}
                  label={order ? 'เพิ่มของนอกใบสั่ง' : 'เพิ่มวัตถุดิบ'}
                  error={showErrors && !canSubmit ? 'เพิ่มอย่างน้อย 1 รายการ' : undefined}
                  onAdd={(ingredient) =>
                    setLines((prev) => [
                      ...prev,
                      { ingredientId: ingredient._id, unitId: ingredient.baseUnitId, quantity: '', unitCost: '', weight: '', remark: '' },
                    ])
                  }
                />
              </div>
            ) : null}

            {order && arrivedOrderLines.length > 0 && shortLines.length > 0 ? (
              <fieldset className="flex flex-col gap-2 rounded-2xl border border-warning-border bg-warning-light px-4 py-3 text-sm text-amber-900">
                <legend className="sr-only">ของที่ยังมาไม่ครบ</legend>
                <p className="font-semibold">
                  ของยังมาไม่ครบ:{' '}
                  {shortLines
                    .map(
                      (line) =>
                        `${ingredientMap.get(line.ingredientId)?.name ?? '-'} ขาด ${formatQuantity(line.missing, line.ordered?.unitName ?? '')}`,
                    )
                    .join(', ')}
                </p>
                <label className="flex min-h-10 cursor-pointer items-center gap-2">
                  <input
                    type="radio"
                    name="shortage"
                    className="size-4 accent-primary"
                    checked={!closeShortage}
                    onChange={() => setCloseShortage(false)}
                  />
                  <span>
                    <b>รอรับรอบหน้า</b> เปิดใบสั่งซื้อไว้ แล้วรับส่วนที่เหลือทีหลัง
                  </span>
                </label>
                <label className="flex min-h-10 cursor-pointer items-center gap-2">
                  <input
                    type="radio"
                    name="shortage"
                    className="size-4 accent-primary"
                    checked={closeShortage}
                    onChange={() => setCloseShortage(true)}
                  />
                  <span>
                    <b>ปิดยอดส่วนที่ขาด</b> Supplier ไม่ส่งเพิ่มแล้ว
                  </span>
                </label>
              </fieldset>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm text-text-secondary">
                ยอดรวมบิลนี้ <span className="num ml-1 text-xl font-bold text-text-primary">{formatCurrency(grandTotal)}</span>
              </span>
              <Button size="lg" onClick={() => void save()} isLoading={isSaving} disabled={!canSubmit && (order ? true : showErrors)}>
                บันทึกรับสินค้า
              </Button>
            </div>
          </CardBody>
        </Card>
      )}

      {!order && canSeeStock ? (
        <div className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold text-text-primary">ประวัติการรับสินค้า</h2>
          <DateRangeFilter value={dateRange} onChange={setDateRange} />
          <DataTable
            columns={historyColumns}
            rows={history ?? []}
            rowKey={(row) => row._id}
            isLoading={isHistoryLoading}
            error={historyError}
            onRetry={() => void refetchHistory()}
            emptyMessage="ยังไม่มีประวัติการรับสินค้า"
          />
        </div>
      ) : null}
    </div>
  )
}
