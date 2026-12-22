import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router-dom'
import { insightsApi, type SupplierInsight } from '@/api/endpoints/insights'
import { Badge } from '@/components/Badge'
import { CompactTable } from '@/components/CompactTable'
import { IngredientLink } from '@/components/DetailLink'
import { ErrorState } from '@/components/ErrorState'
import { LinkButton } from '@/components/LinkButton'
import { LoadingState } from '@/components/LoadingState'
import { PageHeader } from '@/components/PageHeader'
import { SectionCard } from '@/components/SectionCard'
import { StatusTile } from '@/components/StatusTile'
import { PERMISSIONS } from '@/constants/permissions'
import { useIngredientNames, useSuppliers } from '@/hooks/useMasterData'
import { usePermission } from '@/hooks/usePermission'
import { formatShortDate } from '@/utils/calendarDate'
import { formatCurrency, formatNumber } from '@/utils/format'
import { SupplierBillsCard } from './components/SupplierBillsCard'

export function SupplierDetailPage() {
  const { id = '' } = useParams<{ id: string }>()
  const canOrder = usePermission(PERMISSIONS.PURCHASING_CREATE)
  const canReadOrders = usePermission(PERMISSIONS.PURCHASING_READ)
  const canReadReports = usePermission(PERMISSIONS.REPORTS_READ)
  const canEdit = usePermission(PERMISSIONS.SUPPLIERS_UPDATE)
  const { rows: suppliers, byId, nameOf: supplierName } = useSuppliers()
  const { ingredients, nameOf, quantityOf } = useIngredientNames()
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['purchasing', 'supplier-insight', id],
    queryFn: () => insightsApi.supplier(id),
  })

  if (isLoading || (!suppliers && !error)) {
    return <LoadingState />
  }
  const supplier = byId.get(id)
  if (!data || !supplier) {
    return (
      <ErrorState
        error={error}
        onRetry={() => void refetch()}
        itemLabel="Supplier"
        backTo={{ path: '/master-data/suppliers', label: 'กลับไปรายชื่อ Supplier' }}
      />
    )
  }

  const usualCount = (ingredients ?? []).filter((row) => row.preferredSupplierId === id).length
  const { onTime, lastPurchase, leadTimeDays } = data
  const contacts: Array<[string, string]> = [
    ['ผู้ติดต่อ', supplier.contactName || '-'],
    ['โทร', supplier.phone || '-'],
    ['อีเมล', supplier.email || '-'],
    ['ที่อยู่', supplier.address || '-'],
    [
      'สั่งแล้วได้ของใน',
      leadTimeDays
        ? leadTimeDays.min === leadTimeDays.max
          ? `${leadTimeDays.min} วัน`
          : `${leadTimeDays.min}-${leadTimeDays.max} วัน แล้วแต่ของ`
        : '-',
    ],
    ['เครดิต', typeof supplier.creditDays === 'number' ? `${supplier.creditDays} วัน` : 'จ่ายตอนรับของ'],
    ['รหัส', supplier.code],
  ]

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={supplier.name}
        badge={supplier.status === 'INACTIVE' ? <Badge>ปิดใช้งาน</Badge> : undefined}
        description={usualCount > 0 ? `เจ้าประจำของ ${formatNumber(usualCount)} รายการ` : 'ยังไม่ได้ตั้งเป็นเจ้าประจำของวัตถุดิบใด'}
        actions={
          canOrder && supplier.status === 'ACTIVE' ? (
            <LinkButton to={`/purchasing/new?supplierId=${id}`}>สั่งซื้อจากเจ้านี้</LinkButton>
          ) : undefined
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatusTile label="ยอดซื้อเดือนนี้" value={formatCurrency(data.spent.thisMonth)} hint={`เดือนก่อน ${formatCurrency(data.spent.lastMonth)}`} />
        <StatusTile
          label="ส่งตรงเวลา"
          value={onTime.percent === null ? '-' : `${onTime.percent}%`}
          hint={
            onTime.percent === null
              ? 'เริ่มนับจากใบที่ใส่วันนัดส่ง'
              : `${formatNumber(onTime.onTime)} จาก ${formatNumber(onTime.judged)} ใบ ใน ${data.days} วัน`
          }
          tone={onTime.percent === null ? 'default' : onTime.percent >= 90 ? 'success' : 'warning'}
        />
        <StatusTile
          label="ของมาไม่ครบ"
          value={`${formatNumber(data.shortDeliveries)} ครั้ง`}
          hint={`ใน ${data.days} วัน`}
          tone={data.shortDeliveries > 0 ? 'warning' : 'default'}
        />
        <StatusTile
          label="ซื้อล่าสุด"
          value={lastPurchase ? formatShortDate(lastPurchase.at) : '-'}
          hint={
            lastPurchase
              ? `${nameOf(lastPurchase.ingredientIds[0])}${lastPurchase.ingredientIds.length > 1 ? ` และอีก ${lastPurchase.ingredientIds.length - 1} รายการ` : ''} ${formatCurrency(lastPurchase.amount)}`
              : `ไม่มีการซื้อใน ${data.days} วัน`
          }
        />
      </div>

      {canReadOrders ? <SupplierBillsCard supplierId={id} /> : null}

      <SectionCard
        title="ของที่ซื้อจากเจ้านี้"
        subtitle={`${data.days} วันล่าสุด เรียงตามยอดเงิน`}
        link={canReadOrders ? { to: '/purchasing/prices', label: 'เทียบราคา' } : undefined}
      >
        <CompactTable
          stackOnPhone
          rows={data.items}
          rowKey={(row) => row.ingredientId}
          emptyMessage="ยังไม่มีการรับของจากเจ้านี้ในช่วงนี้"
          columns={[
            { key: 'name', header: 'วัตถุดิบ', render: (row) => <IngredientLink id={row.ingredientId}>{nameOf(row.ingredientId)}</IngredientLink> },
            { key: 'quantity', header: 'ซื้อไป', isNumber: true, render: (row) => quantityOf(row.ingredientId, row.quantity) },
            { key: 'amount', header: 'ยอดเงิน', isNumber: true, render: (row) => <b>{formatCurrency(row.amount)}</b> },
            { key: 'last', header: 'ราคาล่าสุด', isNumber: true, render: (row) => (row.lastCost === null ? '-' : formatCurrency(row.lastCost)) },
            { key: 'cheaper', header: 'เจ้าอื่นถูกกว่าไหม', render: (row) => <CheaperCell row={row} supplierName={supplierName} /> },
          ]}
        />
      </SectionCard>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-5">
        <SectionCard
          title="ใบสั่งซื้อล่าสุด"
          subtitle="วันนัดส่งเทียบกับวันที่ของมาจริง"
          link={canReadOrders ? { to: `/purchasing?supplierId=${id}`, label: 'ดูทั้งหมด' } : undefined}
          className="xl:col-span-3"
        >
          <CompactTable
            stackOnPhone
            rows={data.orders}
            rowKey={(row) => row.id}
            emptyMessage="ยังไม่มีใบสั่งซื้อ"
            columns={[
              {
                key: 'code',
                header: 'ใบสั่งซื้อ',
                render: (row) =>
                  canReadOrders ? (
                    <Link to={`/purchasing/${row.id}`} className="font-medium text-primary hover:underline">
                      {row.code}
                    </Link>
                  ) : (
                    row.code
                  ),
              },
              {
                key: 'due',
                header: 'นัดส่ง',
                render: (row) => (
                  <span className="flex flex-col">
                    {row.expectedOn ? formatShortDate(row.expectedOn) : <span className="text-text-secondary">ไม่ได้นัดไว้</span>}
                    {row.rescheduleCount > 0 ? <span className="text-xs text-text-secondary">เลื่อน {row.rescheduleCount} ครั้ง</span> : null}
                  </span>
                ),
              },
              { key: 'actual', header: 'มาจริง', render: (row) => <DeliveryCell order={row} /> },
              { key: 'amount', header: 'ยอดเงิน', isNumber: true, render: (row) => formatCurrency(row.amount) },
            ]}
          />
        </SectionCard>

        <SectionCard title="ติดต่อและเงื่อนไข" className="xl:col-span-2">
          <dl className="flex flex-col divide-y divide-slate-200/70 text-sm">
            {contacts.map(([label, value]) => (
              <div key={label} className="flex items-start justify-between gap-4 py-2.5">
                <dt className="shrink-0 text-text-secondary">{label}</dt>
                <dd className="text-right font-medium text-text-primary">
                  {label === 'โทร' && supplier.phone ? (
                    <a href={`tel:${supplier.phone}`} className="text-primary hover:underline">
                      {value}
                    </a>
                  ) : (
                    value
                  )}
                </dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-wrap gap-2">
            {canEdit ? (
              <LinkButton to={`/master-data/suppliers?edit=${id}`} variant="secondary">
                แก้ไข
              </LinkButton>
            ) : null}
            {canReadReports ? (
              <LinkButton to={`/reports/supplier-statement?supplierId=${id}`} variant="secondary">
                ดูใบวางบิล
              </LinkButton>
            ) : null}
          </div>
        </SectionCard>
      </div>
    </div>
  )
}

function CheaperCell({ row, supplierName }: { row: SupplierInsight['items'][number]; supplierName: (id: string) => string }) {
  if (!row.isCompared || row.lastCost === null) {
    return <span className="text-text-secondary">ไม่มีเจ้าอื่นให้เทียบ</span>
  }
  return row.cheaper ? (
    <Badge color="warning">
      {supplierName(row.cheaper.supplierId)} ถูกกว่า {formatCurrency(row.lastCost - row.cheaper.lastCost)}
    </Badge>
  ) : (
    <Badge color="success">เจ้านี้ถูกสุด</Badge>
  )
}

function DeliveryCell({ order }: { order: SupplierInsight['orders'][number] }) {
  const badge = order.deliveredOn ? (
    <Badge color={order.result === 'LATE' ? 'warning' : order.result === 'ON_TIME' ? 'success' : 'gray'}>
      {formatShortDate(order.deliveredOn)}
    </Badge>
  ) : order.result === 'OVERDUE' ? (
    <Badge color="danger">ยังไม่มา</Badge>
  ) : (
    <span className="text-text-secondary">{order.status === 'PENDING' ? 'รออนุมัติ' : 'รอของ'}</span>
  )
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {badge}
      {order.isShort ? <Badge color="warning">มาไม่ครบ</Badge> : null}
    </span>
  )
}
