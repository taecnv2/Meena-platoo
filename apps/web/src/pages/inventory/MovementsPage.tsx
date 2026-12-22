import { PageHeader } from '@/components/PageHeader'
import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { stockMovementsApi } from '@/api/endpoints/inventory'
import { ingredientsApi } from '@/api/endpoints/ingredients'
import { unitsApi } from '@/api/endpoints/units'
import { zonesApi } from '@/api/endpoints/zones'
import { Button } from '@/components/Button'
import { SearchableSelect } from '@/components/SearchableSelect'
import { Select } from '@/components/Select'
import { Badge } from '@/components/Badge'
import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { IngredientLink } from '@/components/DetailLink'
import { DateRangeFilter } from '@/components/DateRangeFilter'
import { ExportButton } from '@/components/ExportButton'
import { MOVEMENT_TYPE_LABEL } from '@/constants/labels'
import { usePermission } from '@/hooks/usePermission'
import { useUserNames } from '@/hooks/useUserNames'
import { PERMISSIONS } from '@/constants/permissions'
import { formatShortDateTime } from '@/utils/calendarDate'
import { formatCurrency, formatNumber, formatQuantity } from '@/utils/format'
import type { DateRangeValue } from '@/utils/dateRange'
import { IN_MOVEMENT_TYPES, MOVEMENT_TYPES, type StockMovement } from '@/types/entities'
import {
  buildUnitNameByCode,
  formatInputQuantity,
  formatMovementReason,
  formatWeight,
} from './components/inventoryFormat'
import { MovementSource } from './components/MovementSource'

/** Rows to load: start light, then more on request, up to the API's ceiling. */
const LIMITS = [200, 1000, 5000]

