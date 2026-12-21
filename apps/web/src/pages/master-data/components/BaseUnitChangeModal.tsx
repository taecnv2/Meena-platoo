import { useRef, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ArrowLeftRight } from 'lucide-react'
import { inventoryApi, type BaseUnitChangeFields } from '@/api/endpoints/inventory'
import { getErrorMessage } from '@/api/errors'
import { Button } from '@/components/Button'
import { Input } from '@/components/Input'
import { Modal } from '@/components/Modal'
import { Select } from '@/components/Select'
import { useToast } from '@/components/Toast'
import { formatCurrency, formatNumber } from '@/utils/format'
import type { Ingredient, Unit } from '@/types/entities'

interface BaseUnitChangeModalProps {
  ingredient: Ingredient | null
  units: Unit[]
  onClose: () => void
  onChanged: () => Promise<void> | void
}

/**
 * Changes an ingredient's base unit (e.g. ลัง -> ขวด). The API converts stock in every zone,
 * pack sizes, cost and min/max in one go; this shows its dry-run preview before confirming.
 * The amount is typed as "1 big = n small" in either direction so nobody has to type 0.0833.
 */
export function BaseUnitChangeModal({ ingredient, units, onClose, onChanged }: BaseUnitChangeModalProps) {
  const toast = useToast()
  const [newUnitId, setNewUnitId] = useState('')
  const [amountText, setAmountText] = useState('')
  // false: "1 <current> = n <new>"; true: "1 <new> = n <current>".
  const [reversed, setReversed] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const latestUnitId = useRef('')

  const unitById = new Map(units.map((unit) => [unit._id, unit]))
  const currentUnit = ingredient ? unitById.get(ingredient.baseUnitId) : undefined
  const newUnit = unitById.get(newUnitId)
  const amount = Number(amountText)
  const factor = amountText.trim() !== '' && amount > 0 ? (reversed ? 1 / amount : amount) : null

  const preview = useQuery({
    queryKey: ['base-unit-change', ingredient?._id, newUnitId, factor],
    queryFn: () =>
      inventoryApi.changeBaseUnit({
        ingredientId: ingredient!._id,
        newBaseUnitId: newUnitId,
        factor: factor ?? undefined,
        dryRun: true,
      }),
    enabled: Boolean(ingredient && newUnitId),
    placeholderData: keepPreviousData,
    retry: false,
  })

  const close = () => {
    setNewUnitId('')
    setAmountText('')
    setReversed(false)
    latestUnitId.current = ''
    onClose()
  }

  const selectUnit = async (unitId: string) => {
    setNewUnitId(unitId)
    setAmountText('')
    setReversed(false)
    latestUnitId.current = unitId
    if (!ingredient || !unitId) {
      return
    }
    try {
      const plan = await inventoryApi.changeBaseUnit({ ingredientId: ingredient._id, newBaseUnitId: unitId, dryRun: true })
      if (latestUnitId.current !== unitId || plan.suggestedFactor === null) {
        return
      }
      // Prefill the known pack size the readable way round: 1 ลัง = 12 ขวด, never 1 ขวด = 0.0833 ลัง.
      if (plan.suggestedFactor >= 1) {
        setAmountText(String(round(plan.suggestedFactor)))
      } else {
        setReversed(true)
        setAmountText(String(round(1 / plan.suggestedFactor)))
      }
    } catch {
      // The preview query below shows the error.
    }
  }

  const confirm = async () => {
    if (!ingredient || !newUnitId || factor === null) {
      return
    }
    setIsSubmitting(true)
    try {
      await inventoryApi.changeBaseUnit({ ingredientId: ingredient._id, newBaseUnitId: newUnitId, factor })
      toast.show('success', `เปลี่ยนหน่วยหลักเป็น ${newUnit?.name ?? ''} และแปลงสต๊อกเรียบร้อย`)
      await onChanged()
      close()
    } catch (error) {
      toast.show('error', getErrorMessage(error))
    } finally {
      setIsSubmitting(false)
    }
  }

  const plan = preview.data && preview.data.toUnit.id === newUnitId ? preview.data : undefined
  const blockers = plan?.blockers ?? []
  const canConfirm = Boolean(plan && factor !== null && plan.factor !== null && blockers.length === 0 && !preview.isFetching)
  const unitOptions = units
    .filter((unit) => unit.status === 'ACTIVE' && unit._id !== ingredient?.baseUnitId)
    .map((unit) => ({ value: unit._id, label: unit.name }))
  const fromName = currentUnit?.name ?? 'หน่วยเดิม'
  const toName = newUnit?.name ?? 'หน่วยใหม่'

  return (
    <Modal
      isOpen={ingredient !== null}
      onClose={close}
      title={`เปลี่ยนหน่วยหลัก: ${ingredient?.name ?? ''}`}
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            ยกเลิก
          </Button>
          <Button onClick={() => void confirm()} disabled={!canConfirm} isLoading={isSubmitting}>
            ยืนยันเปลี่ยนหน่วยหลัก
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-text-secondary">
          หน่วยหลักปัจจุบัน: <span className="font-medium text-text-primary">{fromName}</span> ระบบจะแปลงสต๊อกทุก Zone, หน่วยแพ็ค,
          ต้นทุน และสต๊อกขั้นต่ำ/สูงสุด ให้เป็นหน่วยใหม่พร้อมกัน
        </p>

        <Select
          label="หน่วยหลักใหม่"
          id="base-unit-change-unit"
          placeholder="เลือกหน่วย"
          options={unitOptions}
          value={newUnitId}
          onChange={(event) => void selectUnit(event.target.value)}
        />

        {newUnitId ? (
          <div className="flex items-end gap-2">
            <span className="pb-3 text-sm text-text-primary">1 {reversed ? toName : fromName} =</span>
            <div className="w-28">
              <Input
                label="จำนวน"
                id="base-unit-change-amount"
                type="number"
                step="any"
                min="0"
                inputMode="decimal"
                value={amountText}
                onChange={(event) => setAmountText(event.target.value)}
              />
            </div>
            <span className="pb-3 text-sm text-text-primary">{reversed ? fromName : toName}</span>
            <Button type="button" variant="ghost" size="sm" className="mb-1" onClick={() => setReversed((value) => !value)} aria-label="สลับด้าน">
              <ArrowLeftRight className="size-4" /> สลับ
            </Button>
          </div>
        ) : null}

        {preview.isError && !plan ? <p className="text-sm text-danger">{getErrorMessage(preview.error)}</p> : null}

        {plan && plan.factor !== null && factor !== null ? (
          <div className="flex flex-col gap-3 rounded-lg border border-border p-3 text-sm">
            <div>
              <p className="mb-1 font-medium text-text-primary">สต๊อกคงเหลือ</p>
              {plan.zones.length === 0 ? (
                <p className="text-text-secondary">ยังไม่มีสต๊อกในทุก Zone</p>
              ) : (
                <table className="w-full">
                  <thead>
                    <tr className="text-left text-text-secondary">
                      <th className="py-1 font-normal">Zone</th>
                      <th className="py-1 text-right font-normal">ก่อน</th>
                      <th className="py-1 text-right font-normal">หลัง</th>
                    </tr>
                  </thead>
                  <tbody>
                    {plan.zones.map((zone) => (
                      <tr key={zone.zoneId} className="border-t border-border">
                        <td className="py-1">{zone.zoneName}</td>
                        <td className="py-1 text-right">
                          {formatNumber(zone.before)} {fromName}
                        </td>
                        <td className="py-1 text-right font-medium">
                          {zone.after === null ? '-' : formatNumber(zone.after)} {toName}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            {plan.after ? <FieldChanges before={plan.before} after={plan.after} fromName={fromName} toName={toName} unitById={unitById} /> : null}
            <p className="text-xs text-text-secondary">ประวัติการเคลื่อนไหวก่อนวันนี้ยังแสดงตัวเลขตามหน่วยเดิม</p>
          </div>
        ) : null}

        {blockers.length > 0 ? (
          <ul className="flex list-disc flex-col gap-1 rounded-lg bg-danger-light p-3 pl-7 text-sm text-danger">
            {blockers.map((blocker) => (
              <li key={blocker.message}>{blocker.message}</li>
            ))}
          </ul>
        ) : null}
      </div>
    </Modal>
  )
}

function FieldChanges({
  before,
  after,
  fromName,
  toName,
  unitById,
}: {
  before: BaseUnitChangeFields
  after: BaseUnitChangeFields
  fromName: string
  toName: string
  unitById: Map<string, Unit>
}) {
  const packs = after.unitConversions
    .map((conversion) => {
      const unit = unitById.get(conversion.unitId)
      return unit ? `1 ${unit.name} = ${formatNumber(conversion.factor)} ${toName}` : null
    })
    .filter(Boolean)
    .join(', ')
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
      <dt className="text-text-secondary">ต้นทุน</dt>
      <dd>
        {formatCurrency(before.defaultCost)}/{fromName} → <span className="font-medium">{formatCurrency(after.defaultCost)}/{toName}</span>
      </dd>
      <dt className="text-text-secondary">ขั้นต่ำ / สูงสุด</dt>
      <dd>
        {formatNumber(before.minimumStock)} / {formatNumber(before.maximumStock)} {fromName} →{' '}
        <span className="font-medium">
          {formatNumber(after.minimumStock)} / {formatNumber(after.maximumStock)} {toName}
        </span>
      </dd>
      <dt className="text-text-secondary">หน่วยแพ็ค</dt>
      <dd className="font-medium">{packs || '-'}</dd>
    </dl>
  )
}

function round(value: number): number {
  return Math.round(value * 10000) / 10000
}
