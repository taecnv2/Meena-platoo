import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { insightsApi } from '@/api/endpoints/insights'
import { Badge } from '@/components/Badge'
import { CompactTable } from '@/components/CompactTable'
import { IngredientLink } from '@/components/DetailLink'
import { DueBadge } from '@/components/DueBadge'
import { ErrorState } from '@/components/ErrorState'
import { LoadingState } from '@/components/LoadingState'
import { SectionCard } from '@/components/SectionCard'
import { PERMISSIONS } from '@/constants/permissions'
import { useIngredientNames, useSuppliers } from '@/hooks/useMasterData'
import { usePermission } from '@/hooks/usePermission'
import { formatCurrency, formatNumber } from '@/utils/format'

const REFRESH_MS = 60_000

/** "เงินอยู่ตรงไหน": what is used most, what got dearer, what hasn't arrived and what isn't moving. */
export function MoneySection() {
  const canSeeReports = usePermission(PERMISSIONS.REPORTS_READ)
  const canSeeOrders = usePermission(PERMISSIONS.PURCHASING_READ)
  const canSeeStock = usePermission(PERMISSIONS.INVENTORY_READ)
  const { nameOf, quantityOf } = useIngredientNames()
  const { nameOf: supplierName } = useSuppliers()
  const { data, error, refetch } = useQuery({
    queryKey: ['dashboard', 'money'],
    queryFn: insightsApi.money,
    refetchInterval: REFRESH_MS,
  })

  if (!data) {
    return error ? <ErrorState error={error} onRetry={() => void refetch()} /> : <LoadingState />
  }
  const { openOrders, idle } = data
  const name = (id: string) => <IngredientLink id={id}>{nameOf(id)}</IngredientLink>

  return (
    <section aria-label="เงินอยู่ตรงไหน" className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      <SectionCard
        title="ใช้เงินกับอะไรมากสุด"
        subtitle={`ของที่ใช้ออก ${data.days} วันล่าสุด`}
        link={canSeeReports ? { to: '/reports/cost', label: 'ดูรายงานต้นทุน' } : undefined}
      >
        <CompactTable
          rows={data.topUsage}
          rowKey={(row) => row.ingredientId}
          emptyMessage="ยังไม่มีการใช้ของที่มีราคา"
          columns={[
            { key: 'name', header: 'วัตถุดิบ', render: (row) => name(row.ingredientId) },
            { key: 'quantity', header: 'ใช้ไป', isNumber: true, render: (row) => quantityOf(row.ingredientId, row.quantity) },
            { key: 'cost', header: 'คิดเป็นเงิน', isNumber: true, render: (row) => <b>{formatCurrency(row.cost)}</b> },
          ]}
        />
      </SectionCard>

      <SectionCard
        title="ราคาที่ขึ้น"
        subtitle={`เทียบราคาเฉลี่ย 3 ครั้งก่อนของเจ้าเดียวกัน สีเหลืองคือถึงเกณฑ์เตือน ${formatNumber(data.priceAlertPercent)}%`}
        link={canSeeOrders ? { to: '/purchasing/prices', label: 'เทียบราคา' } : undefined}
      >
        <CompactTable
          rows={data.priceIncreases}
          rowKey={(row) => `${row.ingredientId}-${row.supplierId}`}
          emptyMessage={`ไม่มีของที่แพงขึ้นใน ${data.days} วัน`}
          columns={[
            {
              key: 'name',
              header: 'วัตถุดิบ',
              render: (row) => (
                <span className="flex flex-col">
                  {name(row.ingredientId)}
                  <span className="text-xs text-text-secondary">{supplierName(row.supplierId)}</span>
                </span>
              ),
            },
            { key: 'cost', header: 'ราคาล่าสุด', isNumber: true, render: (row) => formatCurrency(row.lastCost) },
            {
              key: 'change',
              header: 'ขึ้น',
              isNumber: true,
              render: (row) => <Badge color={row.isOverThreshold ? 'warning' : 'gray'}>+{formatNumber(row.changePercent)}%</Badge>,
            },
          ]}
        />
      </SectionCard>

      <SectionCard
        title="ของที่สั่งแล้วยังไม่ครบ"
        subtitle={
          openOrders.overdue.count > 0 ? (
            <span className="font-semibold text-red-700">
              เลยนัด {formatNumber(openOrders.overdue.count)} ใบ ของที่ค้าง {formatCurrency(openOrders.overdue.outstandingValue)}
            </span>
          ) : openOrders.count > 0 ? (
            `${formatNumber(openOrders.count)} ใบ เรียงตามวันนัดส่ง`
          ) : undefined
        }
        link={canSeeOrders ? { to: '/purchasing?tab=waiting', label: 'ดูใบสั่งซื้อ' } : undefined}
      >
        <CompactTable
          rows={openOrders.rows}
          rowKey={(row) => row.id}
          emptyMessage="ไม่มีใบสั่งซื้อที่รอของ"
          columns={[
            {
              key: 'code',
              header: 'ใบสั่งซื้อ',
              render: (row) => (
                <span className="flex flex-col">
                  {canSeeOrders ? (
                    <Link to={`/purchasing/${row.id}`} className="font-medium text-primary hover:underline">
                      {row.code}
                    </Link>
                  ) : (
                    <span className="font-medium">{row.code}</span>
                  )}
                  <span className="text-xs text-text-secondary">{supplierName(row.supplierId)}</span>
                </span>
              ),
            },
            { key: 'received', header: 'รับแล้ว', isNumber: true, render: (row) => `${row.receivedPercent}%` },
            { key: 'due', header: 'นัดส่ง', render: (row) => <DueBadge expectedOn={row.expectedOn} daysLate={row.daysLate} /> },
          ]}
        />
      </SectionCard>

      <SectionCard
        title="ของที่ไม่ขยับ"
        subtitle={
          idle.count > 0 ? (
            <>
              เงินจม <b className="text-amber-700">{formatCurrency(idle.value)}</b> ใน {formatNumber(idle.count)} รายการ
              ควรทำเมนูพิเศษหรือหยุดสั่ง
            </>
          ) : undefined
        }
        link={canSeeStock ? { to: '/inventory/balances?status=idle', label: 'ดูทั้งหมด' } : undefined}
      >
        <CompactTable
          rows={idle.rows}
          rowKey={(row) => row.ingredientId}
          emptyMessage="ไม่มีของที่ค้างเกิน 30 วัน"
          columns={[
            { key: 'name', header: 'วัตถุดิบ', render: (row) => name(row.ingredientId) },
            { key: 'days', header: 'ไม่ขยับ', isNumber: true, render: (row) => `${formatNumber(row.days)} วัน` },
            { key: 'value', header: 'เงินที่จมอยู่', isNumber: true, render: (row) => <b>{formatCurrency(row.value)}</b> },
          ]}
        />
      </SectionCard>
    </section>
  )
}
