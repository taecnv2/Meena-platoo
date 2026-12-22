import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { reportsApi } from '@/api/endpoints/reports'
import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { formatCurrency, formatNumber } from '@/utils/format'
import { getPresetRange, toDateParams, type DateRangeValue } from '@/utils/dateRange'
import type { ZoneReportRow } from '@/types/entities'
import { ReportHeader } from '@/components/ReportHeader'

export function ZoneReportPage() {
  const [dateRange, setDateRange] = useState<DateRangeValue>(() => getPresetRange('thisMonth'))

  const {
    data,
    isLoading,
    error: loadError,
    refetch,
  } = useQuery({
    queryKey: ['reports', 'zone', dateRange.dateFrom, dateRange.dateTo],
    queryFn: () => reportsApi.zone(toDateParams(dateRange)),
  })

  const columns: Array<DataTableColumn<ZoneReportRow>> = [
    { key: 'zone', header: 'โซน', render: (row) => row.zoneName },
    { key: 'itemCount', header: 'วัตถุดิบที่มีของ', render: (row) => `${formatNumber(row.itemCount)} รายการ` },
    { key: 'stockValue', header: 'มูลค่าสต๊อก', render: (row) => formatCurrency(row.stockValue) },
    { key: 'usageValue', header: 'มูลค่าที่ใช้ไป', render: (row) => formatCurrency(row.usageValue) },
    { key: 'transfersIn', header: 'โอนเข้า', render: (row) => formatNumber(row.transfersIn) },
    { key: 'transfersOut', header: 'โอนออก', render: (row) => formatNumber(row.transfersOut) },
    { key: 'requisitionCount', header: 'จำนวนใบเบิก', render: (row) => formatNumber(row.requisitionCount) },
    { key: 'requisitionValue', header: 'มูลค่าใบเบิก', render: (row) => formatCurrency(row.requisitionValue) },
  ]

  return (
    <div className="flex flex-col gap-4">
      <ReportHeader
        title="รายงานตามโซน"
        description="สต๊อก การใช้งาน การโอน และการเบิกสินค้าแยกตามโซน"
        onExport={(format) => reportsApi.exportZone(format, toDateParams(dateRange))}
        range={{ value: dateRange, onChange: setDateRange }}
      />

      <DataTable
        columns={columns}
        rows={data ?? []}
        rowKey={(row) => row.zoneId}
        isLoading={isLoading}
        error={loadError}
        onRetry={() => void refetch()}
        emptyMessage="ไม่มีข้อมูล"
      />
    </div>
  )
}
