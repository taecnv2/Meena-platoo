import { useId, useState } from 'react'
import { Copy, FileDown, Share2 } from 'lucide-react'
import { getErrorMessage } from '@/api/errors'
import { purchasingApi } from '@/api/endpoints/purchasing'
import { Button } from '@/components/Button'
import { Modal } from '@/components/Modal'
import { useToast } from '@/components/Toast'
import type { PurchaseOrder } from '@/types/entities'

interface SendToSupplierModalProps {
  order: PurchaseOrder
  supplierName: string
  /** What the text starts as; it can be edited before copying. */
  message: string
  onClose: () => void
}

/** Hands the order over for the user to send themselves: nothing is sent from the system. */
export function SendToSupplierModal({ order, supplierName, message, onClose }: SendToSupplierModalProps) {
  const toast = useToast()
  const textId = useId()
  const [text, setText] = useState(message)
  const [isDownloading, setIsDownloading] = useState(false)
  const canShare = typeof navigator.share === 'function'

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      toast.show('success', 'คัดลอกแล้ว นำไปวางในแชทของ Supplier ได้เลย')
    } catch {
      toast.show('error', 'คัดลอกไม่ได้ กรุณาเลือกข้อความแล้วคัดลอกเอง')
    }
  }

  const share = async () => {
    try {
      await navigator.share({ text })
    } catch (error) {
      // Closing the phone's share sheet is not a failure.
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        toast.show('error', 'แชร์ไม่ได้ กรุณาใช้คัดลอกข้อความแทน')
      }
    }
  }

  const download = async () => {
    setIsDownloading(true)
    try {
      await purchasingApi.downloadDocument(order._id)
    } catch (error) {
      toast.show('error', getErrorMessage(error))
    } finally {
      setIsDownloading(false)
    }
  }

  return (
    <Modal isOpen onClose={onClose} title={`ส่งให้ ${supplierName}`}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={textId} className="text-sm font-medium text-text-primary">
            ข้อความสำหรับส่งในแชท (แก้ไขได้)
          </label>
          <textarea
            id={textId}
            rows={11}
            value={text}
            onChange={(event) => setText(event.target.value)}
            className="w-full rounded-xl border border-border bg-white px-3 py-2 text-base text-text-primary focus:border-primary focus:outline-none sm:text-sm"
          />
          <p className="text-sm text-text-secondary">ข้อความไม่มีราคา ส่วน PDF มีราคาและยอดรวม</p>
          {order.remark ? (
            <p className="text-sm text-text-secondary">หมายเหตุในใบนี้ไม่ได้ส่งไปด้วย: {order.remark}</p>
          ) : null}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <Button data-autofocus disabled={!text.trim()} onClick={() => void copy()}>
            <Copy className="size-4" />
            คัดลอกข้อความ
          </Button>
          {canShare ? (
            <Button variant="secondary" disabled={!text.trim()} onClick={() => void share()}>
              <Share2 className="size-4" />
              แชร์ข้อความ
            </Button>
          ) : null}
          <Button variant="secondary" isLoading={isDownloading} onClick={() => void download()}>
            {isDownloading ? null : <FileDown className="size-4" />}
            ดาวน์โหลด PDF
          </Button>
        </div>
      </div>
    </Modal>
  )
}