export function MovementsPage() {
  const userNames = useUserNames()
  const [limitStep, setLimitStep] = useState(0)
  const limit = LIMITS[limitStep]
  const canExport = usePermission(PERMISSIONS.INVENTORY_EXPORT)
  const [ingredientFilter, setIngredientFilter] = useState('')
  const [zoneFilter, setZoneFilter] = useState('')
  const [typeFilter, setTypeFilter] = useState('')
  const [dateRange, setDateRange] = useState<DateRangeValue>({ dateFrom: null, dateTo: null })

  const { data: ingredients } = useQuery({ queryKey: ['ingredients'], queryFn: ingredientsApi.list })
  const { data: zones } = useQuery({ queryKey: ['zones'], queryFn: zonesApi.list })
  const { data: units } = useQuery({ queryKey: ['units'], queryFn: unitsApi.list })
  const { data: movements, isLoading, error: loadError, refetch } = useQuery({
    queryKey: ['stock-movements', ingredientFilter, zoneFilter, typeFilter, dateRange.dateFrom, dateRange.dateTo, limit],
    queryFn: () =>
      stockMovementsApi.list({
        ingredientId: ingredientFilter || undefined,
        zoneId: zoneFilter || undefined,
        movementType: typeFilter || undefined,
        dateFrom: dateRange.dateFrom ?? undefined,
        dateTo: dateRange.dateTo ?? undefined,
        limit,
      }),
  })

  const ingredientMap = useMemo(() => new Map((ingredients ?? []).map((i) => [i._id, i])), [ingredients])
  const zoneMap = useMemo(() => new Map((zones ?? []).map((z) => [z._id, z.name])), [zones])
  const unitNameByCode = useMemo(() => buildUnitNameByCode(units), [units])
  const unitName = (code: string) => unitNameByCode.get(code) ?? code

  const columns: Array<DataTableColumn<StockMovement>> = [
    { key: 'date', header: 'วันที่', className: 'whitespace-nowrap', render: (row) => formatShortDateTime(row.createdAt) },
    {
      key: 'ingredient',
      header: 'วัตถุดิบ',
      render: (row) => (
        <span className="flex flex-col">
          <IngredientLink id={row.ingredientId}>{ingredientMap.get(row.ingredientId)?.name ?? '-'}</IngredientLink>
          <span className="text-xs text-text-secondary">{zoneMap.get(row.zoneId) ?? '-'}</span>
        </span>
      ),
    },
    {
      key: 'type',
      header: 'ประเภท',
      render: (row) => (
        <Badge color={IN_MOVEMENT_TYPES.includes(row.movementType) ? 'success' : row.movementType === 'WASTE' ? 'danger' : 'gray'}>
          {MOVEMENT_TYPE_LABEL[row.movementType] ?? row.movementType}
        </Badge>
      ),
    },
    {
      key: 'quantity',
      header: 'จำนวน',
      render: (row) => {
        const details = [formatInputQuantity(row, unitNameByCode), row.weight ? `หนัก ${formatWeight(row.weight)} กก.` : null].filter(Boolean)
        return (
          <span className="flex flex-col">
            <span className="num">{formatQuantity(row.quantity, unitName(row.unit))}</span>
            {details.length > 0 ? <span className="text-xs text-text-secondary">{details.join(' · ')}</span> : null}
          </span>
        )
      },
    },
    { key: 'value', header: 'มูลค่า', className: 'num', render: (row) => (row.totalCost > 0 ? formatCurrency(row.totalCost) : '-') },
    { key: 'source', header: 'มาจาก', render: (row) => <MovementSource movement={row} /> },
    {
      key: 'reason',
      header: 'เหตุผล',
      render: (row) => (
        <span className="flex flex-col">
          {formatMovementReason(row.reason) ?? (row.remark ? null : '-')}
          {row.remark ? <span className="text-xs text-text-secondary">{row.remark}</span> : null}
        </span>
      ),
    },
    { key: 'performedBy', header: 'ผู้ทำรายการ', render: (row) => userNames.get(row.performedBy) ?? '-' },
  ]

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeader title="ประวัติการเคลื่อนไหวสต๊อก" description="ประวัติการรับ-จ่าย-โอน-ปรับปรุง-แปรรูปสต๊อกทั้งหมด" />
        {canExport ? (
          <ExportButton
            onExport={(format) =>
              stockMovementsApi.exportFile(format, {
                ingredientId: ingredientFilter || undefined,
                zoneId: zoneFilter || undefined,
                movementType: typeFilter || undefined,
                dateFrom: dateRange.dateFrom ?? undefined,
                dateTo: dateRange.dateTo ?? undefined,
              })
            }
          />
        ) : null}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <SearchableSelect
          label="วัตถุดิบ"
          placeholder="ทุกวัตถุดิบ"
          options={[{ value: '', label: 'ทุกวัตถุดิบ' }, ...(ingredients ?? []).map((i) => ({ value: i._id, label: `${i.name} (${i.code})` }))]}
          value={ingredientFilter}
          onChange={(event) => setIngredientFilter(event.target.value)}
        />
        <Select
          label="โซน"
          placeholder="ทุกโซน"
          options={(zones ?? []).map((z) => ({ value: z._id, label: z.name }))}
          value={zoneFilter}
          onChange={(event) => setZoneFilter(event.target.value)}
        />
        <Select
          label="ประเภท"
          placeholder="ทุกประเภท"
          options={MOVEMENT_TYPES.map((type) => ({ value: type, label: MOVEMENT_TYPE_LABEL[type] }))}
          value={typeFilter}
          onChange={(event) => setTypeFilter(event.target.value)}
        />
      </div>

      <DateRangeFilter value={dateRange} onChange={setDateRange} />

      <DataTable columns={columns} rows={movements ?? []} rowKey={(row) => row._id} isLoading={isLoading} error={loadError} onRetry={() => void refetch()} emptyMessage="ไม่มีประวัติการเคลื่อนไหว" />

      {movements && movements.length >= limit ? (
        <div className="glass flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3 text-sm text-text-secondary">
          <span>
            แสดงเฉพาะ {formatNumber(movements.length)} รายการล่าสุด ยังมีรายการเก่ากว่านี้ เลือกช่วงวันที่หรือวัตถุดิบเพื่อให้เห็นครบ
          </span>
          {limitStep < LIMITS.length - 1 ? (
            <Button variant="secondary" size="sm" onClick={() => setLimitStep((step) => step + 1)}>
              แสดงถึง {formatNumber(LIMITS[limitStep + 1])} รายการ
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
