import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Trash2, ListChecks, Wallet, Clock } from 'lucide-react'
import { reportsApi } from '@/api/endpoints/reports'
import { zonesApi } from '@/api/endpoints/zones'
import { StatCard } from '@/components/StatCard'
import { Select } from '@/components/Select'
import { Card, CardBody, CardHeader } from '@/components/Card'
import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { DateRangeFilter } from '@/components/DateRangeFilter'
import { ExportButton } from '@/components/ExportButton'
import { LoadingState } from '@/components/LoadingState'
import { ErrorState } from '@/components/ErrorState'
import { usePermission } from '@/hooks/usePermission'
import { PERMISSIONS } from '@/constants/permissions'
import { WASTE_REASON_LABEL } from '@/constants/labels'
import { formatCurrency, formatDate, formatNumber, formatQuantity } from '@/utils/format'
import { getPresetRange, type DateRangeValue } from '@/utils/dateRange'
import type { WasteReportIngredientRow, WasteReportReasonRow, WasteReportZoneRow } from '@/types/entities'
import { PageHeader } from '@/components/PageHeader'

export function WasteReportPage() {
  const canExport = usePermission(PERMISSIONS.REPORTS_EXPORT)
  const [dateRange, setDateRange] = useState<DateRangeValue>(() => getPresetRange('thisMonth'))
  const [zoneFilter, setZoneFilter] = useState('')

  const { data: zones } = useQuery({ queryKey: ['zones'], queryFn: zonesApi.list })
  const { data, isLoading, error: loadError, refetch } = useQuery({
    queryKey: ['reports', 'waste', dateRange.dateFrom, dateRange.dateTo, zoneFilter],
    queryFn: () =>
      reportsApi.waste({
        dateFrom: dateRange.dateFrom ?? undefined,
        dateTo: dateRange.dateTo ?? undefined,
        zoneId: zoneFilter || undefined,
      }),
  })

  const reasonColumns: Array<DataTableColumn<WasteReportReasonRow>> = [
    { key: 'reason', header: 'สาเหตุ', render: (row) => WASTE_REASON_LABEL[row.reason] ?? row.reason },
    { key: 'count', header: 'จำนวนครั้ง', render: (row) => `${formatNumber(row.count)} ครั้ง` },
    { key: 'value', header: 'มูลค่า', render: (row) => formatCurrency(row.value) },
  ]

  const zoneColumns: Array<DataTableColumn<WasteReportZoneRow>> = [
    { key: 'zone', header: 'โซน', render: (row) => row.zoneName },
    { key: 'count', header: 'จำนวนครั้ง', render: (row) => `${formatNumber(row.count)} ครั้ง` },
    { key: 'value', header: 'มูลค่า', render: (row) => formatCurrency(row.value) },
  ]

  const ingredientColumns: Array<DataTableColumn<WasteReportIngredientRow>> = [
    { key: 'ingredient', header: 'วัตถุดิบ', render: (row) => row.ingredientName },
    { key: 'quantity', header: 'จำนวน', render: (row) => formatQuantity(row.quantity, row.unit) },
    { key: 'value', header: 'มูลค่า', render: (row) => formatCurrency(row.value) },
  ]

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeader title="รายงานของเสีย" description="สรุปของเสียที่อนุมัติแล้วตามสาเหตุ โซน และวัตถุดิบ" />
        {canExport ? (
          <ExportButton
            onExport={(format) =>
              reportsApi.exportWaste(format, {
                dateFrom: dateRange.dateFrom ?? undefined,
                dateTo: dateRange.dateTo ?? undefined,
                zoneId: zoneFilter || undefined,
              })
            }
          />
        ) : null}
      </div>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
        <DateRangeFilter value={dateRange} onChange={setDateRange} className="max-w-lg" />
        <div className="sm:max-w-xs">
          <Select
            label="โซน"
            placeholder="ทุกโซน"
            options={(zones ?? []).map((z) => ({ value: z._id, label: z.name }))}
            value={zoneFilter}
            onChange={(event) => setZoneFilter(event.target.value)}
          />
        </div>
      </div>

      {loadError && !data ? (
        <ErrorState error={loadError} onRetry={() => void refetch()} />
      ) : isLoading || !data ? (
        <LoadingState />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="จำนวนรายการของเสีย" value={`${formatNumber(data.totals.numberOfRecords)} รายการ`} icon={Trash2} />
            <StatCard label="วัตถุดิบที่เสีย" value={`${formatNumber(data.totals.ingredientCount)} ชนิด`} icon={ListChecks} />
            <StatCard label="มูลค่าของเสียรวม" value={formatCurrency(data.totals.totalValue)} icon={Wallet} tone="danger" />
            <StatCard label="รออนุมัติ" value={`${formatNumber(data.totals.pendingCount)} รายการ`} icon={Clock} tone="warning" />
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <span className="font-medium text-text-primary">ของเสียตามสาเหตุ</span>
              </CardHeader>
              <CardBody>
                <DataTable columns={reasonColumns} rows={data.byReason} rowKey={(row) => row.reason} emptyMessage="ไม่มีข้อมูล" />
              </CardBody>
            </Card>

            <Card>
              <CardHeader>
                <span className="font-medium text-text-primary">ของเสียตามโซน</span>
              </CardHeader>
              <CardBody>
                <DataTable columns={zoneColumns} rows={data.byZone} rowKey={(row) => row.zoneId} emptyMessage="ไม่มีข้อมูล" />
              </CardBody>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <span className="font-medium text-text-primary">วัตถุดิบที่เสียมากที่สุด</span>
            </CardHeader>
            <CardBody>
              <DataTable columns={ingredientColumns} rows={data.byIngredient} rowKey={(row) => row.ingredientId} emptyMessage="ไม่มีข้อมูล" />
            </CardBody>
          </Card>

          <Card>
            <CardHeader>
              <span className="font-medium text-text-primary">แนวโน้มมูลค่าของเสียรายวัน</span>
            </CardHeader>
            <CardBody>
              {data.trend.length === 0 ? (
                <p className="text-sm text-text-secondary">ไม่มีข้อมูล</p>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {data.trend.map((point) => (
                    <div key={point.date} className="flex items-center justify-between text-sm">
                      <span className="text-text-secondary">{formatDate(point.date)}</span>
                      <span className="font-medium text-text-primary">{formatCurrency(point.value)}</span>
                    </div>
                  ))}
                </div>
              )}
            </CardBody>
          </Card>
        </>
      )}
    </div>
  )
}
