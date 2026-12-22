import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { Eye } from 'lucide-react'
import { productionApi } from '@/api/endpoints/production'
import { getErrorMessage } from '@/api/errors'
import { Button } from '@/components/Button'
import { Card, CardBody } from '@/components/Card'
import { ChipGroup } from '@/components/ChipGroup'
import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { DateRangeFilter } from '@/components/DateRangeFilter'
import { EmptyState } from '@/components/EmptyState'
import { ExcelExportButton } from '@/components/ExcelExportButton'
import { LoadingState } from '@/components/LoadingState'
import { usePermission } from '@/hooks/usePermission'
import { useAccessibleZoneIds } from '@/hooks/useZoneAccess'
import { PERMISSIONS } from '@/constants/permissions'
import { formatCurrency, formatDateTime, formatNumber } from '@/utils/format'
import type { DateRangeValue } from '@/utils/dateRange'
import type { ExcelColumn } from '@/utils/excel'
import type { ProductionBatch, ProductionLine } from '@/types/entities'
import { PrepBatchForm } from './components/PrepBatchForm'
import { ProductionForm } from './components/ProductionForm'
import { ProductionDetailModal } from './components/ProductionDetailModal'
import { PageHeader } from '@/components/PageHeader'
import { useIngredients, useUnits, useZones } from '@/hooks/useMasterData'
import { toDateParams } from '@/utils/dateRange'

/** A sauce can take a dozen things; the detail dialog lists them all. */
const MAX_NAMED_INPUTS = 2

type Mode = 'portion' | 'prep'
const MODES: Array<{ value: Mode; label: string }> = [
  { value: 'portion', label: 'แบ่ง Portion' },
  { value: 'prep', label: 'ทำตามสูตร (ซอส ของเตรียม)' },
]

