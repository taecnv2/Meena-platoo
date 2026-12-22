import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocation, useNavigate } from 'react-router-dom'
import { BookmarkPlus, History, ListChecks, Trash2, X } from 'lucide-react'
import { requisitionsApi } from '@/api/endpoints/requisitions'
import { ingredientsApi } from '@/api/endpoints/ingredients'
import { unitsApi } from '@/api/endpoints/units'
import { zonesApi } from '@/api/endpoints/zones'
import { getErrorMessage } from '@/api/errors'
import { Button } from '@/components/Button'
import { Card, CardBody } from '@/components/Card'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { IngredientAdder } from '@/components/IngredientAdder'
import { Input } from '@/components/Input'
import { Modal } from '@/components/Modal'
import { PageHeader } from '@/components/PageHeader'
import { QuantityStepper } from '@/components/QuantityStepper'
import { Select } from '@/components/Select'
import { UnitSelect } from '@/components/UnitSelect'
import { useToast } from '@/components/Toast'
import { useAccessibleZoneIds } from '@/hooks/useZoneAccess'
import { usePermission } from '@/hooks/usePermission'
import { PERMISSIONS } from '@/constants/permissions'
import { WAREHOUSE_ZONE_CODE } from '@/constants/zones'
import { formatDateTime, formatNumber, formatQuantity } from '@/utils/format'
import { getUnitOptions } from '@/utils/units'
import { getBaseUnitName } from '@/pages/inventory/components/inventoryFormat'
import type { RequisitionTemplate } from '@/types/entities'

interface RequestLine {
  ingredientId: string
  unitId: string
  quantity: string
}

/** Sent along by pages that know what is needed (the home page's low-stock list). */
export interface RequisitionPrefill {
  toZoneId?: string
  /** Quantities in the base unit; left out = to be filled in. */
  items: Array<{ ingredientId: string; quantity?: number | null }>
}

const LAST_ZONE_KEY = 'meena.requisition.toZoneId'

function readLastZone(): string | null {
  try {
    return localStorage.getItem(LAST_ZONE_KEY)
  } catch {
    return null
  }
}

