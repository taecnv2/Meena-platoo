import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { inventoryApi } from '@/api/endpoints/inventory'
import { wasteApi } from '@/api/endpoints/waste'
import { getErrorMessage } from '@/api/errors'
import { Alert } from '@/components/Alert'
import { Button } from '@/components/Button'
import { Card, CardBody } from '@/components/Card'
import { ChipGroup } from '@/components/ChipGroup'
import { Input } from '@/components/Input'
import { PageHeader } from '@/components/PageHeader'
import { QuantityStepper } from '@/components/QuantityStepper'
import { SearchableSelect } from '@/components/SearchableSelect'
import { Select } from '@/components/Select'
import { useToast } from '@/components/Toast'
import { UnitSelect } from '@/components/UnitSelect'
import { WASTE_REASON_LABEL } from '@/constants/labels'
import { PERMISSIONS } from '@/constants/permissions'
import { useIngredientNames, useZones } from '@/hooks/useMasterData'
import { usePermission } from '@/hooks/usePermission'
import { useAccessibleZoneIds } from '@/hooks/useZoneAccess'
import { WASTE_REASONS, type WasteReason } from '@/types/entities'
import { formatCurrency } from '@/utils/format'
import { getUnitOptions } from '@/utils/units'
import { PhotoPicker } from './components/PhotoPicker'
import { invalidateAfter } from '@/api/invalidation'
import { useOnce } from '@/hooks/useOnce'

const REASON_OPTIONS = WASTE_REASONS.map((value) => ({ value, label: WASTE_REASON_LABEL[value] }))

