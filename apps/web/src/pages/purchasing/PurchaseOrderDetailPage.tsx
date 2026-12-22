import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router-dom'
import { purchasingApi } from '@/api/endpoints/purchasing'
import { Button } from '@/components/Button'
import { Input } from '@/components/Input'
import { LinkButton } from '@/components/LinkButton'
import { Badge } from '@/components/Badge'
import { Card, CardBody, CardHeader } from '@/components/Card'
import { Modal } from '@/components/Modal'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { LoadingState } from '@/components/LoadingState'
import { ErrorState } from '@/components/ErrorState'
import { usePermission } from '@/hooks/usePermission'
import { PERMISSIONS } from '@/constants/permissions'
import { PURCHASE_ORDER_STATUS_COLOR, purchaseOrderBadgeLabel } from '@/constants/labels'
import { formatCurrency, formatDateTime, formatNumber, formatQuantity } from '@/utils/format'
import { useUserNames } from '@/hooks/useUserNames'
import { IngredientLink, SupplierLink } from '@/components/DetailLink'
import { RescheduleModal } from './components/RescheduleModal'
import { SendToSupplierModal } from './components/SendToSupplierModal'
import { describeDueDate, isWaiting, orderTotal } from './components/orderFigures'
import { buildSupplierMessage } from './components/supplierMessage'
import type { PurchaseOrderItem } from '@/types/entities'
import { useIngredients, useSuppliers, useUnits } from '@/hooks/useMasterData'
import { useSaveAction } from '@/hooks/useSaveAction'

