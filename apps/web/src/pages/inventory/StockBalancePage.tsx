import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { BadgeDollarSign, PackagePlus } from 'lucide-react'
import { inventoryApi } from '@/api/endpoints/inventory'
import { Input } from '@/components/Input'
import { Select } from '@/components/Select'
import { Badge } from '@/components/Badge'
import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { ExportButton } from '@/components/ExportButton'
import { LinkButton } from '@/components/LinkButton'
import { IngredientLink } from '@/components/DetailLink'
import { PageHeader } from '@/components/PageHeader'
import { StatusTile } from '@/components/StatusTile'
import { useAccessibleZoneIds } from '@/hooks/useZoneAccess'
import { usePermission } from '@/hooks/usePermission'
import { PERMISSIONS } from '@/constants/permissions'
import { formatCurrency, formatNumber, formatQuantity } from '@/utils/format'
import { formatShortDateTime } from '@/utils/calendarDate'
import { formatPackBreakdown } from '@/utils/units'
import type { StockOverviewRow } from '@/types/entities'
import { useCategories, useIngredients, useUnits, useZones } from '@/hooks/useMasterData'
import { getBaseUnitName } from '@/utils/ingredientFormat'
import { zoneMinimumOf, zoneStatus } from '@/utils/zoneMinimum'

const FILTERS = ['low', 'out', 'idle'] as const
type StockFilter = (typeof FILTERS)[number]

/** Never received and no minimum set: part of the master list only, not something the shop is out of. */
const isTracked = (row: StockOverviewRow, minimum: number) => row.isStocked || minimum > 0

const STATUS_ORDER = { OUT_OF_STOCK: 0, LOW_STOCK: 1, NORMAL: 2 } as const

