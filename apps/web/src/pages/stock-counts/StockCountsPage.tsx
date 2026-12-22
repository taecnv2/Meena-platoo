import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { CalendarClock, Plus } from 'lucide-react'
import { stockCountsApi } from '@/api/endpoints/stockCounts'
import { Badge } from '@/components/Badge'
import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { ExportButton } from '@/components/ExportButton'
import { LinkButton } from '@/components/LinkButton'
import { PageHeader } from '@/components/PageHeader'
import { usePermission } from '@/hooks/usePermission'
import { useUserNames } from '@/hooks/useUserNames'
import { PERMISSIONS } from '@/constants/permissions'
import { STOCK_COUNT_STATUS_COLOR, STOCK_COUNT_STATUS_LABEL } from '@/constants/labels'
import { formatDateTime, formatNumber } from '@/utils/format'
import type { StockCount } from '@/types/entities'
import { CountSchedule } from './components/CountSchedule'
import { useZones } from '@/hooks/useMasterData'

export function StockCountsPage() {
  const canCreate = usePermission(PERMISSIONS.STOCK_COUNT_CREATE)
  const canApprove = usePermission(PERMISSIONS.STOCK_COUNT_APPROVE)
  const canExport = usePermission(PERMISSIONS.STOCK_COUNT_EXPORT)
  const canEditRounds = usePermission(PERMISSIONS.INGREDIENTS_UPDATE)
  const userNames = useUserNames()

  const { data: stockCounts, isLoading, error: loadError, refetch } = useQuery({ queryKey: ['stock-counts'], queryFn: stockCountsApi.list })
  const { names: zoneMap } = useZones()

  const columns: Array<DataTableColumn<StockCount>> = [
    {
      key: 'code',
      header: 'เลขที่',
      render: (row) => (
        <Link to={`/stock-counts/${row._id}`} className="font-medium text-primary hover:underline">
          {row.code}
        </Link>
      ),
    },
    { key: 'date', header: 'วันที่', render: (row) => formatDateTime(row.createdAt) },
    { key: 'zone', header: 'โซน', render: (row) => zoneMap.get(row.zoneId) ?? '-' },
    { key: 'countedBy', header: 'ผู้นับ', render: (row) => userNames.get(row.countedBy) ?? '-' },
    { key: 'items', header: 'นับไป', render: (row) => `${formatNumber(row.items.length)} รายการ` },
    // Who counts must not learn which items were off, so the column exists for approvers only.
    ...(canApprove
      ? [
          {
            key: 'differing',
            header: 'ไม่ตรง',
            render: (row: StockCount) => {
              const differing = row.items.filter((item) => item.difference).length
              return differing > 0 ? (
                <span className="font-semibold text-amber-700">{formatNumber(differing)} รายการ</span>
              ) : (
                <span className="text-text-secondary">ตรงทั้งหมด</span>
              )
            },
          },
        ]
      : []),
    {
      key: 'status',
      header: 'สถานะ',
      render: (row) => <Badge color={STOCK_COUNT_STATUS_COLOR[row.status]}>{STOCK_COUNT_STATUS_LABEL[row.status]}</Badge>,
    },
    {
      key: 'actions',
      header: '',
      render: (row) => (
        <Link to={`/stock-counts/${row._id}`} className="row-action text-primary">
          {canApprove && row.status === 'PENDING_APPROVAL' ? 'ตรวจและอนุมัติ' : 'ดูผล'}
        </Link>
      ),
    },
  ]

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="ตรวจนับสต๊อก"
        description="นับของจริงทั้งโซน แล้วให้ผู้อนุมัติปรับสต๊อกตามที่นับได้"
        actions={
          <>
            {canEditRounds ? (
              <LinkButton to="/stock-counts/rounds" variant="secondary">
                <CalendarClock className="size-4" /> ตั้งรอบตรวจนับ
              </LinkButton>
            ) : null}
            {canExport ? <ExportButton onExport={(format) => stockCountsApi.exportFile(format)} /> : null}
            {canCreate ? (
              <LinkButton to="/stock-counts/new">
                <Plus className="size-4" /> เริ่มตรวจนับ
              </LinkButton>
            ) : null}
          </>
        }
      />

      <CountSchedule />

      <DataTable
        columns={columns}
        rows={stockCounts ?? []}
        rowKey={(row) => row._id}
        isLoading={isLoading}
        error={loadError}
        onRetry={() => void refetch()}
        emptyMessage="ยังไม่มีรายการตรวจนับ"
      />
    </div>
  )
}
