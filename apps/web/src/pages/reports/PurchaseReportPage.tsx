import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ShoppingCart, PackageCheck, Wallet } from 'lucide-react'
import { reportsApi } from '@/api/endpoints/reports'
import { StatCard } from '@/components/StatCard'
import { Card, CardBody, CardHeader } from '@/components/Card'
import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { LoadingState } from '@/components/LoadingState'
import { ErrorState } from '@/components/ErrorState'
import { formatCurrency, formatDate, formatNumber, formatQuantity } from '@/utils/format'
import { getPresetRange, toDateParams, type DateRangeValue } from '@/utils/dateRange'
import type { PurchaseReportIngredientRow, PurchaseReportSupplierRow } from '@/types/entities'
import { ReportHeader } from '@/components/ReportHeader'

export function PurchaseReportPage() {
  const [dateRange, setDateRange] = useState<DateRangeValue>(() => getPresetRange('thisMonth'))
  const [supplierFilter, setSupplierFilter] = useState('')

  const {
    data,
    isLoading,
    error: loadError,
    refetch,
  } = useQuery({
    queryKey: ['reports', 'purchase', dateRange.dateFrom, dateRange.dateTo, supplierFilter],
    queryFn: () => reportsApi.purchase({ ...toDateParams(dateRange), supplierId: supplierFilter || undefined }),
  })

  const supplierColumns: Array<DataTableColumn<PurchaseReportSupplierRow>> = [
    { key: 'supplier', header: 'Supplier', render: (row) => row.supplierName },
    { key: 'count', header: 'จำนวนใบสั่งซื้อ', render: (row) => formatNumber(row.count) },
    { key: 'value', header: 'มูลค่าสั่งซื้อ', render: (row) => formatCurrency(row.value) },
  ]

  const ingredientColumns: Array<DataTableColumn<PurchaseReportIngredientRow>> = [
    { key: 'ingredient', header: 'วัตถุดิบ', render: (row) => row.ingredientName },
    { key: 'quantity', header: 'จำนวนสั่งซื้อ', render: (row) => formatQuantity(row.quantity, row.unit) },
    { key: 'value', header: 'มูลค่า', render: (row) => formatCurrency(row.value) },
  ]

  return (
    <div className="flex flex-col gap-4">
      <ReportHeader
        title="รายงานจัดซื้อ"
        description="สรุปการสั่งซื้อและรับสินค้าตาม Supplier และวัตถุดิบ"
        onExport={(format) => reportsApi.exportPurchase(format, { ...toDateParams(dateRange), supplierId: supplierFilter || undefined })}
        range={{ value: dateRange, onChange: setDateRange }}
        supplier={{ value: supplierFilter, onChange: setSupplierFilter }}
      />

      {loadError && !data ? (
        <ErrorState error={loadError} onRetry={() => void refetch()} />
      ) : isLoading || !data ? (
        <LoadingState />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <StatCard label="จำนวนใบสั่งซื้อ" value={`${formatNumber(data.totals.numberOfOrders)} ใบ`} icon={ShoppingCart} />
            <StatCard label="มูลค่าสั่งซื้อรวม" value={formatCurrency(data.totals.totalOrderedValue)} icon={Wallet} />
            <StatCard label="มูลค่าที่รับแล้ว" value={formatCurrency(data.totals.totalReceivedValue)} icon={PackageCheck} />
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <span className="font-medium text-text-primary">การสั่งซื้อตาม Supplier</span>
              </CardHeader>
              <CardBody>
                <DataTable columns={supplierColumns} rows={data.bySupplier} rowKey={(row) => row.supplierId} emptyMessage="ไม่มีข้อมูล" />
              </CardBody>
            </Card>

            <Card>
              <CardHeader>
                <span className="font-medium text-text-primary">วัตถุดิบที่สั่งซื้อมากที่สุด</span>
              </CardHeader>
              <CardBody>
                <DataTable
                  columns={ingredientColumns}
                  rows={data.byIngredient}
                  rowKey={(row) => row.ingredientId}
                  emptyMessage="ไม่มีข้อมูล"
                />
              </CardBody>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <span className="font-medium text-text-primary">แนวโน้มมูลค่าการรับสินค้ารายวัน</span>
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
