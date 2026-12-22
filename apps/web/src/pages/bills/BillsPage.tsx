import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { supplierBillsApi, type BillView } from '@/api/endpoints/supplierBills'
import { Badge } from '@/components/Badge'
import { Button } from '@/components/Button'
import { Card } from '@/components/Card'
import { ChipGroup } from '@/components/ChipGroup'
import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { LinkButton } from '@/components/LinkButton'
import { PageHeader } from '@/components/PageHeader'
import { Select } from '@/components/Select'
import { StatusTile } from '@/components/StatusTile'
import { PERMISSIONS } from '@/constants/permissions'
import { useSuppliers } from '@/hooks/useMasterData'
import { usePermission } from '@/hooks/usePermission'
import type { SupplierBill } from '@/types/entities'
import { formatShortDate, today } from '@/utils/calendarDate'
import { formatCurrency, formatNumber } from '@/utils/format'
import { dueState, round2 } from './billForm'
import { PayBillsModal } from './components/PayBillsModal'
import { UnbilledCard } from './components/UnbilledCard'

const TABS = [
  { value: 'open', label: 'ค้างจ่าย' },
  { value: 'overdue', label: 'เลยกำหนด' },
  { value: 'paid', label: 'จ่ายครบแล้ว' },
  { value: 'cancelled', label: 'ยกเลิก' },
] as const
type Tab = (typeof TABS)[number]['value']

