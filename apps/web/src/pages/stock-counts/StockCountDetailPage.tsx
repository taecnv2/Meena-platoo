import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useParams } from 'react-router-dom'
import { stockCountsApi } from '@/api/endpoints/stockCounts'
import { ingredientsApi } from '@/api/endpoints/ingredients'
import { unitsApi } from '@/api/endpoints/units'
import { zonesApi } from '@/api/endpoints/zones'
import { getErrorMessage } from '@/api/errors'
import { Badge } from '@/components/Badge'
import { Button } from '@/components/Button'
import { Card, CardBody } from '@/components/Card'
import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { ErrorState } from '@/components/ErrorState'
import { Input } from '@/components/Input'
import { LinkButton } from '@/components/LinkButton'
import { LoadingState } from '@/components/LoadingState'
import { Modal } from '@/components/Modal'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { PageHeader } from '@/components/PageHeader'
import { StatusTile } from '@/components/StatusTile'
import { useToast } from '@/components/Toast'
import { usePermission } from '@/hooks/usePermission'
import { useUserNames } from '@/hooks/useUserNames'
import { PERMISSIONS } from '@/constants/permissions'
import { STOCK_COUNT_STATUS_COLOR, STOCK_COUNT_STATUS_LABEL } from '@/constants/labels'
import { formatCurrency, formatDateTime, formatNumber } from '@/utils/format'
import type { StockCountItem } from '@/types/entities'

const signed = (value: number, format: (value: number) => string) => (value > 0 ? `+${format(value)}` : format(value))

