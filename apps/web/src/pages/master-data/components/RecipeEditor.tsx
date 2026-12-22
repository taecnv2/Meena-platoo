import { useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { type Recipe, type RecipeList, recipesApi } from '@/api/endpoints/recipes'
import { getErrorMessage } from '@/api/errors'
import { Alert } from '@/components/Alert'
import { Button } from '@/components/Button'
import { Card, CardBody } from '@/components/Card'
import { IngredientAdder } from '@/components/IngredientAdder'
import { Input } from '@/components/Input'
import { SearchableSelect } from '@/components/SearchableSelect'
import { Select } from '@/components/Select'
import { useToast } from '@/components/Toast'
import { cn } from '@/utils/cn'
import { formatCurrency, formatNumber } from '@/utils/format'
import type { Ingredient, Unit } from '@/types/entities'
import { useZones } from '@/hooks/useMasterData'
import { invalidateAfter } from '@/api/invalidation'
import { costDraftLines, type DraftLine } from './recipeLines'
import { RecipeLinesTable } from './RecipeLinesTable'

interface Draft {
  name: string
  sellingPrice: string
  zoneId: string
  isOnSale: boolean
  lines: DraftLine[]
}

const EMPTY_DRAFT: Draft = { name: '', sellingPrice: '', zoneId: '', isOnSale: true, lines: [] }

const toDraft = (recipe: Recipe): Draft => ({
  name: recipe.name,
  sellingPrice: String(recipe.sellingPrice),
  zoneId: recipe.zoneId ?? '',
  isOnSale: recipe.status === 'ACTIVE',
  lines: recipe.lines.map((line) => ({ ingredientId: line.ingredientId, quantity: String(line.quantity), unitId: line.unitId })),
})

interface RecipeEditorProps {
  recipe: Recipe | undefined
  list: RecipeList
  ingredients: Ingredient[]
  units: Unit[]
  canEdit: boolean
  onDirtyChange: (isDirty: boolean) => void
  onSaved: (id: string) => void
}

export function RecipeEditor({ recipe, list, ingredients, units, canEdit, onDirtyChange, onSaved }: RecipeEditorProps) {
  const toast = useToast()
  const queryClient = useQueryClient()
  const [draft, setDraft] = useState<Draft>(() => (recipe ? toDraft(recipe) : EMPTY_DRAFT))
  const [showErrors, setShowErrors] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const { rows: zones } = useZones()
  const ingredientMap = useMemo(() => new Map(ingredients.map((row) => [row._id, row])), [ingredients])
  const kitchen = (zones ?? []).find((zone) => zone.type === 'KITCHEN' && zone.status === 'ACTIVE')

  const edit = (patch: Partial<Draft>) => {
    setDraft((prev) => ({ ...prev, ...patch }))
    onDirtyChange(true)
  }
  const editLine = (ingredientId: string, patch: Partial<DraftLine>) =>
    edit({ lines: draft.lines.map((line) => (line.ingredientId === ingredientId ? { ...line, ...patch } : line)) })

  const lines = costDraftLines(draft.lines, ingredientMap, units)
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
      await invalidateAfter(queryClient, 'recipesChanged')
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

          <RecipeLinesTable
            lines={lines}
            quantityLabel="ใช้ต่อจาน"
            canEdit={canEdit}
            showErrors={showErrors}
            onEdit={editLine}
            onRemove={(ingredientId) => edit({ lines: draft.lines.filter((row) => row.ingredientId !== ingredientId) })}
          />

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