export function ProductionPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const mode: Mode = searchParams.get('mode') === 'prep' ? 'prep' : 'portion'
  const canCreate = usePermission(PERMISSIONS.PRODUCTION_CREATE)
  const accessibleZoneIds = useAccessibleZoneIds()
  const [dateRange, setDateRange] = useState<DateRangeValue>({ dateFrom: null, dateTo: null })
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const zonesQuery = useZones()
  const ingredientsQuery = useIngredients()
  const unitsQuery = useUnits()
  const batchesQuery = useQuery({
    queryKey: ['production', dateRange.dateFrom, dateRange.dateTo],
    queryFn: () =>
      productionApi.list(toDateParams(dateRange)),
  })

  const formZones = useMemo(
    () =>
      (zonesQuery.rows ?? []).filter(
        (zone) => zone.status === 'ACTIVE' && (!accessibleZoneIds || accessibleZoneIds.includes(zone._id)),
      ),
    [zonesQuery.rows, accessibleZoneIds],
  )

  const { nameOf: ingredientName } = ingredientsQuery
  const unitName = (code: string) => unitsQuery.nameByCode.get(code) ?? code
  const { nameOf: zoneName } = zonesQuery
  const describeLines = (lines: ProductionLine[]) =>
    lines
      .map((line) => `${ingredientName(String(line.ingredientId))} ${formatNumber(line.inputQuantity)} ${unitName(line.inputUnit)}`)
      .join(', ')

  const batches = batchesQuery.data ?? []
  const selectedBatch = batches.find((batch) => batch._id === selectedId) ?? null

  const columns: Array<DataTableColumn<ProductionBatch>> = [
    { key: 'code', header: 'เลขที่', render: (row) => <span className="font-medium">{row.code}</span> },
    { key: 'date', header: 'วันที่', render: (row) => formatDateTime(row.createdAt) },
    { key: 'zone', header: 'โซน', render: (row) => zoneName(row.zoneId) },
    {
      key: 'input',
      header: 'วัตถุดิบที่ใช้',
      render: (row) =>
        row.inputs.length > MAX_NAMED_INPUTS
          ? `${describeLines(row.inputs.slice(0, MAX_NAMED_INPUTS))} และอีก ${formatNumber(row.inputs.length - MAX_NAMED_INPUTS)} อย่าง`
          : describeLines(row.inputs),
    },
    { key: 'outputs', header: 'ได้', render: (row) => describeLines(row.outputs) },
    { key: 'yield', header: 'Yield %', render: (row) => (row.yieldPercent !== null ? `${formatNumber(row.yieldPercent)}%` : '-') },
    { key: 'cost', header: 'ต้นทุนรวม', render: (row) => formatCurrency(row.totalCost) },
    {
      key: 'actions',
      header: '',
      render: (row) => (
        <Button size="sm" variant="ghost" onClick={() => setSelectedId(row._id)} aria-label={`ดูรายละเอียด ${row.code}`}>
          <Eye className="size-4" aria-hidden /> รายละเอียด
        </Button>
      ),
    },
  ]

  const exportColumns: Array<ExcelColumn<ProductionBatch>> = [
    { header: 'เลขที่', value: (row) => row.code },
    { header: 'วันที่', value: (row) => formatDateTime(row.createdAt) },
    { header: 'โซน', value: (row) => zoneName(row.zoneId) },
    { header: 'วัตถุดิบที่ใช้', value: (row) => describeLines(row.inputs), width: 48 },
    { header: 'สินค้าที่ได้', value: (row) => describeLines(row.outputs), width: 48 },
    { header: 'Yield %', value: (row) => row.yieldPercent },
    { header: 'เศษ/เสีย', value: (row) => row.wasteQuantity },
    { header: 'ต้นทุนรวม (บาท)', value: (row) => row.totalCost },
    { header: 'หมายเหตุ', value: (row) => row.remark ?? '' },
  ]

  const formDataReady = zonesQuery.rows && ingredientsQuery.rows && unitsQuery.rows

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="แปรรูป / แบ่ง Portion" description={
          mode === 'prep'
            ? 'เลือกสูตรน้ำจิ้ม น้ำพริก หรือน้ำซุป แล้วบอกว่าทำกี่สูตร ระบบตัดวัตถุดิบทุกอย่างและเพิ่มของที่ได้ให้ในครั้งเดียว'
            : 'ตัดวัตถุดิบดิบ เช่น แซลม่อน 4.9 กก. → ได้แซลม่อนดอง 10 ถุง + ซาชิมิ 9 ถุง ระบบตัดสต๊อกวัตถุดิบและเพิ่มสต๊อก portion ให้อัตโนมัติ พร้อมคำนวณต้นทุนต่อถุง'
        }
      />
      {canCreate ? (
        <ChipGroup
          label="วิธีบันทึก"
          options={MODES}
          value={mode}
          onChange={(value) => setSearchParams(value === 'prep' ? { mode: value } : {}, { replace: true })}
        />
      ) : null}

      {canCreate ? (
        formDataReady ? (
          formZones.length === 0 ? (
            <Card>
              <CardBody>
                <EmptyState title="ไม่มีโซนที่คุณบันทึกการแปรรูปได้" description="ติดต่อผู้ดูแลระบบเพื่อเพิ่มสิทธิ์เข้าถึงโซน" />
              </CardBody>
            </Card>
          ) : mode === 'prep' ? (
            <PrepBatchForm
              zones={formZones}
              ingredients={ingredientsQuery.rows ?? []}
              units={unitsQuery.rows ?? []}
              initialIngredientId={searchParams.get('ingredientId')}
            />
          ) : (
            <ProductionForm zones={formZones} ingredients={ingredientsQuery.rows ?? []} units={unitsQuery.rows ?? []} />
          )
        ) : !zonesQuery.isLoading && !ingredientsQuery.isLoading && !unitsQuery.isLoading ? (
          <Card>
            <CardBody>
              <EmptyState
                title="โหลดข้อมูลสำหรับฟอร์มไม่สำเร็จ"
                description={getErrorMessage(zonesQuery.error ?? ingredientsQuery.error ?? unitsQuery.error)}
              />
            </CardBody>
          </Card>
        ) : (
          <LoadingState />
        )
      ) : null}

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-text-primary">ประวัติการแปรรูป</h2>
          <ExcelExportButton fileName="ประวัติการแปรรูป" columns={exportColumns} rows={batches} />
        </div>
        <DateRangeFilter value={dateRange} onChange={setDateRange} />
        {batchesQuery.isError ? (
          <EmptyState
            title="โหลดประวัติการแปรรูปไม่สำเร็จ"
            description={getErrorMessage(batchesQuery.error)}
            action={
              <Button variant="secondary" size="sm" onClick={() => void batchesQuery.refetch()}>
                ลองใหม่
              </Button>
            }
          />
        ) : (
          <DataTable
            columns={columns}
            rows={batches}
            rowKey={(row) => row._id}
            isLoading={batchesQuery.isLoading}
            emptyMessage="ยังไม่มีรายการแปรรูปในช่วงนี้"
          />
        )}
      </section>

      <ProductionDetailModal
        batch={selectedBatch}
        zoneName={selectedBatch ? zoneName(selectedBatch.zoneId) : '-'}
        ingredientName={ingredientName}
        unitName={unitName}
        onClose={() => setSelectedId(null)}
      />
    </div>
  )
}
