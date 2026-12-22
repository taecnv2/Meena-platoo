import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { reportsApi } from '@/api/endpoints/reports'
import { Badge } from '@/components/Badge'
import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { STOCK_STATUS_COLOR, STOCK_STATUS_LABEL } from '@/constants/labels'
import { formatCurrency, formatQuantity } from '@/utils/format'
import { getPresetRange, toDateParams, type DateRangeValue } from '@/utils/dateRange'
import type { InventoryReportRow } from '@/types/entities'
import { ReportHeader } from '@/components/ReportHeader'

export function InventoryReportPage() {
  const [dateRange, setDateRange] = useState<DateRangeValue>(() => getPresetRange('thisMonth'))
  const [zoneFilter, setZoneFilter] = useState('')

  const {
    data,
    isLoading,
    error: loadError,
    refetch,
  } = useQuery({
    queryKey: ['reports', 'inventory', dateRange.dateFrom, dateRange.dateTo, zoneFilter],
    queryFn: () => reportsApi.inventory({ ...toDateParams(dateRange), zoneId: zoneFilter || undefined }),
  })

  const columns: Array<DataTableColumn<InventoryReportRow>> = [
    { key: 'ingredient', header: 'วัตถุดิบ', render: (row) => row.ingredientName },
    { key: 'quantity', header: 'จำนวนคงเหลือ', render: (row) => formatQuantity(row.totalQuantity, row.unit) },
    { key: 'value', header: 'มูลค่าคงเหลือ', render: (row) => formatCurrency(row.totalValue) },
    {
      key: 'status',
      header: 'สถานะสต๊อก',
      render: (row) => <Badge color={STOCK_STATUS_COLOR[row.stockStatus]}>{STOCK_STATUS_LABEL[row.stockStatus]}</Badge>,
    },
    { key: 'in', header: 'รับเข้า', render: (row) => formatQuantity(row.movementInQuantity, row.unit) },
    { key: 'out', header: 'จ่ายออก', render: (row) => formatQuantity(row.movementOutQuantity, row.unit) },
  ]

  return (
    <div className="flex flex-col gap-4">
      <ReportHeader
        title="รายงานสต๊อก"
        description="สต๊อกคงเหลือ สถานะ และการเคลื่อนไหวของแต่ละวัตถุดิบ"
        onExport={(format) => reportsApi.exportInventory(format, { ...toDateParams(dateRange), zoneId: zoneFilter || undefined })}
        range={{ value: dateRange, onChange: setDateRange }}
        zone={{ value: zoneFilter, onChange: setZoneFilter }}
      />

      <DataTable
        columns={columns}
        rows={data ?? []}
        rowKey={(row) => row.ingredientId}
        isLoading={isLoading}
        error={loadError}
        onRetry={() => void refetch()}
        emptyMessage="ไม่มีข้อมูล"
      />
    </div>
  )
}
