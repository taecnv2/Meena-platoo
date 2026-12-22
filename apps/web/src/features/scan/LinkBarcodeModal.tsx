import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { barcodesApi, type IngredientBarcode } from '@/api/endpoints/barcodes'
import { getErrorMessage } from '@/api/errors'
import { Alert } from '@/components/Alert'
import { Button } from '@/components/Button'
import { ChipGroup } from '@/components/ChipGroup'
import { Modal } from '@/components/Modal'
import { SearchableSelect } from '@/components/SearchableSelect'
import { formatFactor } from '@/utils/format'
import { getUnitOptions } from '@/utils/units'
import type { Ingredient, Unit } from '@/types/entities'
import { invalidateAfter } from '@/api/invalidation'

interface LinkBarcodeModalProps {
  code: string
  ingredients: Ingredient[]
  units: Unit[]
  onClose: () => void
  onLinked: (barcode: IngredientBarcode) => void
}

/** Asked once per product: what is it, and is the barcode on the bottle or on the case? */
export function LinkBarcodeModal({ code, ingredients, units, onClose, onLinked }: LinkBarcodeModalProps) {
  const queryClient = useQueryClient()
  const [ingredientId, setIngredientId] = useState('')
  const [unitId, setUnitId] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const options = getUnitOptions(
    ingredients.find((row) => row._id === ingredientId),
    units,
  )
  const base = options[0]
  const unit = options.find((option) => option.unitId === unitId)

  const save = async () => {
    setIsSaving(true)
    setError(null)
    try {
      const barcode = await barcodesApi.create({ code, ingredientId, unitId })
      await invalidateAfter(queryClient, 'barcodesChanged')
      onLinked(barcode)
    } catch (saveError) {
      setError(getErrorMessage(saveError))
      setIsSaving(false)
    }
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="จับคู่บาร์โค้ด"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            ข้าม
          </Button>
          <Button onClick={() => void save()} isLoading={isSaving} disabled={!unit}>
            บันทึกและเพิ่มในรายการ
          </Button>
        </>
      }
    >
      {/* Tall enough for the ingredient list to open inside the dialog. */}
      <div className="flex min-h-96 flex-col gap-4">
        <Alert tone="warning" title={`ยังไม่รู้จักบาร์โค้ด ${code}`}>
          <p>จับคู่ครั้งเดียว ครั้งต่อไปสแกนแล้วขึ้นเลย</p>
        </Alert>
        <SearchableSelect
          id="barcode-ingredient"
          label="เป็นวัตถุดิบอะไร"
          options={ingredients.filter((row) => row.status === 'ACTIVE').map((row) => ({ value: row._id, label: `${row.name} (${row.code})` }))}
          value={ingredientId}
          onChange={(event) => {
            setIngredientId(event.target.value)
            setUnitId(ingredients.find((row) => row._id === event.target.value)?.baseUnitId ?? '')
          }}
        />
        {options.length > 1 ? (
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium text-text-primary">บาร์โค้ดนี้ติดอยู่บน</span>
            <ChipGroup
              label="บาร์โค้ดนี้ติดอยู่บน"
              options={options.map((option) => ({
                value: option.unitId,
                label: option.isBase ? `${option.name}เดี่ยว` : `${option.name} (${formatFactor(option.factor)} ${base.name})`,
              }))}
              value={unitId}
              onChange={setUnitId}
            />
          </div>
        ) : null}
        {unit ? (
          <p className="rounded-xl bg-primary-light px-4 py-3 text-sm font-semibold text-text-primary">
            สแกน 1 ครั้ง = {formatFactor(unit.factor)} {base.name}
          </p>
        ) : null}
        {error ? (
          <Alert tone="danger">
            <p>{error}</p>
          </Alert>
        ) : null}
      </div>
    </Modal>
  )
}
