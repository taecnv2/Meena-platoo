import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { prepRecipesApi, type PrepRecipe, type SavePrepRecipePayload } from '@/api/endpoints/prepRecipes'
import { Alert } from '@/components/Alert'
import { Button } from '@/components/Button'
import { Card, CardBody } from '@/components/Card'
import { IngredientAdder } from '@/components/IngredientAdder'
import { Input } from '@/components/Input'
import { SearchableSelect } from '@/components/SearchableSelect'
import { UnitSelect } from '@/components/UnitSelect'
import { PERMISSIONS } from '@/constants/permissions'
import { usePermission } from '@/hooks/usePermission'
import { useSaveAction } from '@/hooks/useSaveAction'
import type { Ingredient, Unit } from '@/types/entities'
import { formatCurrency } from '@/utils/format'
import { getUnitOptions } from '@/utils/units'
import { costDraftLines, type DraftLine } from './recipeLines'
import { RecipeLinesTable } from './RecipeLinesTable'

interface Draft {
  ingredientId: string
  yieldQuantity: string
  yieldUnitId: string
  method: string
  isInUse: boolean
  lines: DraftLine[]
}

const EMPTY_DRAFT: Draft = { ingredientId: '', yieldQuantity: '', yieldUnitId: '', method: '', isInUse: true, lines: [] }

const toDraft = (recipe: PrepRecipe): Draft => ({
  ingredientId: recipe.ingredientId,
  yieldQuantity: String(recipe.yieldQuantity),
  yieldUnitId: recipe.yieldUnitId,
  method: recipe.method ?? '',
  isInUse: recipe.status === 'ACTIVE',
  lines: recipe.lines.map((line) => ({ ingredientId: line.ingredientId, quantity: String(line.quantity), unitId: line.unitId })),
})

interface PrepRecipeEditorProps {
  recipe: PrepRecipe | undefined
  recipes: PrepRecipe[]
  ingredients: Ingredient[]
  units: Unit[]
  canEdit: boolean
  onDirtyChange: (isDirty: boolean) => void
  onSaved: (id: string) => void
}