export function BillsPage() {
  const canCreate = usePermission(PERMISSIONS.PURCHASING_CREATE)
  const canPay = usePermission(PERMISSIONS.PURCHASING_APPROVE)
  const [params, setParams] = useSearchParams()
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set())
  const [isPaying, setIsPaying] = useState(false)
  const { rows: suppliers, nameOf: supplierName } = useSuppliers()

  const tab: Tab = TABS.find((item) => item.value === params.get('tab'))?.value ?? 'open'
  const supplierId = params.get('supplierId') ?? ''
  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params)
    if (value) {
      next.set(key, value)
    } else {
      next.delete(key)
    }
    setParams(next, { replace: true })
    setSelectedIds(new Set())
  }

  const filter = { view: tab.toUpperCase() as BillView, supplierId: supplierId || undefined }
  const { data: summary } = useQuery({ queryKey: ['supplier-bills', 'summary'], queryFn: supplierBillsApi.summary })
  const { data: bills, isLoading, error, refetch } = useQuery({
    queryKey: ['supplier-bills', 'list', filter],
    queryFn: () => supplierBillsApi.list(filter),
  })

  const selected = (bills ?? []).filter((bill) => selectedIds.has(bill._id) && bill.status === 'OPEN')
  const isOneSupplier = new Set(selected.map((bill) => bill.supplierId)).size === 1
  const canSelect = canPay && (tab === 'open' || tab === 'overdue')
  const toggle = (id: string) => {
    const next = new Set(selectedIds)
    if (!next.delete(id)) {
      next.add(id)
    }
    setSelectedIds(next)
  }

  const columns: Array<DataTableColumn<SupplierBill>> = [
    {
      key: 'bill',
      header: 'บิล',
      render: (row) => (
        <span className="flex items-center gap-3">
          {canSelect ? (
            <label className="-m-2 flex size-11 shrink-0 items-center justify-center">
              <input
                type="checkbox"
                className="size-5 accent-primary"
                aria-label={`เลือกบิล ${row.invoiceNo ?? row.code}`}
                checked={selectedIds.has(row._id)}
                onChange={() => toggle(row._id)}
              />
            </label>
          ) : null}
          <span className="flex flex-col">
            <Link to={`/purchasing/bills/${row._id}`} className="font-medium text-primary hover:underline">
              {row.invoiceNo ?? row.code}
            </Link>
            <span className="text-xs text-text-secondary">{supplierName(row.supplierId)}</span>
          </span>
        </span>
      ),
    },
    { key: 'billedOn', header: 'วันที่ในบิล', render: (row) => formatShortDate(row.billedOn) },
    {
      key: 'dueOn',
      header: 'ครบกำหนด',
      render: (row) => {
        const state = dueState(row, today())
        return (
          <span className="inline-flex flex-wrap items-center gap-2">
            {formatShortDate(row.dueOn)}
            <Badge color={state.color}>{state.text}</Badge>
          </span>
        )
      },
    },
    { key: 'amount', header: 'ยอดบิล', className: 'num', render: (row) => formatCurrency(row.amount) },
    { key: 'outstanding', header: 'ค้างจ่าย', className: 'num', render: (row) => <b>{row.status === 'CANCELLED' ? '-' : formatCurrency(row.outstanding)}</b> },
  ]

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="บิลและการจ่าย"
        description="ค้างจ่ายใครเท่าไร และครบกำหนดเมื่อไร"
        actions={
          canCreate ? (
            <LinkButton to="/purchasing/bills/new">
              <Plus className="size-4" /> บันทึกบิล
            </LinkButton>
          ) : undefined
        }
      />

      {summary ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatusTile
            label="เลยกำหนด"
            value={formatCurrency(summary.overdue.amount)}
            hint={`${formatNumber(summary.overdue.count)} ใบ`}
            tone={summary.overdue.count > 0 ? 'danger' : 'default'}
          />
          <StatusTile
            label="ครบใน 7 วัน"
            value={formatCurrency(summary.dueSoon.amount)}
            hint={`${formatNumber(summary.dueSoon.count)} ใบ`}
            tone={summary.dueSoon.count > 0 ? 'warning' : 'default'}
          />
          <StatusTile label="ค้างจ่ายทั้งหมด" value={formatCurrency(summary.open.amount)} hint={`${formatNumber(summary.open.count)} ใบ`} />
          <StatusTile label="จ่ายแล้วเดือนนี้" value={formatCurrency(summary.paidThisMonth)} />
        </div>
      ) : null}

      {canCreate ? <UnbilledCard /> : null}

      <ChipGroup label="แสดงบิล" options={TABS} value={tab} onChange={(value) => setParam('tab', value === 'open' ? '' : value)} />
      <div className="sm:max-w-xs">
        <Select
          label="Supplier"
          placeholder="ทุก Supplier"
          options={(suppliers ?? []).map((supplier) => ({ value: supplier._id, label: supplier.name }))}
          value={supplierId}
          onChange={(event) => setParam('supplierId', event.target.value)}
        />
      </div>

      {selected.length > 0 ? (
        <Card className="sticky top-2 z-20 flex flex-wrap items-center justify-between gap-3 px-5 py-3">
          <p className="text-sm">
            เลือก {formatNumber(selected.length)} ใบ รวม <b className="num">{formatCurrency(round2(selected.reduce((sum, bill) => sum + bill.outstanding, 0)))}</b>
            {isOneSupplier ? null : <span className="block text-amber-800">จ่ายพร้อมกันได้เฉพาะบิลของ Supplier เดียวกัน</span>}
          </p>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setSelectedIds(new Set())}>
              ล้างที่เลือก
            </Button>
            <Button disabled={!isOneSupplier} onClick={() => setIsPaying(true)}>
              บันทึกการจ่าย
            </Button>
          </div>
        </Card>
      ) : null}

      <DataTable
        columns={columns}
        rows={bills ?? []}
        rowKey={(row) => row._id}
        isLoading={isLoading}
        error={error}
        onRetry={() => void refetch()}
        emptyMessage={tab === 'open' ? 'ไม่มีบิลค้างจ่าย' : tab === 'overdue' ? 'ไม่มีบิลเลยกำหนด' : 'ไม่มีบิลในกลุ่มนี้'}
      />

      {isPaying && isOneSupplier ? (
        <PayBillsModal
          bills={selected}
          supplierName={supplierName(selected[0].supplierId)}
          onClose={() => setIsPaying(false)}
          onPaid={() => setSelectedIds(new Set())}
        />
      ) : null}
    </div>
  )
}