export function CreateRequisitionPage() {
  const toast = useToast()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const accessibleZoneIds = useAccessibleZoneIds()
  const canRead = usePermission(PERMISSIONS.REQUISITION_READ)

  const prefill = useLocation().state as RequisitionPrefill | null
  const [toZoneChoice, setToZoneChoice] = useState<string | null>(prefill?.toZoneId ?? null)
  const [fromZoneChoice, setFromZoneChoice] = useState<string | null>(null)
  const [lines, setLines] = useState<RequestLine[]>(() =>
    (prefill?.items ?? []).map(({ ingredientId, quantity }) => ({ ingredientId, unitId: '', quantity: quantity ? String(quantity) : '' })),
  )
  const [showErrors, setShowErrors] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [setName, setSetName] = useState<string | null>(null)
  const [removing, setRemoving] = useState<RequisitionTemplate | null>(null)
  const [isSavingSet, setIsSavingSet] = useState(false)

  const { data: zones } = useQuery({ queryKey: ['zones'], queryFn: zonesApi.list })
  const { data: ingredients } = useQuery({ queryKey: ['ingredients'], queryFn: ingredientsApi.list })
  const { data: units } = useQuery({ queryKey: ['units'], queryFn: unitsApi.list })
  const { data: templates } = useQuery({ queryKey: ['requisitions', 'templates'], queryFn: requisitionsApi.templates })
  const { data: previous } = useQuery({
    queryKey: ['requisitions', 'home'],
    queryFn: () => requisitionsApi.list(),
    enabled: canRead,
  })

  const ingredientById = useMemo(() => new Map((ingredients ?? []).map((i) => [i._id, i])), [ingredients])
  const zoneName = (id: string) => (zones ?? []).find((zone) => zone._id === id)?.name ?? 'คลัง'
  const accessibleZones = (zones ?? []).filter((z) => !accessibleZoneIds || accessibleZoneIds.includes(z._id))
  const warehouseZone = (zones ?? []).find((z) => z.code === WAREHOUSE_ZONE_CODE)
  // Stock can be drawn from the WAREHOUSE or any zone that receives goods directly (e.g. the cold room).
  const sourceZones = (zones ?? []).filter((z) => z.status === 'ACTIVE' && (z.code === WAREHOUSE_ZONE_CODE || z.allowReceiving))
  const requestingZones = accessibleZones.filter((zone) => zone.status === 'ACTIVE' && zone._id !== warehouseZone?._id)

  // "โซนของคุณ" starts as the user's only zone, else the zone they requested for last time.
  const lastZoneId = useMemo(readLastZone, [])
  const defaultToZone = requestingZones.length === 1 ? requestingZones[0] : requestingZones.find((zone) => zone._id === lastZoneId)
  const toZoneId = toZoneChoice ?? defaultToZone?._id ?? ''
  const fromZoneId = fromZoneChoice ?? warehouseZone?._id ?? ''

  const { data: sourceStock } = useQuery({
    queryKey: ['requisitions', 'source-stock', fromZoneId],
    queryFn: () => requisitionsApi.sourceStock(fromZoneId),
    enabled: Boolean(fromZoneId),
  })
  const stockById = useMemo(() => new Map((sourceStock ?? []).map((row) => [row.ingredientId, row.quantity])), [sourceStock])

  const zoneTemplates = (templates ?? []).filter((template) => template.toZoneId === toZoneId)
  const lastRequisition = (previous ?? []).find((row) => row.toZoneId === toZoneId && !['CANCELLED', 'REJECTED'].includes(row.status))

  const isActive = (id: string) => ingredientById.get(id)?.status === 'ACTIVE'
  const applySet = (sourceZoneId: string, items: RequestLine[]) => {
    const usable = items.filter((item) => isActive(item.ingredientId))
    if (sourceZones.some((zone) => zone._id === sourceZoneId)) {
      setFromZoneChoice(sourceZoneId)
    }
    setLines(usable)
    setShowErrors(false)
    if (usable.length < items.length) {
      toast.show('info', `ข้าม ${formatNumber(items.length - usable.length)} รายการที่ปิดใช้งานแล้ว`)
    }
  }

  const updateLine = (ingredientId: string, patch: Partial<RequestLine>) =>
    setLines((prev) => prev.map((line) => (line.ingredientId === ingredientId ? { ...line, ...patch } : line)))
  const factorOf = (line: RequestLine) =>
    getUnitOptions(ingredientById.get(line.ingredientId), units).find((option) => option.unitId === line.unitId)?.factor ?? 1

  const zoneError = !toZoneId ? 'กรุณาเลือกโซนของคุณ' : undefined
  const sourceError = !fromZoneId
    ? 'กรุณาเลือกโซนที่ต้องการเบิก'
    : fromZoneId === toZoneId
      ? 'โซนที่เบิกจากต้องไม่ใช่โซนเดียวกับผู้เบิก'
      : undefined
  const isValid = !zoneError && !sourceError && lines.length > 0 && lines.every((line) => Number(line.quantity) > 0)

  const payload = () => ({
    fromZoneId,
    toZoneId,
    items: lines.map((line) => ({
      ingredientId: line.ingredientId,
      requestedQuantity: Number(line.quantity),
      unitId: line.unitId || undefined,
    })),
  })

  const submit = async () => {
    setShowErrors(true)
    if (!isValid) {
      return
    }
    setIsSaving(true)
    try {
      const requisition = await requisitionsApi.create(payload())
      try {
        localStorage.setItem(LAST_ZONE_KEY, toZoneId)
      } catch {
        // Private mode or storage full: only the next pre-fill is lost.
      }
      await queryClient.invalidateQueries({ queryKey: ['requisitions'] })
      toast.show('success', `ส่งใบเบิก ${requisition.code} แล้ว รออนุมัติ`)
      navigate(`/requisitions/${requisition._id}`)
    } catch (error) {
      toast.show('error', getErrorMessage(error))
      setIsSaving(false)
    }
  }

  const openSaveSet = () => {
    setShowErrors(true)
    if (isValid) {
      setSetName('')
    }
  }
  const saveSet = async () => {
    const name = setName?.trim()
    if (!name) return
    setIsSavingSet(true)
    try {
      await requisitionsApi.saveTemplate({ ...payload(), name })
      await queryClient.invalidateQueries({ queryKey: ['requisitions', 'templates'] })
      toast.show('success', `บันทึกชุด "${name}" แล้ว ครั้งหน้ากดใช้ได้เลย`)
      setSetName(null)
    } catch (error) {
      toast.show('error', getErrorMessage(error))
    } finally {
      setIsSavingSet(false)
    }
  }
  const removeSet = async () => {
    if (!removing) return
    setIsSavingSet(true)
    try {
      await requisitionsApi.removeTemplate(removing._id)
      await queryClient.invalidateQueries({ queryKey: ['requisitions', 'templates'] })
      setRemoving(null)
    } catch (error) {
      toast.show('error', getErrorMessage(error))
    } finally {
      setIsSavingSet(false)
    }
  }

  const chipClass =
    'flex min-h-14 items-center gap-3 rounded-2xl border border-slate-200/80 bg-white/80 px-4 text-left transition-colors hover:border-primary/50 hover:bg-white'

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="สร้างใบเบิก" description="ขอวัตถุดิบจากคลังหรือห้องเย็นเข้าโซนของคุณ" />

      <Card className="relative z-10 max-w-3xl">
        <CardBody className="flex flex-col gap-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select
              id="requisition-to"
              label="โซนของคุณ (ผู้เบิก)"
              placeholder="เลือกโซน"
              options={accessibleZones.map((z) => ({ value: z._id, label: z.name }))}
              value={toZoneId}
              error={showErrors ? zoneError : undefined}
              onChange={(event) => setToZoneChoice(event.target.value)}
            />
            <Select
              id="requisition-from"
              label="เบิกจาก"
              placeholder="เลือกโซนที่ต้องการเบิก"
              options={sourceZones.map((z) => ({ value: z._id, label: z.name }))}
              value={fromZoneId}
              error={showErrors || (fromZoneId && fromZoneId === toZoneId) ? sourceError : undefined}
              onChange={(event) => setFromZoneChoice(event.target.value)}
            />
          </div>

          {zoneTemplates.length > 0 || lastRequisition ? (
            <section className="flex flex-col gap-2">
              <h2 className="text-sm font-medium text-text-primary">เลือกชุดที่ใช้บ่อย</h2>
              <div className="flex flex-wrap gap-2">
                {lastRequisition ? (
                  <button
                    type="button"
                    className={chipClass}
                    onClick={() =>
                      applySet(
                        lastRequisition.fromZoneId,
                        lastRequisition.items.map((item) => ({
                          ingredientId: item.ingredientId,
                          unitId: ingredientById.get(item.ingredientId)?.baseUnitId ?? '',
                          quantity: String(item.requestedQuantity),
                        })),
                      )
                    }
                  >
                    <History className="size-5 shrink-0 text-primary" />
                    <span className="flex flex-col">
                      <span className="font-semibold text-text-primary">เหมือนครั้งก่อน</span>
                      <span className="text-xs text-text-secondary">
                        {formatNumber(lastRequisition.items.length)} รายการ · {formatDateTime(lastRequisition.createdAt)}
                      </span>
                    </span>
                  </button>
                ) : null}
                {zoneTemplates.map((template) => (
                  <div key={template._id} className="flex items-stretch">
                    <button
                      type="button"
                      className={`${chipClass} rounded-r-none border-r-0`}
                      onClick={() =>
                        applySet(
                          template.fromZoneId,
                          template.items.map((item) => ({
                            ingredientId: item.ingredientId,
                            unitId: item.unitId ?? ingredientById.get(item.ingredientId)?.baseUnitId ?? '',
                            quantity: String(item.quantity),
                          })),
                        )
                      }
                    >
                      <ListChecks className="size-5 shrink-0 text-primary" />
                      <span className="flex flex-col">
                        <span className="font-semibold text-text-primary">{template.name}</span>
                        <span className="text-xs text-text-secondary">{formatNumber(template.items.length)} รายการ</span>
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-label={`ลบชุด ${template.name}`}
                      onClick={() => setRemoving(template)}
                      className="flex w-11 items-center justify-center rounded-r-2xl border border-l-0 border-slate-200/80 bg-white/80 text-text-secondary hover:bg-danger-light hover:text-danger"
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {lines.length > 0 ? (
            <ul className="flex flex-col divide-y divide-slate-200/70 border-y border-slate-200/70">
              {lines.map((line) => {
                const ingredient = ingredientById.get(line.ingredientId)
                const name = ingredient?.name ?? '-'
                const available = stockById.get(line.ingredientId) ?? 0
                const isShort = sourceStock !== undefined && (Number(line.quantity) || 0) * factorOf(line) > available
                const isMissing = showErrors && !(Number(line.quantity) > 0)
                return (
                  <li key={line.ingredientId} className="flex flex-col gap-3 py-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex flex-col">
                        <span className="font-semibold text-text-primary">{name}</span>
                        {sourceStock ? (
                          <span className={isShort ? 'text-sm font-medium text-amber-700' : 'text-sm text-text-secondary'}>
                            {zoneName(fromZoneId)} มี {formatQuantity(available, getBaseUnitName(ingredient, units))}
                            {isShort ? ' ไม่พอตามที่ขอ อาจได้ไม่ครบ' : ''}
                          </span>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        onClick={() => setLines((prev) => prev.filter((row) => row.ingredientId !== line.ingredientId))}
                        aria-label={`ลบ ${name}`}
                        className="flex size-11 items-center justify-center rounded-xl text-danger hover:bg-danger-light"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                    <div className="flex flex-wrap items-start gap-3">
                      <div className="flex flex-col gap-1">
                        <QuantityStepper
                          label={`จำนวน ${name}`}
                          value={line.quantity}
                          isInvalid={isMissing}
                          onChange={(quantity) => updateLine(line.ingredientId, { quantity })}
                        />
                        {isMissing ? <span className="text-sm text-danger">ใส่จำนวนที่มากกว่า 0</span> : null}
                      </div>
                      <div className="min-w-40 flex-1 sm:max-w-60">
                        <UnitSelect
                          id={`request-unit-${line.ingredientId}`}
                          aria-label={`หน่วยของ ${name}`}
                          label=""
                          ingredient={ingredient}
                          units={units}
                          quantity={Number(line.quantity) || 0}
                          value={line.unitId}
                          onChange={(event) => updateLine(line.ingredientId, { unitId: event.target.value })}
                        />
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
          ) : null}

          <IngredientAdder
            ingredients={ingredients}
            excludeIds={lines.map((line) => line.ingredientId)}
            error={showErrors && lines.length === 0 ? 'เพิ่มอย่างน้อย 1 รายการ' : undefined}
            onAdd={(ingredient) =>
              setLines((prev) => [...prev, { ingredientId: ingredient._id, unitId: ingredient.baseUnitId, quantity: '' }])
            }
          />

          <div className="flex flex-col gap-2 sm:flex-row-reverse">
            <Button size="lg" className="sm:flex-1" onClick={() => void submit()} isLoading={isSaving}>
              {lines.length > 0 ? `ส่งใบเบิก ${formatNumber(lines.length)} รายการ` : 'ส่งใบเบิก'}
            </Button>
            {lines.length > 0 ? (
              <Button size="lg" variant="secondary" onClick={openSaveSet} disabled={isSaving}>
                <BookmarkPlus className="size-4" /> บันทึกเป็นชุดใช้บ่อย
              </Button>
            ) : null}
          </div>
        </CardBody>
      </Card>

      <Modal
        isOpen={setName !== null}
        onClose={() => setSetName(null)}
        title="บันทึกเป็นชุดใช้บ่อย"
        footer={
          <>
            <Button variant="secondary" onClick={() => setSetName(null)} disabled={isSavingSet}>
              ยกเลิก
            </Button>
            <Button onClick={() => void saveSet()} isLoading={isSavingSet} disabled={!setName?.trim()}>
              บันทึกชุด
            </Button>
          </>
        }
      >
        <Input
          id="set-name"
          label="ชื่อชุด"
          placeholder="เช่น ชุดเช้าครัว"
          maxLength={60}
          value={setName ?? ''}
          hint={
            zoneTemplates.some((template) => template.name === setName?.trim())
              ? 'มีชุดชื่อนี้แล้ว บันทึกแล้วจะแทนที่ของเดิม'
              : `ทุกคนในโซน ${zoneName(toZoneId)} ใช้ชุดนี้ได้`
          }
          onChange={(event) => setSetName(event.target.value)}
        />
      </Modal>

      <ConfirmDialog
        isOpen={removing !== null}
        title="ลบชุดใช้บ่อย"
        message={`ลบชุด "${removing?.name ?? ''}" ออกจากรายการ? ใบเบิกที่เคยส่งไปแล้วไม่เปลี่ยน`}
        confirmLabel="ลบชุด"
        danger
        isLoading={isSavingSet}
        onConfirm={() => void removeSet()}
        onCancel={() => setRemoving(null)}
      />
    </div>
  )
}
