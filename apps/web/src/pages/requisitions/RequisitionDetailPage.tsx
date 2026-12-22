import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router-dom'
import { requisitionsApi } from '@/api/endpoints/requisitions'
import { ingredientsApi } from '@/api/endpoints/ingredients'
import { unitsApi } from '@/api/endpoints/units'
import { zonesApi } from '@/api/endpoints/zones'
import { getErrorMessage } from '@/api/errors'
import { Button } from '@/components/Button'
import { Input } from '@/components/Input'
import { Badge } from '@/components/Badge'
import { Card, CardBody, CardHeader } from '@/components/Card'
import { Modal } from '@/components/Modal'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { LoadingState } from '@/components/LoadingState'
import { ErrorState } from '@/components/ErrorState'
import { ProgressSteps, type ProgressStep } from '@/components/ProgressSteps'
import { useToast } from '@/components/Toast'
import { useUserNames } from '@/hooks/useUserNames'
import { usePermission } from '@/hooks/usePermission'
import { PERMISSIONS } from '@/constants/permissions'
import { REQUISITION_STATUS_COLOR, REQUISITION_STATUS_LABEL } from '@/constants/labels'
import { formatDateTime, formatQuantity } from '@/utils/format'
import { formatPackBreakdown } from '@/utils/units'
import { ApprovalPanel } from './components/ApprovalPanel'
import type { RequisitionItem } from '@/types/entities'