export function StockBalancePage() {
  const canExport = usePermission(PERMISSIONS.INVENTORY_EXPORT)
  const canReceive = usePermission(PERMISSIONS.INVENTORY_CREATE)
  const canSetPrices = usePermission(PERMISSIONS.INGREDIENTS_UPDATE)
  const accessibleZoneIds = useAccessibleZoneIds()
  const [searchParams, setSearchParams] = useSearchParams()
  // Also in the address bar: the notice about a zone's own minimum opens that zone.
  const zoneFilter = searchParams.get('zone') ?? ''
  const [search, setSearch] = useState('')
  const [showUntracked, setShowUntracked] = useState(false)
  // In the address bar, so a low-stock notification can open the list already filtered.
  const filter = FILTERS.find((value) => value === searchParams.get('status')) ?? null

  const { rows: zones, names: zoneMap } = useZones()
  const { byId: ingredientMap } = useIngredients()
  const { names: categoryMap } = useCategories()
  const { rows: units } = useUnits()
  const { data: overview, isLoading, error: loadError, refetch } = useQuery({
    queryKey: ['inventory', 'overview'],
    queryFn: inventoryApi.overview,
  })

  const accessibleZones = useMemo(
    () => (zones ?? []).filter((z) => !accessibleZoneIds || accessibleZoneIds.includes(z._id)),
    [zones, accessibleZoneIds],
  )

  const minimumOf = (row: StockOverviewRow) => ingredientMap.get(row.ingredientId)?.minimumStock ?? 0
  const unitOf = (row: StockOverviewRow) => getBaseUnitName(ingredientMap.get(row.ingredientId), units)
  const inZone = (row: StockOverviewRow) => row.zones.find((zone) => zone.zoneId === zoneFilter)?.quantity ?? 0

  /** With a zone chosen, an item that has a minimum there is judged by it; otherwise by the restaurant's total. */
  const ownMinimum = (row: StockOverviewRow) => (zoneFilter ? zoneMinimumOf(ingredientMap.get(row.ingredientId), zoneFilter) : 0)
  const statusOf = (row: StockOverviewRow) =>
    ownMinimum(row) > 0 ? zoneStatus(inZone(row), ownMinimum(row)) : row.status
  const matchesFilter = (row: StockOverviewRow, value: StockFilter) =>
    value === 'low' ? statusOf(row) === 'LOW_STOCK' : value === 'out' ? statusOf(row) === 'OUT_OF_STOCK' : row.isIdle

  const allRows = overview?.rows ?? []
  const tracked = allRows.filter((row) => isTracked(row, minimumOf(row)))
  const untrackedCount = allRows.length - tracked.length
  const totalValue = tracked.reduce((sum, row) => sum + row.value, 0)
  const countOf = (value: StockFilter) => tracked.filter((row) => matchesFilter(row, value)).length
  const unpricedCount = tracked.filter(
    (row) => row.quantity > 0 && !((ingredientMap.get(row.ingredientId)?.defaultCost ?? 0) > 0),
  ).length

  const keyword = search.trim().toLowerCase()
  const rows = (showUntracked && !filter && !zoneFilter ? allRows : tracked)
    .filter((row) => {
      const ingredient = ingredientMap.get(row.ingredientId)
      return (
        (!filter || matchesFilter(row, filter)) &&
        (!zoneFilter || inZone(row) > 0 || ownMinimum(row) > 0) &&
        (!keyword ||
          ingredient?.name.toLowerCase().includes(keyword) ||
          ingredient?.code.toLowerCase().includes(keyword))
      )
    })
    .sort(
      (a, b) =>
        Number(b.isStocked) - Number(a.isStocked) ||
        STATUS_ORDER[statusOf(a)] - STATUS_ORDER[statusOf(b)] ||
        (a.daysLeft ?? Infinity) - (b.daysLeft ?? Infinity) ||
        (ingredientMap.get(a.ingredientId)?.name ?? '').localeCompare(ingredientMap.get(b.ingredientId)?.name ?? '', 'th'),
    )

  const toggleFilter = (value: StockFilter) =>
    setSearchParams({ ...(zoneFilter ? { zone: zoneFilter } : {}), ...(filter === value ? {} : { status: value }) }, { replace: true })

  const chooseZone = (zoneId: string) =>
    setSearchParams({ ...(zoneId ? { zone: zoneId } : {}), ...(filter ? { status: filter } : {}) }, { replace: true })

  const isWhole = overview?.isWholeRestaurant ?? true
  const zoneName = zoneMap.get(zoneFilter)

  const columns: Array<DataTableColumn<StockOverviewRow>> = [
    {
      key: 'ingredient',
      header: 'วัตถุดิบ',
      render: (row) => {
        const ingredient = ingredientMap.get(row.ingredientId)
        return (
          <div className="flex flex-col">
            <IngredientLink id={row.ingredientId}>{ingredient?.name ?? '-'}</IngredientLink>
            <span className="text-xs text-text-secondary">{categoryMap.get(ingredient?.categoryId ?? '') ?? ''}</span>
          </div>
        )
      },
    },
    {
      key: 'quantity',
      header: zoneName ? `คงเหลือใน ${zoneName}` : isWhole ? 'คงเหลือทั้งร้าน' : 'คงเหลือในโซนของคุณ',
      render: (row) => {
        const quantity = zoneFilter ? inZone(row) : row.quantity
        const breakdown = formatPackBreakdown(quantity, ingredientMap.get(row.ingredientId), units)
        return (
          <div className="flex flex-col">
            <span className="num font-semibold">{formatQuantity(quantity, unitOf(row))}</span>
            {breakdown ? <span className="text-xs text-text-secondary">= {breakdown}</span> : null}
          </div>
        )
      },
    },
    {
      key: 'zones',
      header: 'อยู่ที่ไหน',
      render: (row) =>
        row.zones.length > 0 ? (
          row.zones.map((zone) => `${zoneMap.get(zone.zoneId) ?? '-'} ${formatNumber(zone.quantity)}`).join(' · ')
        ) : (
          <span className="text-text-secondary">{isWhole ? 'ไม่มีในทุกโซน' : 'ไม่มีในโซนของคุณ'}</span>
        ),
    },
    {
      key: 'minimum',
      header: 'ขั้นต่ำ',
      className: 'whitespace-nowrap',
      render: (row) =>
        ownMinimum(row) > 0 ? (
          <span className="flex flex-col">
            <span>{formatNumber(ownMinimum(row))}</span>
            <span className="text-xs text-text-secondary">ของโซนนี้</span>
          </span>
        ) : minimumOf(row) > 0 ? (
          <span className="flex flex-col">
            <span>{formatNumber(minimumOf(row))}</span>
            {zoneFilter ? <span className="text-xs text-text-secondary">ทั้งร้าน</span> : null}
          </span>
        ) : (
          <span className="text-text-secondary">ยังไม่ตั้ง</span>
        ),
    },
    {
      key: 'daysLeft',
      header: 'พอใช้อีก',
      render: (row) =>
        row.daysLeft !== null && row.status !== 'OUT_OF_STOCK' ? (
          <span className={row.daysLeft <= 3 ? 'font-semibold text-amber-700' : undefined}>
            {row.daysLeft === 0 ? 'ไม่ถึง 1 วัน' : `${formatNumber(row.daysLeft)} วัน`}
          </span>
        ) : (
          <span className="text-text-secondary">{row.isIdle ? 'ไม่ขยับเกิน 30 วัน' : '-'}</span>
        ),
    },
    {
      key: 'value',
      header: 'มูลค่า',
      render: (row) =>
        row.quantity > 0 && !((ingredientMap.get(row.ingredientId)?.defaultCost ?? 0) > 0) ? (
          <span className="text-text-secondary">ยังไม่มีราคา</span>
        ) : (
          <span className="num">{formatCurrency(row.value)}</span>
        ),
    },
    {
      key: 'lastMovedAt',
      header: 'เคลื่อนไหวล่าสุด',
      render: (row) => {
        const at = zoneFilter ? row.zones.find((zone) => zone.zoneId === zoneFilter)?.lastMovedAt : row.lastMovedAt
        return at ? <span className="whitespace-nowrap">{formatShortDateTime(at)}</span> : <span className="text-text-secondary">-</span>
      },
    },
    {
      key: 'level',
      header: 'สถานะ',
      render: (row) =>
        !isTracked(row, minimumOf(row)) ? (
          <Badge>ยังไม่เคยรับเข้า</Badge>
        ) : statusOf(row) === 'OUT_OF_STOCK' ? (
          <Badge color="danger">หมด</Badge>
        ) : statusOf(row) === 'LOW_STOCK' ? (
          <Badge color="warning">ใกล้หมด</Badge>
        ) : row.isIdle ? (
          <Badge>ไม่ขยับ</Badge>
        ) : (
          <Badge color="success">ปกติ</Badge>
        ),
    },
  ]

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="สต๊อกคงเหลือ"
        description={isWhole ? 'ยอดรวมทั้งร้านของแต่ละวัตถุดิบ' : zoneFilter ? 'ยอดรวมเฉพาะโซนที่คุณดูแล' : 'ยอดรวมเฉพาะโซนที่คุณดูแล ส่วนสถานะดูจากยอดทั้งร้าน'}
        actions={
          <>
            {canExport ? (
              <ExportButton onExport={(format) => inventoryApi.exportFile(format, zoneFilter ? { zoneId: zoneFilter } : undefined)} />
            ) : null}
            {canSetPrices ? (
              <LinkButton to="/master-data/pricing" variant="secondary">
                <BadgeDollarSign className="size-4" /> ตั้งราคาและขั้นต่ำ
              </LinkButton>
            ) : null}
            {canReceive ? (
              <LinkButton to="/inventory/stock-in">
                <PackagePlus className="size-4" /> รับสินค้า
              </LinkButton>
            ) : null}
          </>
        }
      />

      {overview ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatusTile
            label={isWhole ? 'มูลค่าสต๊อกทั้งหมด' : 'มูลค่าสต๊อกในโซนของคุณ'}
            value={formatCurrency(totalValue)}
            hint={
              unpricedCount > 0
                ? `ยังไม่รวม ${formatNumber(unpricedCount)} รายการที่ไม่มีราคา`
                : `${formatNumber(tracked.filter((row) => row.quantity > 0).length)} รายการ`
            }
          />
          <StatusTile
            label="ใกล้หมด"
            value={`${formatNumber(countOf('low'))} รายการ`}
            hint={zoneFilter ? 'ดูจากขั้นต่ำของโซน ถ้าไม่ตั้งดูทั้งร้าน' : 'ถึงหรือต่ำกว่าขั้นต่ำของร้าน'}
            tone="warning"
            isActive={filter === 'low'}
            onClick={() => toggleFilter('low')}
          />
          <StatusTile
            label="หมดแล้ว"
            value={`${formatNumber(countOf('out'))} รายการ`}
            hint="ต้องสั่งเพิ่ม"
            tone="danger"
            isActive={filter === 'out'}
            onClick={() => toggleFilter('out')}
          />
          <StatusTile
            label="ไม่ขยับเกิน 30 วัน"
            value={`${formatNumber(countOf('idle'))} รายการ`}
            hint="เงินจมอยู่ในสต๊อก"
            isActive={filter === 'idle'}
            onClick={() => toggleFilter('idle')}
          />
        </div>
      ) : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="sm:w-80">
          <Input
            id="stock-balance-search"
            label="ค้นหาวัตถุดิบ"
            type="search"
            placeholder="ชื่อหรือรหัสวัตถุดิบ"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <div className="sm:w-60">
          <Select
            id="stock-balance-zone"
            label="โซน"
            placeholder={isWhole ? 'ทุกโซน' : 'ทุกโซนที่คุณดูแล'}
            options={accessibleZones.map((z) => ({ value: z._id, label: z.name }))}
            value={zoneFilter}
            onChange={(event) => chooseZone(event.target.value)}
          />
        </div>
        {untrackedCount > 0 && !filter && !zoneFilter ? (
          <label className="flex min-h-11 items-center gap-2 text-sm text-text-secondary">
            <input
              type="checkbox"
              className="size-4 accent-primary"
              checked={showUntracked}
              onChange={(event) => setShowUntracked(event.target.checked)}
            />
            แสดง {formatNumber(untrackedCount)} รายการที่ยังไม่เคยรับเข้า
          </label>
        ) : null}
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(row) => row.ingredientId}
        isLoading={isLoading}
        error={loadError}
        onRetry={() => void refetch()}
        emptyMessage={keyword || filter || zoneFilter ? 'ไม่พบวัตถุดิบตามที่กรองไว้' : 'ยังไม่มีสต๊อก เริ่มจากรับสินค้าเข้าร้าน'}
      />
      {overview && overview.usageDays < 30 ? (
        <p className="text-xs text-text-secondary">
          "พอใช้อีก" คิดจากการใช้จริง {formatNumber(overview.usageDays)} วันที่ผ่านมา ยิ่งบันทึกนานยิ่งแม่นขึ้น
        </p>
      ) : null}
    </div>
  )
}
