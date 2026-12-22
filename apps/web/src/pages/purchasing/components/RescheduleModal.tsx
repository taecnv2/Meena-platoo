import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { purchasingApi } from '@/api/endpoints/purchasing'
import { getErrorMessage } from '@/api/errors'
import { Button } from '@/components/Button'
import { Input } from '@/components/Input'
import { Modal } from '@/components/Modal'
import { useToast } from '@/components/Toast'
import type { PurchaseOrder } from '@/types/entities'
import { formatCalendarDate, today } from '@/utils/calendarDate'

/** Mount it only while it is open, so every opening starts from the order's current date. */
export function RescheduleModal({ order, onClose }: { order: PurchaseOrder; onClose: () => void }) {
  const toast = useToast()
  const queryClient = useQueryClient()
  const current = order.expectedOn ?? ''
  const [expectedOn, setExpectedOn] = useState(current >= today() ? current : '')
  const [reason, setReason] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const isPast = Boolean(expectedOn) && expectedOn < today()

  const save = async () => {
    setIsSaving(true)
    try {
      await purchasingApi.reschedule(order._id, { expectedOn, reason: reason.trim() || undefined })
      await Promise.all(['purchasing', 'dashboard'].map((key) => queryClient.invalidateQueries({ queryKey: [key] })))
      toast.show('success', `นัดส่ง ${order.code} เป็น ${formatCalendarDate(expectedOn)} แล้ว`)
      onClose()
    } catch (error) {
      toast.show('error', getErrorMessage(error))
      setIsSaving(false)
    }
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={current ? `เลื่อนวันนัดส่ง ${order.code}` : `ตั้งวันนัดส่ง ${order.code}`}
      isDirty={Boolean(reason) || (Boolean(expectedOn) && expectedOn !== current)}
      footer={
        <Button isLoading={isSaving} disabled={!expectedOn || isPast || expectedOn === current} onClick={() => void save()}>
          บันทึกวันนัดส่ง
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        {current ? <p className="text-sm text-text-secondary">เดิมนัดไว้ {formatCalendarDate(current)}</p> : null}
        <Input
          label="วันนัดส่งใหม่"
          type="date"
          min={today()}
          value={expectedOn}
          error={isPast ? 'เลือกวันนี้หรือวันหลังจากนี้' : undefined}
          onChange={(event) => setExpectedOn(event.target.value)}
        />
        <Input
          label="เหตุผล (ถ้ามี)"
          placeholder="เช่น ฝนตก เรือไม่ออก"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </div>
    </Modal>
  )
}