export function PurchaseOrderDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()

  const userNames = useUserNames()
  const canCreate = usePermission(PERMISSIONS.PURCHASING_CREATE)
  const canApprove = usePermission(PERMISSIONS.PURCHASING_APPROVE)
  const canReceive = usePermission(PERMISSIONS.PURCHASING_RECEIVE)

  const [isRejecting, setIsRejecting] = useState(false)
  const [rejectionReason, setRejectionReason] = useState('')
  const [isConfirmingSubmit, setIsConfirmingSubmit] = useState(false)
  const [isConfirmingApprove, setIsConfirmingApprove] = useState(false)
  const [isClosingShortage, setIsClosingShortage] = useState(false)
  const [isConfirmingCancel, setIsConfirmingCancel] = useState(false)
  const [isRescheduling, setIsRescheduling] = useState(false)
  const [isSending, setIsSending] = useState(false)

  const {
    data: purchaseOrder,
    isLoading,
    error: loadError,
    refetch,
  } = useQuery({
    queryKey: ['purchasing', id],
    queryFn: () => purchasingApi.get(id as string),
    enabled: Boolean(id),
  })
  const { rows: ingredients, byId: ingredientById, nameOf: ingredientName } = useIngredients()
  const { names: supplierMap } = useSuppliers()
  const { rows: units, byId: unitById, byCode: unitByCode } = useUnits()

  /** Display name of the unit a PO line was ordered in (ลัง, กก. ...), falling back to the stored code. */
  const lineUnitName = (item: PurchaseOrderItem) =>
    (item.unitId ? unitById.get(item.unitId)?.name : undefined) ?? unitByCode.get(item.unit)?.name ?? item.unit

  /** "= 12 ขวด" for a line ordered in a pack unit; null when it is already the base unit. */
  const lineConversion = (item: PurchaseOrderItem) => {
    const factor = item.conversionFactor ?? 1
    if (factor === 1) return null
    const baseUnitId = ingredientById.get(item.ingredientId)?.baseUnitId
    const baseName = baseUnitId ? unitById.get(baseUnitId)?.name : undefined
    return baseName ? `1 ${lineUnitName(item)} = ${formatNumber(factor)} ${baseName}` : null
  }

  const { run, isSaving: isMutating } = useSaveAction({
    action: (step: { call: () => Promise<unknown>; success: string; done?: () => void }) => step.call(),
    success: (_result, step) => step.success,
    changed: ['purchaseChanged'],
    onSuccess: (_result, step) => step.done?.(),
  })

  const handleSubmitOrder = async () => {
    if (!purchaseOrder) return
    await run({
      call: () => purchasingApi.submit(purchaseOrder._id),
      success: 'ส่งใบสั่งซื้อเพื่อขออนุมัติสำเร็จ',
      done: () => setIsConfirmingSubmit(false),
    })
  }

  const handleApprove = async () => {
    if (!purchaseOrder) return
    await run({
      call: () => purchasingApi.approve(purchaseOrder._id),
      success: 'อนุมัติใบสั่งซื้อสำเร็จ',
      done: () => setIsConfirmingApprove(false),
    })
  }

  const handleReject = async () => {
    if (!purchaseOrder || !rejectionReason.trim()) return
    await run({
      call: () => purchasingApi.reject(purchaseOrder._id, rejectionReason.trim()),
      success: 'ปฏิเสธใบสั่งซื้อสำเร็จ',
      done: () => {
        setIsRejecting(false)
        setRejectionReason('')
      },
    })
  }

  const handleCloseShortage = async () => {
    if (!purchaseOrder) return
    await run({
      call: () => purchasingApi.closeShortage(purchaseOrder._id),
      success: 'ปิดยอดส่วนที่ขาดแล้ว ใบสั่งซื้อเสร็จสมบูรณ์',
      done: () => setIsClosingShortage(false),
    })
  }

  const handleCancel = async () => {
    if (!purchaseOrder) return
    await run({
      call: () => purchasingApi.cancel(purchaseOrder._id),
      success: 'ยกเลิกใบสั่งซื้อสำเร็จ',
      done: () => setIsConfirmingCancel(false),
    })
  }

  if (isLoading) {
    return <LoadingState />
  }
  if (!purchaseOrder) {
    return (
      <ErrorState
        error={loadError}
        onRetry={() => void refetch()}
        itemLabel="ใบสั่งซื้อ"
        backTo={{ path: '/purchasing', label: 'กลับไปรายการใบสั่งซื้อ' }}
      />
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold text-text-primary">{purchaseOrder.code}</h1>
            <Badge color={PURCHASE_ORDER_STATUS_COLOR[purchaseOrder.status]}>{purchaseOrderBadgeLabel(purchaseOrder)}</Badge>
          </div>
          <p className="text-sm text-text-secondary">
            <SupplierLink id={purchaseOrder.supplierId}>{supplierMap.get(purchaseOrder.supplierId) ?? '-'}</SupplierLink> ·{' '}
            {describeDueDate(purchaseOrder)} · {formatCurrency(orderTotal(purchaseOrder))}
          </p>
          <p className="text-sm text-text-secondary">
            สั่งโดย {userNames.get(purchaseOrder.createdBy) ?? '-'} {formatDateTime(purchaseOrder.createdAt)}
            {purchaseOrder.approvedBy ? ` · อนุมัติโดย ${userNames.get(purchaseOrder.approvedBy) ?? '-'}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canCreate && purchaseOrder.status === 'DRAFT' ? <Button onClick={() => setIsConfirmingSubmit(true)}>ส่งขออนุมัติ</Button> : null}
          {canApprove && purchaseOrder.status === 'PENDING' ? <Button onClick={() => setIsConfirmingApprove(true)}>อนุมัติ</Button> : null}
          {canApprove && purchaseOrder.status === 'PENDING' ? (
            <Button variant="danger" onClick={() => setIsRejecting(true)}>
              ปฏิเสธ
            </Button>
          ) : null}
          {canCreate && isWaiting(purchaseOrder) ? (
            // The message needs every name, so wait for the lists.
            <Button variant="secondary" disabled={!ingredients || !units} onClick={() => setIsSending(true)}>
              ส่งให้ Supplier
            </Button>
          ) : null}
          {canReceive && isWaiting(purchaseOrder) ? (
            <LinkButton to={`/purchasing/${purchaseOrder._id}/receive`}>รับสินค้า</LinkButton>
          ) : null}
          {canReceive && purchaseOrder.status === 'PARTIALLY_RECEIVED' ? (
            <Button variant="secondary" onClick={() => setIsClosingShortage(true)}>
              ปิดยอดส่วนที่ขาด
            </Button>
          ) : null}
          {canCreate && !['RECEIVED', 'REJECTED', 'CANCELLED'].includes(purchaseOrder.status) ? (
            <Button variant="secondary" onClick={() => setIsRescheduling(true)}>
              {purchaseOrder.expectedOn ? 'เลื่อนวันนัดส่ง' : 'ตั้งวันนัดส่ง'}
            </Button>
          ) : null}
          {canCreate && ['DRAFT', 'PENDING'].includes(purchaseOrder.status) ? (
            <Button variant="danger" onClick={() => setIsConfirmingCancel(true)}>
              ยกเลิกใบสั่งซื้อ
            </Button>
          ) : null}
          <Button variant="ghost" onClick={() => navigate('/purchasing')}>
            กลับ
          </Button>
        </div>
      </div>

      {purchaseOrder.status === 'REJECTED' && purchaseOrder.rejectionReason ? (
        <Card>
          <CardBody className="text-sm text-danger">เหตุผลที่ปฏิเสธ: {purchaseOrder.rejectionReason}</CardBody>
        </Card>
      ) : null}

      {purchaseOrder.shortageClosedAt ? (
        <Card>
          <CardBody className="text-sm text-text-secondary">
            ปิดยอดส่วนที่ขาดเมื่อ {formatDateTime(purchaseOrder.shortageClosedAt)} ของที่ยังไม่ได้รับจะไม่ส่งเพิ่มแล้ว
          </CardBody>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <span className="font-medium text-text-primary">รายการวัตถุดิบ</span>
        </CardHeader>
        <CardBody className="sm:overflow-x-auto">
          <table className="table-stack w-full text-left text-sm sm:min-w-[720px]">
            <thead className="text-text-secondary">
              <tr>
                <th className="py-2 font-medium">วัตถุดิบ</th>
                <th className="py-2 font-medium">หน่วยที่สั่ง</th>
                <th className="py-2 font-medium">สั่งซื้อ</th>
                <th className="py-2 font-medium">รับแล้ว</th>
                <th className="py-2 font-medium">ราคาต่อหน่วยที่สั่ง</th>
                <th className="py-2 font-medium">มูลค่ารวม</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {purchaseOrder.items.map((item) => (
                <tr key={item.ingredientId}>
                  <td className="py-2" data-label="วัตถุดิบ">
                    <IngredientLink id={item.ingredientId}>{ingredientById.get(item.ingredientId)?.name ?? '-'}</IngredientLink>
                  </td>
                  <td className="py-2" data-label="หน่วยที่สั่ง">
                    <div className="flex flex-col">
                      <span>{lineUnitName(item)}</span>
                      {lineConversion(item) ? <span className="text-sm text-text-secondary">{lineConversion(item)}</span> : null}
                    </div>
                  </td>
                  <td className="py-2" data-label="สั่งซื้อ">
                    {formatQuantity(item.orderedQuantity, lineUnitName(item))}
                  </td>
                  <td className="py-2" data-label="รับแล้ว">
                    {formatQuantity(item.receivedQuantity, lineUnitName(item))}
                  </td>
                  <td className="py-2" data-label="ราคาต่อหน่วยที่สั่ง">
                    {formatCurrency(item.unitCost)}
                  </td>
                  <td className="py-2" data-label="มูลค่ารวม">
                    {formatCurrency(item.unitCost * item.orderedQuantity)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardBody>
      </Card>

      <ConfirmDialog
        isOpen={isConfirmingSubmit}
        title="ส่งใบสั่งซื้อเพื่อขออนุมัติ"
        message={`ส่งใบสั่งซื้อ ${purchaseOrder.code} เพื่อขออนุมัติ?`}
        confirmLabel="ส่งขออนุมัติ"
        isLoading={isMutating}
        onConfirm={() => void handleSubmitOrder()}
        onCancel={() => setIsConfirmingSubmit(false)}
      />

      <ConfirmDialog
        isOpen={isConfirmingApprove}
        title="อนุมัติใบสั่งซื้อ"
        message={`อนุมัติใบสั่งซื้อ ${purchaseOrder.code}?`}
        confirmLabel="อนุมัติ"
        isLoading={isMutating}
        onConfirm={() => void handleApprove()}
        onCancel={() => setIsConfirmingApprove(false)}
      />

      <ConfirmDialog
        isOpen={isClosingShortage}
        title="ปิดยอดส่วนที่ขาด"
        message={`ใบสั่งซื้อ ${purchaseOrder.code} จะเสร็จสมบูรณ์โดยไม่รับส่วนที่เหลือ และรับเพิ่มภายหลังไม่ได้ สต๊อกไม่เปลี่ยน`}
        confirmLabel="ปิดยอดส่วนที่ขาด"
        isLoading={isMutating}
        onConfirm={() => void handleCloseShortage()}
        onCancel={() => setIsClosingShortage(false)}
      />

      <ConfirmDialog
        isOpen={isConfirmingCancel}
        title="ยกเลิกใบสั่งซื้อ"
        message={`ยืนยันการยกเลิกใบสั่งซื้อ ${purchaseOrder.code}?`}
        confirmLabel="ยกเลิกใบสั่งซื้อ"
        danger
        isLoading={isMutating}
        onConfirm={() => void handleCancel()}
        onCancel={() => setIsConfirmingCancel(false)}
      />

      {isSending ? (
        <SendToSupplierModal
          order={purchaseOrder}
          supplierName={supplierMap.get(purchaseOrder.supplierId) ?? 'Supplier'}
          message={buildSupplierMessage(purchaseOrder, { ingredient: ingredientName, unit: lineUnitName })}
          onClose={() => setIsSending(false)}
        />
      ) : null}

      {isRescheduling ? <RescheduleModal order={purchaseOrder} onClose={() => setIsRescheduling(false)} /> : null}

      <Modal isOpen={isRejecting} onClose={() => setIsRejecting(false)} title="ปฏิเสธใบสั่งซื้อ">
        <div className="flex flex-col gap-4">
          <Input label="เหตุผลที่ปฏิเสธ" value={rejectionReason} onChange={(event) => setRejectionReason(event.target.value)} />
          <Button variant="danger" isLoading={isMutating} disabled={!rejectionReason.trim()} onClick={() => void handleReject()}>
            ยืนยันการปฏิเสธ
          </Button>
        </div>
      </Modal>
    </div>
  )
}
