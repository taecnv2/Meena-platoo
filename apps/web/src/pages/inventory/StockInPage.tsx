import { useMemo, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router-dom'
import { ChevronDown, Trash2 } from 'lucide-react'
import { inventoryApi, stockMovementsApi } from '@/api/endpoints/inventory'
import { ingredientsApi } from '@/api/endpoints/ingredients'
import { purchasingApi } from '@/api/endpoints/purchasing'
import { suppliersApi } from '@/api/endpoints/suppliers'
import { unitsApi } from '@/api/endpoints/units'
import { zonesApi } from '@/api/endpoints/zones'
import { getErrorMessage } from '@/api/errors'
import { Badge } from '@/components/Badge'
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
import { addDays, daysBetween, formatCalendarDate, today } from '@/utils/calendarDate'
import { cn } from '@/utils/cn'
import type { DateRangeValue } from '@/utils/dateRange'
import { formatCurrency, formatDateTime, formatNumber, formatQuantity } from '@/utils/format'
import { getUnitOptions } from '@/utils/units'
import type { Ingredient, PurchaseOrder, StockMovement } from '@/types/entities'
import { buildUnitNameByCode, formatKeyedQuantity, toOptionalNumber } from './components/inventoryFormat'

interface ReceiveLine {
  ingredientId: string
  unitId: string
  quantity: string
  unitCost: string
  weight: string
  remark: string
  /** Fresh goods; undefined = the usual shelf life counted from today. */
  expiresOn?: string
  /** Set on lines that come from the purchase order: what is still to arrive, in the ordered unit. */
  ordered?: { remaining: number; unitName: string; factor: number }
}

const round = (value: number) => Math.round(value * 10000) / 10000
const isBadAmount = (text: string) => text.trim() !== '' && !(Number(text) >= 0)

const RECEIVABLE_STATUSES = ['APPROVED', 'PARTIALLY_RECEIVED']

/**
 * Receives a whole delivery at once. On /purchasing/:id/receive the lines come from that order;
 * on /inventory/stock-in the list starts empty.
 */
export function StockInPage() {
  const { id: orderId } = useParams<{ id: string }>()
  const { data: order, isLoading, error, refetch } = useQuery({
    queryKey: ['purchasing', orderId],
    queryFn: () => purchasingApi.get(orderId as string),
    enabled: Boolean(orderId),
  })
  const { data: units } = useQuery({ queryKey: ['units'], queryFn: unitsApi.list })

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
  if (!RECEIVABLE_STATUSES.includes(order.status)) {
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
  const unitById = new Map(units.map((unit) => [unit._id, unit]))
  const unitByCode = new Map(units.map((unit) => [unit.code, unit]))
  const lines = order.items
    .filter((item) => item.receivedQuantity < item.orderedQuantity)
    .map((item): ReceiveLine => {
      const unit = (item.unitId ? unitById.get(item.unitId) : undefined) ?? unitByCode.get(item.unit)
      const remaining = round(item.orderedQuantity - item.receivedQuantity)
      return {
        ingredientId: item.ingredientId,
        unitId: unit?._id ?? '',
        quantity: String(remaining),
        unitCost: String(item.unitCost),
        weight: '',
        remark: '',
        ordered: { remaining, unitName: unit?.name ?? item.unit, factor: item.conversionFactor ?? 1 },
      }
    })
  return <ReceiveForm key={order._id} order={order} orderLines={lines} />
}

function ReceiveForm({ order, orderLines = [] }: { order?: PurchaseOrder; orderLines?: ReceiveLine[] }) {
  const toast = useToast()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const userNames = useUserNames()
  const accessibleZoneIds = useAccessibleZoneIds()
  const canReadSuppliers = usePermission(PERMISSIONS.SUPPLIERS_READ)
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

  const { data: ingredients } = useQuery({ queryKey: ['ingredients'], queryFn: ingredientsApi.list })
  const { data: units } = useQuery({ queryKey: ['units'], queryFn: unitsApi.list })
  const { data: zones, isLoading: isZonesLoading, isError: isZonesError } = useQuery({ queryKey: ['zones'], queryFn: zonesApi.list })
  // Some roles cannot read suppliers; a failed or empty list simply hides the supplier field.
  const { data: suppliers } = useQuery({
    queryKey: ['suppliers'],
    queryFn: suppliersApi.list,
    enabled: canReadSuppliers,
    retry: false,
  })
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
  const { data: history, isLoading: isHistoryLoading, error: historyError, refetch: refetchHistory } = useQuery({
    queryKey: ['stock-movements', 'STOCK_IN', dateRange.dateFrom, dateRange.dateTo],
    queryFn: () =>
      stockMovementsApi.list({
        movementType: 'STOCK_IN',
        dateFrom: dateRange.dateFrom ?? undefined,
        dateTo: dateRange.dateTo ?? undefined,
      }),
    enabled: !order && canSeeStock,
  })

  const ingredientMap = useMemo(() => new Map((ingredients ?? []).map((i) => [i._id, i])), [ingredients])
  const zoneMap = useMemo(() => new Map((zones ?? []).map((z) => [z._id, z.name])), [zones])
  const supplierMap = useMemo(() => new Map((suppliers ?? []).map((s) => [s._id, s.name])), [suppliers])
  const lastCostMap = useMemo(() => new Map((overview?.rows ?? []).map((row) => [row.ingredientId, row.lastPurchaseCost])), [overview])
  const unitNameByCode = useMemo(() => buildUnitNameByCode(units), [units])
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
  const zoneId =
    zoneChoice || (receivableZones.find((zone) => zone._id === order?.deliveryZoneId) ?? receivableZones[0])?._id || ''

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

  const quantityError = (line: ReceiveLine): string | undefined => {
    const value = Number(line.quantity)
    // On an order, blank or 0 simply means "did not arrive this time".
    if (line.ordered) {
      if (isBadAmount(line.quantity)) return 'ต้องไม่ติดลบ'
      return value > line.ordered.remaining ? `เกินที่ค้างรับ (${formatNumber(line.ordered.remaining)})` : undefined
    }
    return value > 0 ? undefined : 'ใส่จำนวนที่มากกว่า 0'
  }
  /** '' = the date was cleared; null = this ingredient has no expiry date. */
  const expiryOf = (line: ReceiveLine): string | null => {
    const ingredient = ingredientMap.get(line.ingredientId)
    return ingredient?.trackExpiry ? (line.expiresOn ?? usualExpiry(ingredient)) : null
  }
  const expiryError = (line: ReceiveLine): string | undefined => {
    const date = expiryOf(line)
    if (date === null || (line.ordered && !(Number(line.quantity) > 0))) return undefined
    if (!date) return 'ใส่วันหมดอายุ'
    return date < today() ? 'วันนี้ผ่านไปแล้ว' : undefined
  }
  const arrivedOrderLines = lines.filter((line) => line.ordered && Number(line.quantity) > 0)
  const extraLines = lines.filter((line) => !line.ordered)
  const hasErrors = lines.some((line) => quantityError(line) || expiryError(line) || isBadAmount(line.unitCost) || isBadAmount(line.weight))
  const shortLines = orderLines.flatMap((orderLine) => {
    const line = lines.find((row) => row.ingredientId === orderLine.ingredientId)
    const missing = round((orderLine.ordered?.remaining ?? 0) - (Number(line?.quantity) || 0))
    return missing > 0 ? [{ ...orderLine, missing }] : []
  })
  const lineTotal = (line: ReceiveLine) => (Number(line.quantity) || 0) * (Number(line.unitCost) || 0)
  const grandTotal = lines.reduce((sum, line) => sum + lineTotal(line), 0)
  const canSubmit = arrivedOrderLines.length + extraLines.length > 0

  const save = async () => {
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
            expiresOn: expiryOf(line) || undefined,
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
            expiresOn: expiryOf(line) || undefined,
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
      setIsSaving(false)
      await Promise.all(
        ['stock-movements', 'inventory', 'ingredients', 'purchasing', 'dashboard'].map((key) =>
          queryClient.invalidateQueries({ queryKey: [key] }),
        ),
      )
    }
  }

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
            <p className="text-sm text-text-secondary">
              คุณไม่มีสิทธิ์เข้าถึงคลังสินค้าหรือโซนที่รับสินค้าได้ จึงไม่สามารถรับสินค้าได้
            </p>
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
                    expiresOn={expiryOf(line)}
                    expiryError={showErrors || line.expiresOn !== undefined ? expiryError(line) : undefined}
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
                  <input type="radio" name="shortage" className="size-4 accent-primary" checked={!closeShortage} onChange={() => setCloseShortage(false)} />
                  <span>
                    <b>รอรับรอบหน้า</b> เปิดใบสั่งซื้อไว้ แล้วรับส่วนที่เหลือทีหลัง
                  </span>
                </label>
                <label className="flex min-h-10 cursor-pointer items-center gap-2">
                  <input type="radio" name="shortage" className="size-4 accent-primary" checked={closeShortage} onChange={() => setCloseShortage(true)} />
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

interface ReceiveLineRowProps {
  line: ReceiveLine
  name: string
  unitName: string
  lastCost: number | null
  total: number
  shelfLifeDays: number | null
  /** null = no expiry date needed. */
  expiresOn: string | null
  expiryError?: string
  quantityError?: string
  unitField: ReactNode
  onChange: (patch: Partial<ReceiveLine>) => void
  onRemove?: () => void
}

function ReceiveLineRow({
  line,
  name,
  unitName,
  lastCost,
  total,
  shelfLifeDays,
  expiresOn,
  expiryError,
  quantityError,
  unitField,
  onChange,
  onRemove,
}: ReceiveLineRowProps) {
  const [isOpen, setIsOpen] = useState(false)
  const id = line.ingredientId
  return (
    <li className="flex flex-col gap-3 py-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col">
          <span className="font-semibold text-text-primary">{name}</span>
          {line.ordered ? (
            <span className="text-sm text-text-secondary">ค้างรับ {formatQuantity(line.ordered.remaining, line.ordered.unitName)}</span>
          ) : null}
        </div>
        <div className="flex items-center gap-1">
          {!line.ordered ? (
            <button type="button" className="row-action text-text-secondary" aria-expanded={isOpen} onClick={() => setIsOpen((open) => !open)}>
              เพิ่มเติม <ChevronDown className={cn('size-4 transition-transform', isOpen && 'rotate-180')} />
            </button>
          ) : null}
          {onRemove ? (
            <button
              type="button"
              onClick={onRemove}
              aria-label={`ลบ ${name}`}
              className="flex size-11 items-center justify-center rounded-xl text-danger hover:bg-danger-light"
            >
              <Trash2 className="size-4" />
            </button>
          ) : null}
        </div>
      </div>
      <div
        className={cn(
          'grid grid-cols-2 items-start gap-3',
          unitField ? 'lg:grid-cols-[9rem_14rem_10rem_1fr_9rem]' : 'lg:grid-cols-[10rem_12rem_1fr_9rem]',
        )}
      >
        <Input
          id={`quantity-${id}`}
          label={line.ordered ? `รับจริง (${unitName})` : 'จำนวน'}
          type="number"
          min="0"
          step="any"
          value={line.quantity}
          error={quantityError}
          onChange={(event) => onChange({ quantity: event.target.value })}
        />
        {unitField}
        <Input
          id={`cost-${id}`}
          label={`ราคาต่อ${unitName || 'หน่วย'} (บาท)`}
          type="number"
          min="0"
          step="any"
          placeholder={line.ordered ? undefined : 'ไม่บังคับ'}
          value={line.unitCost}
          error={isBadAmount(line.unitCost) ? 'ต้องไม่ติดลบ' : undefined}
          onChange={(event) => onChange({ unitCost: event.target.value })}
        />
        <div className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium text-text-primary">เทียบครั้งก่อน</span>
          <div className="flex min-h-11 flex-wrap items-center gap-2">
            <span className="num text-text-secondary">{lastCost ? formatCurrency(lastCost) : 'ยังไม่เคยซื้อ'}</span>
            <PriceChange current={toOptionalNumber(line.unitCost)} previous={lastCost} />
          </div>
        </div>
        <div className="flex flex-col gap-1.5 text-sm lg:items-end lg:text-right">
          <span className="font-medium text-text-primary">รวม</span>
          <span className="num flex min-h-11 items-center font-semibold">{formatCurrency(total)}</span>
        </div>
      </div>
      {expiresOn !== null ? (
        <ExpiryField
          id={id}
          value={expiresOn}
          shelfLifeDays={shelfLifeDays}
          error={expiryError}
          onChange={(value) => onChange({ expiresOn: value })}
        />
      ) : null}
      {isOpen ? (
        <div className="grid grid-cols-1 gap-3 sm:max-w-xl sm:grid-cols-2">
          <Input
            id={`weight-${id}`}
            label="น้ำหนักรวม (กก.)"
            type="number"
            min="0"
            step="any"
            value={line.weight}
            error={isBadAmount(line.weight) ? 'ต้องไม่ติดลบ' : undefined}
            onChange={(event) => onChange({ weight: event.target.value })}
          />
          <Input id={`remark-${id}`} label="หมายเหตุ" value={line.remark} onChange={(event) => onChange({ remark: event.target.value })} />
        </div>
      ) : null}
    </li>
  )
}

function usualExpiry(ingredient: Ingredient): string {
  return ingredient.shelfLifeDays ? addDays(today(), ingredient.shelfLifeDays) : ''
}

interface ExpiryFieldProps {
  id: string
  value: string
  shelfLifeDays: number | null
  error?: string
  onChange: (value: string) => void
}

/** Expiry date, already filled with the usual shelf life; one tap shortens it for goods that arrive less fresh. */
function ExpiryField({ id, value, shelfLifeDays, error, onChange }: ExpiryFieldProps) {
  const choices = shelfLifeDays
    ? [shelfLifeDays, shelfLifeDays - 2, shelfLifeDays - 4].filter((days, index) => index === 0 || days > 0)
    : []
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-primary-light/40 px-3 py-3 sm:flex-row sm:flex-wrap sm:items-end">
      <div className="sm:w-48">
        <Input
          id={`expiry-${id}`}
          label="วันหมดอายุ"
          type="date"
          min={today()}
          value={value}
          error={error}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        {choices.map((days, index) => {
          const date = addDays(today(), days)
          return (
            <button
              key={days}
              type="button"
              aria-pressed={value === date}
              onClick={() => onChange(date)}
              className={cn(
                'min-h-11 rounded-full border px-4 text-sm font-medium transition-colors',
                value === date ? 'border-primary bg-primary text-white' : 'border-slate-300/80 bg-white/80 text-text-primary hover:bg-white',
              )}
            >
              {index === 0 ? `ปกติ ${days} วัน` : `${days} วัน`}
            </button>
          )
        })}
      </div>
      {value && !error ? (
        <span className="text-sm text-text-secondary sm:pb-3">
          {formatCalendarDate(value)} (อีก {formatNumber(daysBetween(today(), value))} วัน)
        </span>
      ) : null}
    </div>
  )
}

function PriceChange({ current, previous }: { current: number | undefined; previous: number | null }) {
  if (!current || !previous) {
    return null
  }
  const percent = ((current - previous) / previous) * 100
  if (Math.abs(percent) < 0.05) {
    return <Badge>เท่าเดิม</Badge>
  }
  return percent > 0 ? (
    <Badge color="danger">แพงขึ้น {percent.toFixed(1)}%</Badge>
  ) : (
    <Badge color="success">ถูกลง {Math.abs(percent).toFixed(1)}%</Badge>
  )
}