/** Built for the phone in the kitchen: what, how much, why, a photo, send. */
export function ReportWastePage() {
  const once = useOnce()
  const toast = useToast()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const canSeeList = usePermission(PERMISSIONS.WASTE_READ)
  const canSeeStock = usePermission(PERMISSIONS.INVENTORY_READ)
  const accessibleZoneIds = useAccessibleZoneIds()
  const { rows: zones } = useZones()
  const { ingredients, units, byId, quantityOf } = useIngredientNames()

  const [zoneChoice, setZoneChoice] = useState<string | null>(null)
  const [ingredientId, setIngredientId] = useState('')
  const [quantity, setQuantity] = useState('')
  const [unitId, setUnitId] = useState('')
  const [reason, setReason] = useState<WasteReason | null>(null)
  const [photo, setPhoto] = useState<string | null>(null)
  const [remark, setRemark] = useState('')
  const [showErrors, setShowErrors] = useState(false)
  const [isSaving, setIsSaving] = useState(false)

  const ownZones = (zones ?? []).filter(
    (zone) => zone.status === 'ACTIVE' && (!accessibleZoneIds || accessibleZoneIds.includes(zone._id)),
  )
  const zoneId = zoneChoice ?? (ownZones.length === 1 ? ownZones[0]._id : '')
  const ingredient = byId.get(ingredientId)
  const { data: balances } = useQuery({
    queryKey: ['inventory', 'balances', zoneId],
    queryFn: () => inventoryApi.balances({ zoneId }),
    enabled: Boolean(zoneId) && canSeeStock,
  })
  const inZone = (balances ?? []).find((row) => row.ingredientId === ingredientId)?.quantity ?? 0
  const factor = getUnitOptions(ingredient, units).find((option) => option.unitId === unitId)?.factor ?? 1
  const baseQuantity = (Number(quantity) || 0) * factor
  const value = baseQuantity * (ingredient?.defaultCost ?? 0)
  const isTooMuch = Boolean(balances) && Boolean(ingredient) && baseQuantity > inZone + 1e-9

  const errors = {
    zone: zoneId ? undefined : 'กรุณาเลือกโซน',
    ingredient: ingredientId ? undefined : 'กรุณาเลือกของที่เสีย',
    quantity: Number(quantity) > 0 ? undefined : 'ใส่จำนวนที่มากกว่า 0',
    reason: reason ? undefined : 'กรุณาเลือกสาเหตุ',
  }
  const shown = (key: keyof typeof errors) => (showErrors ? errors[key] : undefined)

  const submit = once(async () => {
    setShowErrors(true)
    if (!reason || Object.values(errors).some(Boolean)) {
      return
    }
    setIsSaving(true)
    try {
      const waste = await wasteApi.create({
        zoneId,
        ingredientId,
        quantity: Number(quantity),
        unitId: unitId || undefined,
        reason,
        remark: remark.trim() || undefined,
        photo: photo ?? undefined,
      })
      await invalidateAfter(queryClient, 'wasteChanged')
      toast.show('success', `ส่ง ${waste.code} ให้ผู้จัดการแล้ว`)
      navigate(canSeeList ? '/waste' : '/home')
    } catch (error) {
      toast.show('error', getErrorMessage(error))
      setIsSaving(false)
    }
  })

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-4">
      <PageHeader title="แจ้งของเสีย" description={ownZones.length === 1 ? `โซน ${ownZones[0].name}` : undefined} />

      <Card className="relative z-10">
        <CardBody className="flex flex-col gap-4">
          {ownZones.length !== 1 ? (
            <Select
              id="waste-zone"
              label="โซน"
              placeholder="เลือกโซน"
              options={ownZones.map((zone) => ({ value: zone._id, label: zone.name }))}
              value={zoneId}
              error={shown('zone')}
              onChange={(event) => setZoneChoice(event.target.value)}
            />
          ) : null}
          <SearchableSelect
            id="waste-ingredient"
            label="ของอะไร"
            placeholder="พิมพ์ชื่อของ"
            options={(ingredients ?? [])
              .filter((row) => row.status === 'ACTIVE')
              .map((row) => ({ value: row._id, label: `${row.name} (${row.code})` }))}
            value={ingredientId}
            error={shown('ingredient')}
            onChange={(event) => {
              setIngredientId(event.target.value)
              // A new ingredient has different units: start again from its base unit.
              setUnitId(byId.get(event.target.value)?.baseUnitId ?? '')
            }}
          />
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-text-primary">เสียไปเท่าไร</span>
            <div className="flex flex-wrap items-start gap-3">
              <QuantityStepper label="จำนวนที่เสีย" value={quantity} isInvalid={Boolean(shown('quantity'))} onChange={setQuantity} />
              <div className="min-w-40 flex-1">
                <UnitSelect
                  id="waste-unit"
                  aria-label="หน่วย"
                  label=""
                  ingredient={ingredient}
                  units={units}
                  quantity={Number(quantity) || 0}
                  value={unitId}
                  onChange={(event) => setUnitId(event.target.value)}
                />
              </div>
            </div>
            {shown('quantity') ? <span className="text-sm text-danger">{errors.quantity}</span> : null}
            {ingredient && balances ? (
              <span className={isTooMuch ? 'text-sm font-medium text-amber-700' : 'text-sm text-text-secondary'}>
                ในระบบโซนนี้มี {quantityOf(ingredientId, inZone)}
                {isTooMuch ? ' น้อยกว่าที่แจ้ง ผู้จัดการจะอนุมัติไม่ได้จนกว่ายอดจะพอ' : ''}
              </span>
            ) : null}
          </div>
        </CardBody>
      </Card>

      <section className="flex flex-col gap-2 px-1">
        <h2 className="text-sm font-semibold text-text-primary">เพราะอะไร</h2>
        <ChipGroup label="สาเหตุ" options={REASON_OPTIONS} value={reason} onChange={setReason} />
        {shown('reason') ? <span className="text-sm text-danger">{errors.reason}</span> : null}
      </section>

      <section className="flex flex-col gap-2 px-1">
        <h2 className="text-sm font-semibold text-text-primary">ถ่ายรูป (ถ้ามี)</h2>
        <PhotoPicker value={photo} onChange={setPhoto} />
      </section>

      <div className="px-1">
        <Input label="หมายเหตุ (ถ้ามี)" value={remark} onChange={(event) => setRemark(event.target.value)} />
      </div>

      {baseQuantity > 0 && ingredient ? (
        <Alert tone="warning" title={value > 0 ? `มูลค่า ${formatCurrency(value)}` : 'ยังไม่มีราคาของรายการนี้'}>
          <p>สต๊อกลดเมื่อผู้จัดการอนุมัติ</p>
        </Alert>
      ) : null}

      <div className="glass-strong sticky bottom-0 z-20 rounded-2xl p-3">
        <Button className="w-full" size="lg" isLoading={isSaving} onClick={() => void submit()}>
          ส่งให้ผู้จัดการ
        </Button>
      </div>
    </div>
  )
}
