import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { ingredientsApi } from '@/api/endpoints/ingredients'
import { recipesApi, type Recipe, type RecipeList } from '@/api/endpoints/recipes'
import { unitsApi } from '@/api/endpoints/units'
import { zonesApi } from '@/api/endpoints/zones'
import { getErrorMessage } from '@/api/errors'
import { Alert } from '@/components/Alert'
import { Button } from '@/components/Button'
import { Card, CardBody } from '@/components/Card'
import { ChipGroup } from '@/components/ChipGroup'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { EmptyState } from '@/components/EmptyState'
import { ErrorState } from '@/components/ErrorState'
import { IngredientAdder } from '@/components/IngredientAdder'
import { Input } from '@/components/Input'
import { LoadingState } from '@/components/LoadingState'
import { PageHeader } from '@/components/PageHeader'
import { SearchableSelect } from '@/components/SearchableSelect'
import { Select } from '@/components/Select'
import { useToast } from '@/components/Toast'
import { PERMISSIONS } from '@/constants/permissions'
import { usePermission } from '@/hooks/usePermission'
import { cn } from '@/utils/cn'
import { formatCurrency, formatNumber } from '@/utils/format'
import { getUnitOptions } from '@/utils/units'
import type { Ingredient, Unit } from '@/types/entities'

interface DraftLine {
  ingredientId: string
  quantity: string
  unitId: string
}

interface Draft {
  name: string
  sellingPrice: string
  zoneId: string
  isOnSale: boolean
  lines: DraftLine[]
}

const EMPTY_DRAFT: Draft = { name: '', sellingPrice: '', zoneId: '', isOnSale: true, lines: [] }
const NEW = 'new'
/** More dishes than this are found by typing instead of scanning a wall of buttons. */
const MAX_CHIPS = 12

const toDraft = (recipe: Recipe): Draft => ({
  name: recipe.name,
  sellingPrice: String(recipe.sellingPrice),
  zoneId: recipe.zoneId ?? '',
  isOnSale: recipe.status === 'ACTIVE',
  lines: recipe.lines.map((line) => ({ ingredientId: line.ingredientId, quantity: String(line.quantity), unitId: line.unitId })),
})

export function RecipesPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const canEdit = usePermission(PERMISSIONS.RECIPES_UPDATE)
  const [isDirty, setIsDirty] = useState(false)
  const [leavingTo, setLeavingTo] = useState<string | null>(null)

  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['recipes'], queryFn: recipesApi.list })
  const { data: ingredients } = useQuery({ queryKey: ['ingredients'], queryFn: ingredientsApi.list })
  const { data: units } = useQuery({ queryKey: ['units'], queryFn: unitsApi.list })

  if (isLoading || !ingredients || !units) {
    return <LoadingState />
  }
  if (!data) {
    return <ErrorState error={error} onRetry={() => void refetch()} />
  }

  // Coming from "ควรใช้เทียบใช้จริง": only the dishes that use this ingredient.
  const ingredientId = searchParams.get('ingredientId')
  const ingredientName = ingredientId ? ingredients.find((row) => row._id === ingredientId)?.name : undefined
  const recipes = ingredientName
    ? data.recipes.filter((recipe) => recipe.lines.some((line) => line.ingredientId === ingredientId))
    : data.recipes
  const requested = searchParams.get('id')
  const selected = recipes.find((recipe) => recipe._id === requested) ?? (requested === NEW ? undefined : recipes[0])
  const isNew = canEdit && (requested === NEW || (!selected && !ingredientName))

  const open = (id: string) => {
    setIsDirty(false)
    setLeavingTo(null)
    setSearchParams(ingredientName && id !== NEW ? { id, ingredientId: ingredientId as string } : { id }, { replace: true })
  }
  const requestOpen = (id: string) => (isDirty ? setLeavingTo(id) : open(id))
  const options = recipes.map((recipe) => ({
    value: recipe._id,
    label: recipe.status === 'ACTIVE' ? recipe.name : `${recipe.name} (เลิกขาย)`,
  }))

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="สูตรอาหารและต้นทุนต่อจาน"
        description="ใส่ว่า 1 จานใช้อะไรเท่าไร ระบบคิดต้นทุนให้ และใช้ตัดสต๊อกตอนบันทึกยอดขาย"
        actions={
          canEdit ? (
            <Button variant="secondary" onClick={() => requestOpen(NEW)}>
              <Plus className="size-4" />
              เพิ่มเมนู
            </Button>
          ) : null
        }
      />

      {ingredientName ? (
        <Alert title={`เมนูที่ใช้ ${ingredientName} มี ${formatNumber(recipes.length)} เมนู`}>
          <button type="button" className="w-fit font-medium underline" onClick={() => setSearchParams({}, { replace: true })}>
            ดูทุกเมนู
          </button>
        </Alert>
      ) : null}

      {recipes.length > MAX_CHIPS ? (
        <div className="relative z-20 sm:max-w-md">
          <SearchableSelect
            id="recipe-picker"
            label={`เลือกเมนู (${formatNumber(recipes.length)} เมนู)`}
            options={options}
            value={selected?._id ?? ''}
            onChange={(event) => requestOpen(event.target.value)}
          />
        </div>
      ) : recipes.length > 0 ? (
        <ChipGroup label="เลือกเมนู" options={options} value={selected?._id ?? null} onChange={requestOpen} />
      ) : null}

      {selected || isNew ? (
        <RecipeEditor
          key={selected?._id ?? NEW}
          recipe={selected}
          list={data}
          ingredients={ingredients}
          units={units}
          canEdit={canEdit}
          onDirtyChange={setIsDirty}
          onSaved={open}
        />
      ) : (
        <Card>
          <EmptyState title="ยังไม่มีสูตรอาหาร" description="เมื่อมีคนใส่สูตรแล้ว จะเห็นต้นทุนต่อจานที่นี่" />
        </Card>
      )}

      <ConfirmDialog
        isOpen={leavingTo !== null}
        title="ยังไม่ได้บันทึกสูตรนี้"
        message="เปิดเมนูอื่นตอนนี้ สิ่งที่แก้ไว้จะหายไป"
        confirmLabel="ทิ้งที่แก้ไว้"
        cancelLabel="กลับไปแก้ต่อ"
        danger
        onConfirm={() => leavingTo && open(leavingTo)}
        onCancel={() => setLeavingTo(null)}
      />
    </div>
  )
}