export function RequisitionDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const userNames = useUserNames()

  const canApprove = usePermission(PERMISSIONS.REQUISITION_APPROVE)
  const canReject = usePermission(PERMISSIONS.REQUISITION_REJECT)
  const canFulfill = usePermission(PERMISSIONS.REQUISITION_FULFILL)
  const canCancel = usePermission(PERMISSIONS.REQUISITION_CANCEL)
  const canReverse = usePermission(PERMISSIONS.REQUISITION_REVERSE)

  const [isRejecting, setIsRejecting] = useState(false)
  const [rejectionReason, setRejectionReason] = useState('')
  const [isFulfilling, setIsFulfilling] = useState(false)
  const [fulfillQuantities, setFulfillQuantities] = useState<Record<string, number>>({})
  const [isConfirmingCancel, setIsConfirmingCancel] = useState(false)
  const [isReversing, setIsReversing] = useState(false)
  const [reversalReason, setReversalReason] = useState('')
  const [isMutating, setIsMutating] = useState(false)

  const { data: requisition, isLoading, error: loadError, refetch } = useQuery({
    queryKey: ['requisitions', id],
    queryFn: () => requisitionsApi.get(id as string),
    enabled: Boolean(id),
  })
  const { data: ingredients } = useQuery({ queryKey: ['ingredients'], queryFn: ingredientsApi.list })
  const { data: zones } = useQuery({ queryKey: ['zones'], queryFn: zonesApi.list })
  const { data: units } = useQuery({ queryKey: ['units'], queryFn: unitsApi.list })

  const ingredientById = useMemo(() => new Map((ingredients ?? []).map((i) => [i._id, i])), [ingredients])
  const zoneMap = useMemo(() => new Map((zones ?? []).map((z) => [z._id, z.name])), [zones])
  const unitByCode = useMemo(() => new Map((units ?? []).map((u) => [u.code, u.name])), [units])

  /** Base-unit quantity plus a "2 ลัง 3 ขวด" breakdown when the ingredient has a pack unit. */
  const renderQuantity = (quantity: number, item: RequisitionItem) => {
    const breakdown = formatPackBreakdown(quantity, ingredientById.get(item.ingredientId), units)
    return (
      <div className="flex flex-col">
        <span>{formatQuantity(quantity, unitByCode.get(item.unit) ?? item.unit)}</span>
        {breakdown ? <span className="text-sm text-text-secondary">({breakdown})</span> : null}
      </div>
    )
  }

  const invalidate = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['requisitions'] }),
      queryClient.invalidateQueries({ queryKey: ['inventory'] }),
    ])

  const handleApprove = async (items: Array<{ ingredientId: string; approvedQuantity: number }>) => {
    if (!requisition) return
    setIsMutating(true)
    try {
      await requisitionsApi.approve(requisition._id, { items })
      toast.show('success', 'อนุมัติใบเบิกสำเร็จ')
      await invalidate()
    } catch (error) {
      toast.show('error', getErrorMessage(error))
    } finally {
      setIsMutating(false)
    }
  }

  const handleReject = async () => {
    if (!requisition || !rejectionReason.trim()) return
    setIsMutating(true)
    try {
      await requisitionsApi.reject(requisition._id, rejectionReason.trim())
      toast.show('success', 'ปฏิเสธใบเบิกสำเร็จ')
      await invalidate()
      setIsRejecting(false)
      setRejectionReason('')
    } catch (error) {
      toast.show('error', getErrorMessage(error))
    } finally {
      setIsMutating(false)
    }
  }

  const handleCancel = async () => {
    if (!requisition) return
    setIsMutating(true)
    try {
      await requisitionsApi.cancel(requisition._id)
      toast.show('success', 'ยกเลิกใบเบิกสำเร็จ')
      await invalidate()
      setIsConfirmingCancel(false)
    } catch (error) {
      toast.show('error', getErrorMessage(error))
    } finally {
      setIsMutating(false)
    }
  }

  const handleReverse = async () => {
    if (!requisition || !reversalReason.trim()) return
    setIsMutating(true)
    try {
      await requisitionsApi.reverse(requisition._id, reversalReason.trim())
      toast.show('success', 'ยกเลิกใบเบิกและโอนของคืนเรียบร้อย')
      await Promise.all([invalidate(), queryClient.invalidateQueries({ queryKey: ['transfers'] })])
      setIsReversing(false)
      setReversalReason('')
    } catch (error) {
      toast.show('error', getErrorMessage(error))
    } finally {
      setIsMutating(false)
    }
  }

  const outstandingItems = useMemo(
    () => requisition?.items.filter((item) => item.fulfilledQuantity < item.approvedQuantity) ?? [],
    [requisition],
  )

  const openFulfillModal = () => {
    if (outstandingItems.length === 0) {
      toast.show('info', 'ไม่มีรายการที่ต้องจ่ายเพิ่ม')
      return
    }
    setFulfillQuantities(
      Object.fromEntries(outstandingItems.map((item) => [item.ingredientId, item.approvedQuantity - item.fulfilledQuantity])),
    )
    setIsFulfilling(true)
  }

  const hasInvalidFulfillQuantity = outstandingItems.some((item) => {
    const remaining = item.approvedQuantity - item.fulfilledQuantity
    const value = fulfillQuantities[item.ingredientId] ?? 0
    return value < 0 || value > remaining
  })
  const hasAnyPositiveFulfillQuantity = outstandingItems.some((item) => (fulfillQuantities[item.ingredientId] ?? 0) > 0)

  const handleFulfill = async () => {
    if (!requisition) return
    const items = outstandingItems
      .map((item) => ({ ingredientId: item.ingredientId, quantity: fulfillQuantities[item.ingredientId] ?? 0 }))
      .filter((item) => item.quantity > 0)
    if (items.length === 0) {
      toast.show('info', 'กรุณาระบุจำนวนที่จะจ่ายอย่างน้อยหนึ่งรายการ')
      return
    }
    setIsMutating(true)
    try {
      await requisitionsApi.fulfill(requisition._id, { items })
      toast.show('success', 'จ่ายสินค้าตามใบเบิกสำเร็จ')
      await invalidate()
      setIsFulfilling(false)
    } catch (error) {
      toast.show('error', getErrorMessage(error))
    } finally {
      setIsMutating(false)
    }
  }

  if (isLoading) {
    return <LoadingState />
  }
  if (!requisition) {
    return (
      <ErrorState
        error={loadError}
        onRetry={() => void refetch()}
        itemLabel="ใบเบิก"
        backTo={{ path: '/requisitions', label: 'กลับไปรายการใบเบิก' }}
      />
    )
  }

  // The approval table replaces the plain item list for whoever can decide.
  const isReviewing = canApprove && requisition.status === 'PENDING'
  const nameOf = (userId: string | null | undefined) => (userId ? (userNames.get(userId) ?? '-') : '-')
  const steps: ProgressStep[] = [
    { label: 'ส่งใบเบิก', detail: `${nameOf(requisition.requestedBy)} · ${formatDateTime(requisition.createdAt)}`, state: 'done' },
    requisition.status === 'REJECTED'
      ? { label: 'ไม่อนุมัติ', detail: nameOf(requisition.rejectedBy), state: 'stopped' }
      : requisition.approvedAt
        ? { label: 'อนุมัติแล้ว', detail: `${nameOf(requisition.approvedBy)} · ${formatDateTime(requisition.approvedAt)}`, state: 'done' }
        : requisition.status === 'CANCELLED'
          ? { label: 'ยกเลิก', detail: nameOf(requisition.cancelledBy), state: 'stopped' }
          : { label: 'อนุมัติ', detail: isReviewing ? 'รอคุณตรวจ' : 'รอผู้อนุมัติ', state: 'current' },
    requisition.fulfilledAt
      ? { label: 'จ่ายของครบแล้ว', detail: formatDateTime(requisition.fulfilledAt), state: 'done' }
      : requisition.status === 'CANCELLED' && requisition.approvedAt
        ? { label: 'ยกเลิก', detail: nameOf(requisition.cancelledBy), state: 'stopped' }
        : {
            label: requisition.status === 'PARTIALLY_FULFILLED' ? 'จ่ายของบางส่วน' : 'จ่ายของ',
            detail: `จาก ${zoneMap.get(requisition.fromZoneId) ?? 'คลัง'}`,
            state: ['APPROVED', 'PARTIALLY_FULFILLED'].includes(requisition.status) ? 'current' : 'waiting',
          },
  ]

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold text-text-primary">{requisition.code}</h1>
            <Badge color={REQUISITION_STATUS_COLOR[requisition.status]}>{REQUISITION_STATUS_LABEL[requisition.status]}</Badge>
          </div>
          <p className="text-sm text-text-secondary">
            {zoneMap.get(requisition.toZoneId) ?? '-'} เบิกจาก {zoneMap.get(requisition.fromZoneId) ?? '-'} · {formatDateTime(requisition.createdAt)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canReject && !isReviewing && requisition.status === 'PENDING' ? (
            <Button variant="danger" onClick={() => setIsRejecting(true)}>
              ปฏิเสธ
            </Button>
          ) : null}
          {canFulfill && ['APPROVED', 'PARTIALLY_FULFILLED'].includes(requisition.status) ? (
            <Button onClick={openFulfillModal}>จ่ายสินค้า</Button>
          ) : null}
          {canCancel && ['DRAFT', 'PENDING', 'APPROVED'].includes(requisition.status) ? (
            <Button variant="secondary" onClick={() => setIsConfirmingCancel(true)}>
              ยกเลิก
            </Button>
          ) : null}
          {canReverse && ['FULFILLED', 'PARTIALLY_FULFILLED'].includes(requisition.status) ? (
            <Button variant="danger" onClick={() => setIsReversing(true)}>
              ยกเลิกและคืนของ
            </Button>
          ) : null}
          <Button variant="ghost" onClick={() => navigate('/requisitions')}>
            กลับ
          </Button>
        </div>
      </div>

      <ProgressSteps steps={steps} />

      {requisition.status === 'REJECTED' && requisition.rejectionReason ? (
        <Card>
          <CardBody className="text-sm text-danger">เหตุผลที่ปฏิเสธ: {requisition.rejectionReason}</CardBody>
        </Card>
      ) : null}

      {requisition.reversedAt ? (
        <Card>
          <CardBody className="text-sm text-danger">
            ยกเลิกหลังจ่ายของ และโอนของคืน {zoneMap.get(requisition.fromZoneId) ?? '-'} แล้ว เมื่อ {formatDateTime(requisition.reversedAt)}
            {requisition.reversalReason ? ` · เหตุผล: ${requisition.reversalReason}` : ''}
          </CardBody>
        </Card>
      ) : null}

      {isReviewing ? (
        <ApprovalPanel
          key={requisition._id}
          requisition={requisition}
          ingredientName={(ingredientId) => ingredientById.get(ingredientId)?.name ?? '-'}
          unitName={(code) => unitByCode.get(code) ?? code}
          fromZoneName={zoneMap.get(requisition.fromZoneId) ?? 'ต้นทาง'}
          toZoneName={zoneMap.get(requisition.toZoneId) ?? 'ผู้เบิก'}
          canReject={canReject}
          isSaving={isMutating}
          onApprove={(items) => void handleApprove(items)}
          onReject={() => setIsRejecting(true)}
        />
      ) : (
      <Card>
        <CardHeader>
          <span className="font-medium text-text-primary">รายการวัตถุดิบ</span>
        </CardHeader>
        <CardBody className="sm:overflow-x-auto">
          <table className="table-stack w-full text-left text-sm sm:min-w-[560px]">
            <thead className="text-text-secondary">
              <tr>
                <th className="py-2 font-medium">วัตถุดิบ</th>
                <th className="py-2 font-medium">ขอเบิก</th>
                <th className="py-2 font-medium">อนุมัติ</th>
                <th className="py-2 font-medium">จ่ายแล้ว</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {requisition.items.map((item) => (
                <tr key={item.ingredientId}>
                  <td className="py-2" data-label="วัตถุดิบ">{ingredientById.get(item.ingredientId)?.name ?? '-'}</td>
                  <td className="py-2" data-label="ขอเบิก">{renderQuantity(item.requestedQuantity, item)}</td>
                  <td className="py-2" data-label="อนุมัติ">{renderQuantity(item.approvedQuantity, item)}</td>
                  <td className="py-2" data-label="จ่ายแล้ว">{renderQuantity(item.fulfilledQuantity, item)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardBody>
      </Card>
      )}

      <ConfirmDialog
        isOpen={isConfirmingCancel}
        title="ยกเลิกใบเบิก"
        message={`ยืนยันการยกเลิกใบเบิก ${requisition.code}?`}
        confirmLabel="ยกเลิกใบเบิก"
        danger
        isLoading={isMutating}
        onConfirm={() => void handleCancel()}
        onCancel={() => setIsConfirmingCancel(false)}
      />

      <Modal isOpen={isReversing} onClose={() => setIsReversing(false)} title="ยกเลิกใบเบิกและคืนของ">
        <div className="flex flex-col gap-4">
          <p className="text-sm text-text-secondary">
            ระบบจะโอนของที่จ่ายไปแล้วทั้งหมดจาก {zoneMap.get(requisition.toZoneId) ?? '-'} กลับไป {zoneMap.get(requisition.fromZoneId) ?? '-'} และเปลี่ยนใบเบิก{' '}
            {requisition.code} เป็นยกเลิก ประวัติเดิมยังเก็บไว้ตรวจย้อนหลังได้
          </p>
          <ul className="flex flex-col gap-1 rounded-lg border border-border p-3 text-sm">
            {requisition.items
              .filter((item) => item.fulfilledQuantity > 0)
              .map((item) => (
                <li key={item.ingredientId} className="flex justify-between gap-3">
                  <span>{ingredientById.get(item.ingredientId)?.name ?? '-'}</span>
                  <span className="font-medium">คืน {formatQuantity(item.fulfilledQuantity, unitByCode.get(item.unit) ?? item.unit)}</span>
                </li>
              ))}
          </ul>
          <Input
            label="เหตุผล"
            placeholder="เช่น กดจ่ายผิด"
            value={reversalReason}
            onChange={(event) => setReversalReason(event.target.value)}
          />
          <Button variant="danger" isLoading={isMutating} disabled={!reversalReason.trim()} onClick={() => void handleReverse()}>
            ยืนยันยกเลิกและคืนของ
          </Button>
        </div>
      </Modal>

      <Modal isOpen={isRejecting} onClose={() => setIsRejecting(false)} title="ปฏิเสธใบเบิก">
        <div className="flex flex-col gap-4">
          <Input label="เหตุผลที่ปฏิเสธ" value={rejectionReason} onChange={(event) => setRejectionReason(event.target.value)} />
          <Button variant="danger" isLoading={isMutating} disabled={!rejectionReason.trim()} onClick={() => void handleReject()}>
            ยืนยันการปฏิเสธ
          </Button>
        </div>
      </Modal>

      <Modal isOpen={isFulfilling} onClose={() => setIsFulfilling(false)} title="จ่ายสินค้าตามใบเบิก">
        <div className="flex flex-col gap-4">
          <p className="text-sm text-text-secondary">
            ระบุจำนวนที่จะจ่ายจาก {zoneMap.get(requisition.fromZoneId) ?? 'คลังสินค้า'} สำหรับแต่ละรายการของใบเบิก {requisition.code} (หน่วยหลัก, จ่ายบางส่วนได้ ไม่เกินจำนวนที่เหลือ)
          </p>
          <div className="flex flex-col gap-3">
            {outstandingItems.map((item) => {
              const remaining = item.approvedQuantity - item.fulfilledQuantity
              const value = fulfillQuantities[item.ingredientId] ?? 0
              const error = value > remaining ? 'จำนวนเกินยอดคงเหลือ' : value < 0 ? 'จำนวนต้องไม่ติดลบ' : undefined
              return (
                <Input
                  key={item.ingredientId}
                  label={`${ingredientById.get(item.ingredientId)?.name ?? '-'} (เหลือ ${formatQuantity(remaining, unitByCode.get(item.unit) ?? item.unit)})`}
                  type="number"
                  min={0}
                  max={remaining}
                  step="any"
                  value={value}
                  error={error}
                  onChange={(event) =>
                    setFulfillQuantities((prev) => ({ ...prev, [item.ingredientId]: Number(event.target.value) }))
                  }
                />
              )
            })}
          </div>
          <Button
            isLoading={isMutating}
            disabled={hasInvalidFulfillQuantity || !hasAnyPositiveFulfillQuantity}
            onClick={() => void handleFulfill()}
          >
            ยืนยันการจ่ายสินค้า
          </Button>
        </div>
      </Modal>
    </div>
  )
}
