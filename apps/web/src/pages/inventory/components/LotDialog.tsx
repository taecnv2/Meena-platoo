import { useState } from 'react'
import { inventoryApi } from '@/api/endpoints/inventory'
import { wasteApi } from '@/api/endpoints/waste'
import { getErrorMessage } from '@/api/errors'
import { Button } from '@/components/Button'
import { Input } from '@/components/Input'
import { Modal } from '@/components/Modal'
import { useToast } from '@/components/Toast'
import type { ExpiryLot, UndatedStock } from '@/types/entities'
import { addDays, daysBetween } from '@/utils/calendarDate'
import { formatNumber, formatQuantity } from '@/utils/format'
import { useOnce } from '@/hooks/useOnce'

export type Dialog = { kind: 'date'; lot: ExpiryLot } | { kind: 'waste'; lot: ExpiryLot } | { kind: 'undated'; stock: UndatedStock }

const TITLES = { date: 'แก้วันหมดอายุ', waste: 'แจ้งเป็นของเสีย', undated: 'ใส่วันหมดอายุ' } as const

interface LotDialogProps {
  dialog: Dialog
  today: string
  name: string
  unitName: string
  shelfLifeDays: number | null
  onClose: () => void
  onSaved: () => void
}

/** The three things one can do to a line: correct its date, throw it away, or date undated stock. */
export function LotDialog({ dialog, today, name, unitName, shelfLifeDays, onClose, onSaved }: LotDialogProps) {
  const once = useOnce()
  const toast = useToast()
  const available = dialog.kind === 'undated' ? dialog.stock.quantity : dialog.lot.quantity
  const initialDate = dialog.kind === 'undated' ? (shelfLifeDays ? addDays(today, shelfLifeDays) : '') : dialog.lot.expiresOn
  const [date, setDate] = useState(initialDate)
  const [quantity, setQuantity] = useState(String(available))
  const [note, setNote] = useState('')
  const [isSaving, setIsSaving] = useState(false)

  const amount = Number(quantity)
  const quantityError = amount > available ? `มี ${formatQuantity(available, unitName)}` : amount > 0 ? undefined : 'ใส่จำนวนที่มากกว่า 0'
  const canSave =
    dialog.kind === 'date'
      ? Boolean(date && note.trim() && date !== initialDate)
      : !quantityError && (dialog.kind === 'waste' || Boolean(date))

  const save = once(async () => {
    setIsSaving(true)
    try {
      if (dialog.kind === 'date') {
        await inventoryApi.setLotExpiry(dialog.lot.id, { expiresOn: date, reason: note.trim() })
        toast.show('success', `แก้วันหมดอายุของ ${name} แล้ว`)
      } else if (dialog.kind === 'undated') {
        const { ingredientId, zoneId } = dialog.stock
        await inventoryApi.dateStock({ ingredientId, zoneId, quantity: amount, expiresOn: date })
        toast.show('success', `ใส่วันหมดอายุให้ ${name} แล้ว`)
      } else {
        const { lot } = dialog
        const waste = await wasteApi.create({
          ingredientId: lot.ingredientId,
          zoneId: lot.zoneId,
          quantity: amount,
          reason: lot.status === 'EXPIRED' ? 'EXPIRED' : 'SPOILED',
          stockLotId: lot.id,
          remark: note.trim() || undefined,
        })
        toast.show('success', `แจ้งของเสีย ${waste.code} แล้ว รออนุมัติ`)
      }
      onSaved()
    } catch (error) {
      toast.show('error', getErrorMessage(error))
      setIsSaving(false)
    }
  })

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={`${TITLES[dialog.kind]}: ${name}`}
      isDirty={date !== initialDate || note !== '' || quantity !== String(available)}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isSaving}>
            ยกเลิก
          </Button>
          <Button
            variant={dialog.kind === 'waste' ? 'danger' : 'primary'}
            onClick={() => void save()}
            isLoading={isSaving}
            disabled={!canSave}
          >
            {dialog.kind === 'waste' ? 'แจ้งเป็นของเสีย' : 'บันทึก'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {dialog.kind !== 'date' ? (
          <Input
            id="lot-quantity"
            label={`จำนวน (${unitName})`}
            type="number"
            min="0"
            step="any"
            value={quantity}
            error={quantityError}
            onChange={(event) => setQuantity(event.target.value)}
          />
        ) : null}
        {dialog.kind !== 'waste' ? (
          <Input
            id="lot-date"
            label="วันหมดอายุ"
            type="date"
            value={date}
            hint={date && date < today ? `หมดอายุไปแล้ว ${formatNumber(daysBetween(date, today))} วัน จะจ่ายของนี้ไม่ได้` : undefined}
            onChange={(event) => setDate(event.target.value)}
          />
        ) : null}
        {dialog.kind !== 'undated' ? (
          <Input
            id="lot-note"
            label={dialog.kind === 'date' ? 'เหตุผลที่แก้' : 'หมายเหตุ (ถ้ามี)'}
            placeholder={dialog.kind === 'date' ? 'เช่น ใส่วันผิดตอนรับของ' : undefined}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        ) : null}
        {dialog.kind === 'waste' ? <p className="text-sm text-text-secondary">สต๊อกจะลดเมื่อผู้จัดการอนุมัติ</p> : null}
      </div>
    </Modal>
  )
}