interface RecipeEditorProps {
  recipe: Recipe | undefined
  list: RecipeList
  ingredients: Ingredient[]
  units: Unit[]
  canEdit: boolean
  onDirtyChange: (isDirty: boolean) => void
  onSaved: (id: string) => void
}

function RecipeEditor({ recipe, list, ingredients, units, canEdit, onDirtyChange, onSaved }: RecipeEditorProps) {
  const toast = useToast()
  const queryClient = useQueryClient()
  const [draft, setDraft] = useState<Draft>(() => (recipe ? toDraft(recipe) : EMPTY_DRAFT))
  const [showErrors, setShowErrors] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const { data: zones } = useQuery({ queryKey: ['zones'], queryFn: zonesApi.list })
  const ingredientMap = useMemo(() => new Map(ingredients.map((row) => [row._id, row])), [ingredients])
  const kitchen = (zones ?? []).find((zone) => zone.type === 'KITCHEN' && zone.status === 'ACTIVE')

  const edit = (patch: Partial<Draft>) => {
    setDraft((prev) => ({ ...prev, ...patch }))
    onDirtyChange(true)
  }
  const editLine = (ingredientId: string, patch: Partial<DraftLine>) =>
    edit({ lines: draft.lines.map((line) => (line.ingredientId === ingredientId ? { ...line, ...patch } : line)) })

  // Mirrors the API's recipe-cost.util.ts so the numbers move while typing.
  const lines = draft.lines.map((line) => {
    const ingredient = ingredientMap.get(line.ingredientId)
    const unitOptions = getUnitOptions(ingredient, units)
    const option = unitOptions.find((row) => row.unitId === line.unitId)
    const unitCost = option && ingredient ? option.factor * ingredient.defaultCost : null
    return {
      ...line,
      name: ingredient?.name ?? 'วัตถุดิบที่ถูกลบ',
      unitOptions,
      unitName: option?.name ?? '',
      unitCost,
      cost: (unitCost ?? 0) * (Number(line.quantity) || 0),
      isInvalid: !(Number(line.quantity) > 0) || !option,
    }
  })
  const cost = lines.reduce((sum, line) => sum + line.cost, 0)
  const price = Number(draft.sellingPrice) || 0
  const percent = price > 0 ? (cost / price) * 100 : null
  const target = list.foodCostTargetPercent
  const isOver = percent !== null && percent > target
  const advisedPrice = Math.ceil(cost / (target / 100) / 5) * 5
  const missingPrices = lines.filter((line) => !line.unitCost).map((line) => line.name)
  const isValid = draft.name.trim() !== '' && lines.length > 0 && !lines.some((line) => line.isInvalid) && price >= 0

  const save = async () => {
    setShowErrors(true)
    if (!isValid) {
      return
    }
    setIsSaving(true)
    try {
      const payload = {
        name: draft.name.trim(),
        sellingPrice: price,
        zoneId: draft.zoneId || null,
        status: draft.isOnSale ? ('ACTIVE' as const) : ('INACTIVE' as const),
        lines: draft.lines.map((line) => ({ ...line, quantity: Number(line.quantity) })),
      }
      const saved = recipe ? await recipesApi.update(recipe._id, payload) : await recipesApi.create(payload)
      await Promise.all(['recipes', 'reports', 'sales'].map((key) => queryClient.invalidateQueries({ queryKey: [key] })))
      toast.show('success', `บันทึกสูตร ${saved.name} แล้ว`)
      onSaved(saved._id)
    } catch (error) {
      toast.show('error', getErrorMessage(error))
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <Card className="relative z-10">
        <CardBody className="flex flex-col gap-4">
          <Input
            id="recipe-name"
            label="ชื่อเมนู"
            placeholder="ใส่ให้เหมือนชื่อในเครื่องขาย จะจับคู่ให้เอง"
            value={draft.name}
            disabled={!canEdit}
            error={showErrors && !draft.name.trim() ? 'กรุณาใส่ชื่อเมนู' : undefined}
            onChange={(event) => edit({ name: event.target.value })}
          />

          {lines.length > 0 ? (
            <table className="table-stack w-full text-left text-sm">
              <thead className="text-text-secondary">
                <tr>
                  <th className="py-2 pr-3 font-semibold">วัตถุดิบ</th>
                  <th className="py-2 pr-3 font-semibold">ใช้ต่อจาน</th>
                  <th className="py-2 pr-3 text-right font-semibold">ราคาต่อหน่วย</th>
                  <th className="py-2 pr-3 text-right font-semibold">ต้นทุน</th>
                  {canEdit ? <th className="py-2 text-right font-semibold">ลบ</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60">
                {lines.map((line) => (
                  <tr key={line.ingredientId}>
                    <td className="py-3 pr-3 font-semibold text-text-primary">{line.name}</td>
                    <td className="py-3 pr-3" data-label="ใช้ต่อจาน">
                      <span className="flex items-center gap-2">
                        <input
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="any"
                          aria-label={`ใช้ ${line.name} ต่อจาน`}
                          aria-invalid={(showErrors && line.isInvalid) || undefined}
                          disabled={!canEdit}
                          value={line.quantity}
                          onChange={(event) => editLine(line.ingredientId, { quantity: event.target.value })}
                          className={cn(
                            'num h-11 w-24 rounded-xl border bg-white/90 px-3 text-right text-base font-semibold outline-none focus:border-primary focus:ring-4 focus:ring-primary/15',
                            showErrors && line.isInvalid ? 'border-danger' : 'border-slate-300/80',
                          )}
                        />
                        <span className="w-32">
                          {line.unitOptions.length > 1 ? (
                            <Select
                              id={`recipe-unit-${line.ingredientId}`}
                              aria-label={`หน่วยของ ${line.name}`}
                              disabled={!canEdit}
                              placeholder={line.unitName ? undefined : 'เลือกหน่วย'}
                              options={line.unitOptions.map((option) => ({ value: option.unitId, label: option.name }))}
                              value={line.unitName ? line.unitId : ''}
                              onChange={(event) => editLine(line.ingredientId, { unitId: event.target.value })}
                            />
                          ) : (
                            <span className="block text-left">{line.unitName || '-'}</span>
                          )}
                        </span>
                      </span>
                    </td>
                    <td className="num py-3 pr-3 text-right" data-label="ราคาต่อหน่วย">
                      {line.unitCost ? formatCurrency(line.unitCost) : <span className="text-amber-700">ยังไม่มีราคา</span>}
                    </td>
                    <td className="num py-3 pr-3 text-right font-semibold" data-label="ต้นทุน">
                      {formatCurrency(line.cost)}
                    </td>
                    {canEdit ? (
                      <td className="py-1 text-right">
                        <button
                          type="button"
                          className="row-action text-danger"
                          aria-label={`ลบ ${line.name}`}
                          onClick={() => edit({ lines: draft.lines.filter((row) => row.ingredientId !== line.ingredientId) })}
                        >
                          ลบ
                        </button>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}

          {canEdit ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <IngredientAdder
                ingredients={ingredients}
                excludeIds={draft.lines.map((line) => line.ingredientId)}
                error={showErrors && lines.length === 0 ? 'ใส่วัตถุดิบอย่างน้อย 1 รายการ' : undefined}
                onAdd={(ingredient) =>
                  edit({ lines: [...draft.lines, { ingredientId: ingredient._id, quantity: '', unitId: ingredient.baseUnitId }] })
                }
              />
              {list.recipes.length > 0 ? (
                <SearchableSelect
                  id="recipe-copy"
                  label="คัดลอกสูตรจากเมนูอื่น"
                  placeholder="เลือกเมนูที่คล้ายกัน"
                  options={list.recipes.filter((row) => row._id !== recipe?._id).map((row) => ({ value: row._id, label: row.name }))}
                  value=""
                  onChange={(event) => {
                    const source = list.recipes.find((row) => row._id === event.target.value)
                    if (source) {
                      const known = new Set(draft.lines.map((line) => line.ingredientId))
                      edit({ lines: [...draft.lines, ...toDraft(source).lines.filter((line) => !known.has(line.ingredientId))] })
                    }
                  }}
                />
              ) : null}
            </div>
          ) : null}
        </CardBody>
      </Card>

      <Card>
        <CardBody className="flex flex-col gap-4">
          <Input
            id="recipe-price"
            label="ราคาขายต่อจาน (บาท)"
            type="number"
            min="0"
            step="any"
            className="h-13 text-xl font-bold"
            disabled={!canEdit}
            value={draft.sellingPrice}
            onChange={(event) => edit({ sellingPrice: event.target.value })}
          />
          <dl className="flex flex-col gap-2">
            {[
              { label: 'ต้นทุนต่อจาน', value: formatCurrency(cost), tone: 'text-text-primary' },
              { label: 'กำไรต่อจาน', value: formatCurrency(price - cost), tone: price - cost < 0 ? 'text-red-700' : 'text-green-700' },
              {
                label: 'ต้นทุน %',
                value: percent === null ? '-' : `${percent.toFixed(1)}%`,
                tone: isOver ? 'text-amber-800' : 'text-text-primary',
              },
            ].map((row) => (
              <div key={row.label} className="flex items-baseline justify-between gap-3">
                <dt className="text-sm text-text-primary">{row.label}</dt>
                <dd className={cn('num text-xl font-bold', row.tone)}>{row.value}</dd>
              </div>
            ))}
          </dl>
          {isOver ? (
            <Alert tone="warning">
              <p>
                เกินเป้า {formatNumber(target)}% ราคาที่ได้ตามเป้าคือประมาณ {formatCurrency(advisedPrice)}
              </p>
            </Alert>
          ) : null}
          {missingPrices.length > 0 ? (
            <Alert tone="warning">
              <p>ต้นทุนยังไม่ครบ {missingPrices.join(', ')} ยังไม่มีราคาในระบบ</p>
            </Alert>
          ) : null}
          <Select
            id="recipe-zone"
            label="ตัดของจากโซน"
            disabled={!canEdit}
            placeholder={kitchen ? `${kitchen.name} (ค่าเริ่มต้น)` : 'ครัว (ค่าเริ่มต้น)'}
            options={(zones ?? [])
              .filter((zone) => (zone.status === 'ACTIVE' && zone._id !== kitchen?._id) || zone._id === draft.zoneId)
              .map((zone) => ({ value: zone._id, label: zone.name }))}
            value={draft.zoneId}
            onChange={(event) => edit({ zoneId: event.target.value })}
          />
          {recipe ? (
            <label className="flex items-center gap-3 text-sm">
              <input
                type="checkbox"
                className="size-5"
                disabled={!canEdit}
                checked={draft.isOnSale}
                onChange={(event) => edit({ isOnSale: event.target.checked })}
              />
              ยังขายเมนูนี้อยู่
            </label>
          ) : null}
          {canEdit ? (
            <>
              <Button size="lg" onClick={() => void save()} isLoading={isSaving}>
                บันทึกสูตร
              </Button>
              <p className="text-xs text-text-secondary">สูตรใหม่มีผลกับยอดขายที่บันทึกหลังจากนี้ ของเก่าไม่เปลี่ยน</p>
            </>
          ) : null}
        </CardBody>
      </Card>
    </div>
  )
}