export function StockCountDetailPage() {
  const { id } = useParams<{ id: string }>()
  const toast = useToast()
  const queryClient = useQueryClient()
  const userNames = useUserNames()
  const canApprove = usePermission(PERMISSIONS.STOCK_COUNT_APPROVE)
  const canCreate = usePermission(PERMISSIONS.STOCK_COUNT_CREATE)
  const [isApproving, setIsApproving] = useState(false)
  /** 'recount' sends it back to the counter, 'reject' drops it. */
  const [declining, setDeclining] = useState<'recount' | 'reject' | null>(null)
  const [reason, setReason] = useState('')
  const [isSaving, setIsSaving] = useState(false)

  const { data: count, isLoading, error, refetch } = useQuery({
    queryKey: ['stock-counts', id],
    queryFn: () => stockCountsApi.get(id as string),
    enabled: Boolean(id),
  })
  const { data: ingredients } = useQuery({ queryKey: ['ingredients'], queryFn: ingredientsApi.list })
  const { data: units } = useQuery({ queryKey: ['units'], queryFn: unitsApi.list })
  const { data: zones } = useQuery({ queryKey: ['zones'], queryFn: zonesApi.list })
  const ingredientMap = useMemo(() => new Map((ingredients ?? []).map((i) => [i._id, i])), [ingredients])
  const unitByCode = useMemo(() => new Map((units ?? []).map((u) => [u.code, u.name])), [units])

  if (isLoading) {
    return <LoadingState />
  }
  if (!count) {
    return (
      <ErrorState
        error={error}
        onRetry={() => void refetch()}
        itemLabel="รายการตรวจนับ"
        backTo={{ path: '/stock-counts', label: 'กลับไปรายการตรวจนับ' }}
      />
    )
  }

  const zoneName = (zones ?? []).find((zone) => zone._id === count.zoneId)?.name ?? '-'
  const valueOf = (item: StockCountItem) => (item.difference ?? 0) * (ingredientMap.get(item.ingredientId)?.defaultCost ?? 0)
  const short = count.items.filter((item) => (item.difference ?? 0) < 0)
  const over = count.items.filter((item) => (item.difference ?? 0) > 0)
  const sumValue = (items: StockCountItem[]) => items.reduce((sum, item) => sum + valueOf(item), 0)
  const differing = short.length + over.length
  const unpriced = [...short, ...over].filter((item) => !((ingredientMap.get(item.ingredientId)?.defaultCost ?? 0) > 0)).length
  const isPending = count.status === 'PENDING_APPROVAL'
  // Biggest money difference first: that is what the approver must look at.
  const rows = canApprove
    ? [...count.items].sort(
        (a, b) => Number(Boolean(b.difference)) - Number(Boolean(a.difference)) || Math.abs(valueOf(b)) - Math.abs(valueOf(a)),
      )
    : count.items

  const run = async (action: () => Promise<unknown>, message: string) => {
    setIsSaving(true)
    try {
      await action()
      toast.show('success', message)
      setIsApproving(false)
      setDeclining(null)
    } catch (actionError) {
      toast.show('error', getErrorMessage(actionError))
    } finally {
      setIsSaving(false)
      await Promise.all(
        ['stock-counts', 'inventory', 'stock-movements', 'dashboard'].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
      )
    }
  }

  const nameColumn: DataTableColumn<StockCountItem> = {
    key: 'ingredient',
    header: 'วัตถุดิบ',
    render: (row) => (
      <div className="flex flex-col">
        <span className="font-medium text-text-primary">{ingredientMap.get(row.ingredientId)?.name ?? '-'}</span>
        <span className="text-xs text-text-secondary">หน่วย: {unitByCode.get(row.unit) ?? row.unit}</span>
      </div>
    ),
  }
  const actualColumn: DataTableColumn<StockCountItem> = {
    key: 'actual',
    header: 'นับได้จริง',
    className: 'num',
    render: (row) => formatNumber(row.actualQuantity),
  }
  const columns: Array<DataTableColumn<StockCountItem>> = canApprove
    ? [
        nameColumn,
        { key: 'expected', header: 'ยอดในระบบ', className: 'num', render: (row) => formatNumber(row.expectedQuantity ?? 0) },
        actualColumn,
        { key: 'difference', header: 'ต่างกัน', className: 'num font-semibold', render: (row) => signed(row.difference ?? 0, formatNumber) },
        {
          key: 'value',
          header: 'คิดเป็นเงิน',
          className: 'num',
          render: (row) =>
            row.difference && !((ingredientMap.get(row.ingredientId)?.defaultCost ?? 0) > 0) ? 'ยังไม่มีราคา' : signed(valueOf(row), formatCurrency),
        },
        {
          key: 'result',
          header: 'ผลตรวจ',
          render: (row) =>
            !row.difference ? <Badge color="success">ตรง</Badge> : row.difference < 0 ? <Badge color="danger">ขาด</Badge> : <Badge color="info">เกิน</Badge>,
        },
      ]
    : [nameColumn, actualColumn]

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={`ผลตรวจนับ ${zoneName}`}
        badge={<Badge color={STOCK_COUNT_STATUS_COLOR[count.status]}>{STOCK_COUNT_STATUS_LABEL[count.status]}</Badge>}
        description={`${count.code} · นับโดย ${userNames.get(count.countedBy) ?? '-'} · ${formatDateTime(count.createdAt)}`}
        actions={
          <LinkButton to="/stock-counts" variant="ghost">
            กลับ
          </LinkButton>
        }
      />

      {count.rejectionReason ? (
        <Card>
          <CardBody className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <span className="text-text-primary">
              {count.status === 'RECOUNT_REQUESTED' ? 'ขอให้นับใหม่' : 'ไม่อนุมัติ'}โดย {userNames.get(count.rejectedBy ?? '') ?? '-'}: {count.rejectionReason}
            </span>
            {count.status === 'RECOUNT_REQUESTED' && canCreate ? (
              <LinkButton to={`/stock-counts/new?zoneId=${count.zoneId}&recountOf=${count._id}`}>เริ่มนับใหม่</LinkButton>
            ) : null}
          </CardBody>
        </Card>
      ) : null}
      {count.approvedAt ? (
        <p className="px-1 text-sm text-text-secondary">
          อนุมัติโดย {userNames.get(count.approvedBy ?? '') ?? '-'} · {formatDateTime(count.approvedAt)}
        </p>
      ) : null}

      {canApprove ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatusTile
            label="ผลต่างรวม"
            value={signed(sumValue(count.items), formatCurrency)}
            hint={unpriced > 0 ? `ยังไม่รวม ${formatNumber(unpriced)} รายการที่ไม่มีราคา` : 'หลังหักส่วนที่เกิน'}
          />
          <StatusTile label="ของขาด" value={formatCurrency(sumValue(short))} hint={`${formatNumber(short.length)} รายการ`} tone="danger" />
          <StatusTile label="ของเกิน" value={signed(sumValue(over), formatCurrency)} hint={`${formatNumber(over.length)} รายการ`} />
          <StatusTile
            label="นับตรง"
            value={`${formatNumber(count.items.length - differing)} จาก ${formatNumber(count.items.length)}`}
            hint={`รายการใน ${zoneName}`}
            tone="success"
          />
        </div>
      ) : null}

      <DataTable columns={columns} rows={rows} rowKey={(row) => row.ingredientId} />

      {isPending && canApprove ? (
        <Card>
          <CardBody className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <p className="max-w-xl text-sm text-text-secondary">
              เมื่ออนุมัติ ระบบจะปรับสต๊อก {zoneName} ตามผลต่างที่นับได้ และบันทึกชื่อผู้อนุมัติไว้ในประวัติ
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="ghost"
                onClick={() => {
                  setReason('')
                  setDeclining('reject')
                }}
              >
                ไม่อนุมัติ
              </Button>
              {differing > 0 ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setReason('ช่วยนับรายการที่ไม่ตรงอีกครั้ง')
                    setDeclining('recount')
                  }}
                >
                  ให้นับใหม่เฉพาะที่ต่าง
                </Button>
              ) : null}
              <Button onClick={() => setIsApproving(true)}>{differing > 0 ? 'อนุมัติและปรับสต๊อก' : 'อนุมัติ'}</Button>
            </div>
          </CardBody>
        </Card>
      ) : null}

      <ConfirmDialog
        isOpen={isApproving}
        title="อนุมัติผลตรวจนับ"
        message={
          differing > 0
            ? `ระบบจะปรับสต๊อก ${zoneName} ${formatNumber(differing)} รายการ (${signed(sumValue(count.items), formatCurrency)}) ตามที่นับได้`
            : `ของใน ${zoneName} ตรงกับระบบทุกรายการที่นับ สต๊อกจะไม่เปลี่ยน`
        }
        confirmLabel="อนุมัติ"
        isLoading={isSaving}
        onConfirm={() => void run(() => stockCountsApi.approve(count._id), 'อนุมัติผลตรวจนับแล้ว')}
        onCancel={() => setIsApproving(false)}
      />

      <Modal
        isOpen={declining !== null}
        onClose={() => setDeclining(null)}
        title={declining === 'recount' ? 'ให้นับใหม่เฉพาะที่ต่าง' : 'ไม่อนุมัติผลตรวจนับ'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeclining(null)} disabled={isSaving}>
              ยกเลิก
            </Button>
            <Button
              variant={declining === 'reject' ? 'danger' : 'primary'}
              disabled={!reason.trim()}
              isLoading={isSaving}
              onClick={() =>
                void run(
                  () => stockCountsApi.reject(count._id, { reason: reason.trim(), recount: declining === 'recount' }),
                  declining === 'recount' ? 'ส่งกลับให้นับใหม่แล้ว' : 'ไม่อนุมัติผลตรวจนับแล้ว',
                )
              }
            >
              {declining === 'recount' ? 'ส่งกลับให้นับใหม่' : 'ยืนยันไม่อนุมัติ'}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <p className="text-sm text-text-secondary">
            {declining === 'recount'
              ? `ผู้นับจะได้รับแจ้งให้นับ ${formatNumber(differing)} รายการที่ไม่ตรงอีกครั้ง โดยไม่เห็นยอดในระบบ สต๊อกยังไม่เปลี่ยน`
              : 'สต๊อกจะคงเดิม และผู้นับจะได้รับแจ้งพร้อมเหตุผล'}
          </p>
          <Input id="decline-reason" label="เหตุผล" value={reason} onChange={(event) => setReason(event.target.value)} />
        </div>
      </Modal>
    </div>
  )
}
