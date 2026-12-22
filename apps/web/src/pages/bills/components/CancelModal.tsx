import { useState } from 'react'
import { Button } from '@/components/Button'
import { Input } from '@/components/Input'
import { Modal } from '@/components/Modal'
import { useSaveAction } from '@/hooks/useSaveAction'

export interface Cancellation {
  title: string
  message: string
  success: string
  save: (reason: string) => Promise<unknown>
}

/** Undoing a bill, payment or credit note always asks why; the record is kept. */
export function CancelModal({ cancellation, onClose }: { cancellation: Cancellation; onClose: () => void }) {
  const [reason, setReason] = useState('')
  const { run, isSaving } = useSaveAction({
    action: () => cancellation.save(reason.trim()),
    success: cancellation.success,
    changed: ['billsChanged'],
    onSuccess: onClose,
  })
  return (
    <Modal
      isOpen
      onClose={onClose}
      title={cancellation.title}
      footer={
        <Button variant="danger" isLoading={isSaving} disabled={!reason.trim()} onClick={() => void run()}>
          ยืนยันการยกเลิก
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-text-secondary">{cancellation.message}</p>
        <Input label="เหตุผล" value={reason} maxLength={300} onChange={(event) => setReason(event.target.value)} />
      </div>
    </Modal>
  )
}
