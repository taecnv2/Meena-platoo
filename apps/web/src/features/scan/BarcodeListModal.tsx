import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Trash2 } from 'lucide-react'
import { barcodesApi, type IngredientBarcode } from '@/api/endpoints/barcodes'
import { getErrorMessage } from '@/api/errors'
import { Button } from '@/components/Button'
import { Input } from '@/components/Input'
import { Modal } from '@/components/Modal'
import { useToast } from '@/components/Toast'
import { invalidateAfter } from '@/api/invalidation'

interface BarcodeListModalProps {
  barcodes: IngredientBarcode[]
  /** Names the product and what one scan counts. */
  describe: (barcode: IngredientBarcode) => { name: string; unit: string }
  onClose: () => void
}

const MAX_SHOWN = 50

export function BarcodeListModal({ barcodes, describe, onClose }: BarcodeListModalProps) {
  const toast = useToast()
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [confirmingId, setConfirmingId] = useState<string | null>(null)
  const [isRemoving, setIsRemoving] = useState(false)
  const keyword = search.trim().toLowerCase()
  const matches = barcodes
    .map((barcode) => ({ ...barcode, ...describe(barcode) }))
    .filter((row) => !keyword || row.name.toLowerCase().includes(keyword) || row.code.toLowerCase().includes(keyword))

  const remove = async (id: string) => {
    setIsRemoving(true)
    try {
      await barcodesApi.remove(id)
      await invalidateAfter(queryClient, 'barcodesChanged')
      setConfirmingId(null)
    } catch (error) {
      toast.show('error', getErrorMessage(error))
    } finally {
      setIsRemoving(false)
    }
  }

  return (
    <Modal isOpen onClose={onClose} title="บาร์โค้ดที่จับคู่ไว้">
      <div className="flex flex-col gap-3">
        <Input
          id="barcode-search"
          aria-label="ค้นหาบาร์โค้ด"
          type="search"
          placeholder="ชื่อวัตถุดิบหรือเลขบาร์โค้ด"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        {matches.length === 0 ? (
          <p className="py-6 text-center text-sm text-text-secondary">{keyword ? 'ไม่พบบาร์โค้ดที่ค้นหา' : 'ยังไม่ได้จับคู่บาร์โค้ด'}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-slate-200/70">
            {matches.slice(0, MAX_SHOWN).map((row) => (
              <li key={row._id} className="flex items-center justify-between gap-3 py-2">
                <span className="flex min-w-0 flex-col">
                  <span className="font-semibold text-text-primary">{row.name}</span>
                  <span className="num text-sm text-text-secondary">
                    {row.code} · {row.unit}
                  </span>
                </span>
                {confirmingId === row._id ? (
                  <span className="flex shrink-0 gap-2">
                    <Button size="sm" variant="secondary" onClick={() => setConfirmingId(null)}>
                      ไม่ลบ
                    </Button>
                    <Button size="sm" variant="danger" isLoading={isRemoving} onClick={() => void remove(row._id)}>
                      ลบ
                    </Button>
                  </span>
                ) : (
                  <button
                    type="button"
                    aria-label={`ลบบาร์โค้ดของ ${row.name}`}
                    className="flex size-11 shrink-0 items-center justify-center rounded-xl text-danger hover:bg-danger-light"
                    onClick={() => setConfirmingId(row._id)}
                  >
                    <Trash2 className="size-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {matches.length > MAX_SHOWN ? (
          <p className="text-xs text-text-secondary">แสดง {MAX_SHOWN} จาก {matches.length} รายการ พิมพ์ค้นหาเพื่อให้แคบลง</p>
        ) : null}
      </div>
    </Modal>
  )
}