export function PrepRecipeEditor({ recipe, recipes, ingredients, units, canEdit, onDirtyChange, onSaved }: PrepRecipeEditorProps) {
  const [draft, setDraft] = useState<Draft>(() => (recipe ? toDraft(recipe) : EMPTY_DRAFT))
  const [showErrors, setShowErrors] = useState(false)
  const canProduce = usePermission(PERMISSIONS.PRODUCTION_CREATE)
  const byId = useMemo(() => new Map(ingredients.map((row) => [row._id, row])), [ingredients])
  const { run: save, isSaving } = useSaveAction({
    action: (payload: SavePrepRecipePayload) => (recipe ? prepRecipesApi.update(recipe._id, payload) : prepRecipesApi.create(payload)),
    success: (saved) => `บันทึกสูตร ${byId.get(saved.ingredientId)?.name ?? ''} แล้ว`,
    changed: ['prepRecipesChanged'],
    onSuccess: (saved) => onSaved(saved._id),
  })

  const edit = (patch: Partial<Draft>) => {
    setDraft((prev) => ({ ...prev, ...patch }))
    onDirtyChange(true)
  }

  const output = byId.get(draft.ingredientId)
  const yieldUnit = getUnitOptions(output, units).find((option) => option.unitId === draft.yieldUnitId)
  const lines = costDraftLines(draft.lines, byId, units)
  const cost = lines.reduce((sum, line) => sum + line.cost, 0)
  const yieldQuantity = Number(draft.yieldQuantity) || 0
  const costPerUnit = yieldQuantity > 0 ? cost / yieldQuantity : null
  const missingPrices = lines.filter((line) => !line.unitCost).map((line) => line.name)
  const isValid = Boolean(output && yieldUnit) && yieldQuantity > 0 && lines.length > 0 && !lines.some((line) => line.isInvalid)
  // One recipe per result, and a result never goes into its own recipe.
  const taken = new Set([
    ...recipes.filter((row) => row._id !== recipe?._id).map((row) => row.ingredientId),
    ...draft.lines.map((line) => line.ingredientId),
  ])

  const submit = () => {
    setShowErrors(true)
    if (isValid) {
      void save({
        ingredientId: draft.ingredientId,
        yieldQuantity,
        yieldUnitId: draft.yieldUnitId,
        method: draft.method.trim(),
        status: draft.isInUse ? 'ACTIVE' : 'INACTIVE',
        lines: draft.lines.map((line) => ({ ...line, quantity: Number(line.quantity) })),
      })
    }
  }

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <Card className="relative z-10">
        <CardBody className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_8rem_10rem]">
            <SearchableSelect
              id="prep-output-ingredient"
              label="สูตรนี้ทำอะไร"
              placeholder="เลือกน้ำจิ้ม น้ำพริก น้ำซุป"
              disabled={!canEdit}
              options={ingredients
                .filter((row) => (row.status === 'ACTIVE' && !taken.has(row._id)) || row._id === draft.ingredientId)
                .map((row) => ({ value: row._id, label: `${row.name} (${row.code})` }))}
              value={draft.ingredientId}
              error={showErrors && !output ? 'กรุณาเลือกของที่ทำได้' : undefined}
              onChange={(event) => edit({ ingredientId: event.target.value, yieldUnitId: byId.get(event.target.value)?.baseUnitId ?? '' })}
            />
            <Input
              id="prep-yield"
              label="ทำ 1 สูตรได้"
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              disabled={!canEdit}
              value={draft.yieldQuantity}
              error={showErrors && !(yieldQuantity > 0) ? 'มากกว่า 0' : undefined}
              onChange={(event) => edit({ yieldQuantity: event.target.value })}
            />
            <UnitSelect
              id="prep-yield-unit"
              ingredient={output}
              units={units}
              disabled={!canEdit}
              value={draft.yieldUnitId}
              onChange={(event) => edit({ yieldUnitId: event.target.value })}
            />
          </div>
          {canEdit && !recipe ? (
            <p className="text-sm text-text-secondary">
              ไม่มีชื่อในรายการ? เพิ่มเป็นวัตถุดิบก่อนที่{' '}
              <Link to="/master-data/ingredients" className="font-medium text-primary hover:underline">
                หน้าวัตถุดิบ
              </Link>{' '}
              แล้วกลับมาเลือก
            </p>
          ) : null}

          <RecipeLinesTable
            lines={lines}
            quantityLabel="ใช้ต่อ 1 สูตร"
            canEdit={canEdit}
            showErrors={showErrors}
            onEdit={(ingredientId, patch) =>
              edit({ lines: draft.lines.map((line) => (line.ingredientId === ingredientId ? { ...line, ...patch } : line)) })
            }
            onRemove={(ingredientId) => edit({ lines: draft.lines.filter((line) => line.ingredientId !== ingredientId) })}
          />
          {canEdit ? (
            <div className="sm:max-w-md">
              <IngredientAdder
                ingredients={ingredients}
                excludeIds={[draft.ingredientId, ...draft.lines.map((line) => line.ingredientId)]}
                error={showErrors && lines.length === 0 ? 'ใส่วัตถุดิบอย่างน้อย 1 รายการ' : undefined}
                onAdd={(ingredient) =>
                  edit({ lines: [...draft.lines, { ingredientId: ingredient._id, quantity: '', unitId: ingredient.baseUnitId }] })
                }
              />
            </div>
          ) : null}

          <div className="flex flex-col gap-1.5">
            <label htmlFor="prep-method" className="text-sm font-medium text-text-primary">
              วิธีทำ (ไม่บังคับ คนทำจะเห็นตอนบันทึก)
            </label>
            <textarea
              id="prep-method"
              rows={4}
              maxLength={2000}
              disabled={!canEdit}
              value={draft.method}
              onChange={(event) => edit({ method: event.target.value })}
              className="w-full rounded-xl border border-slate-300/80 bg-white/90 px-3 py-2 text-base text-text-primary outline-none focus:border-primary focus:ring-4 focus:ring-primary/15 disabled:bg-slate-50 sm:text-sm"
            />
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardBody className="flex flex-col gap-4">
          <dl className="flex flex-col gap-2">
            {[
              { label: 'ต้นทุนต่อ 1 สูตร', value: formatCurrency(cost) },
              { label: `ต้นทุนต่อ${yieldUnit?.name ?? 'หน่วย'}`, value: costPerUnit === null ? '-' : formatCurrency(costPerUnit) },
              ...(recipe && output && yieldUnit
                ? [{ label: 'ราคาเฉลี่ยในระบบตอนนี้', value: formatCurrency(output.defaultCost * yieldUnit.factor) }]
                : []),
            ].map((row) => (
              <div key={row.label} className="flex items-baseline justify-between gap-3">
                <dt className="text-sm text-text-primary">{row.label}</dt>
                <dd className="num text-xl font-bold text-text-primary">{row.value}</dd>
              </div>
            ))}
          </dl>
          <p className="text-sm text-text-secondary">
            ต้นทุนต่อหน่วยคิดจากราคาวัตถุดิบวันนี้ ส่วนเมนูอาหารใช้ราคาเฉลี่ยในระบบ ซึ่งปรับทุกครั้งที่บันทึกการทำ
          </p>
          {missingPrices.length > 0 ? (
            <Alert tone="warning">
              <p>ต้นทุนยังไม่ครบ {missingPrices.join(', ')} ยังไม่มีราคาในระบบ</p>
            </Alert>
          ) : null}
          {recipe ? (
            <label className="flex items-center gap-3 text-sm">
              <input
                type="checkbox"
                className="size-5"
                disabled={!canEdit}
                checked={draft.isInUse}
                onChange={(event) => edit({ isInUse: event.target.checked })}
              />
              ยังใช้สูตรนี้อยู่
            </label>
          ) : null}
          {canEdit ? (
            <Button size="lg" onClick={submit} isLoading={isSaving}>
              บันทึกสูตร
            </Button>
          ) : null}
          {recipe?.status === 'ACTIVE' && canProduce ? (
            <Link
              to={`/production?mode=prep&ingredientId=${recipe.ingredientId}`}
              className="text-center text-sm font-medium text-primary hover:underline"
            >
              ทำของตามสูตรนี้
            </Link>
          ) : null}
        </CardBody>
      </Card>
    </div>
  )
}
