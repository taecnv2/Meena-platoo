import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { inventoryApi } from '@/api/endpoints/inventory'
import { productionApi } from '@/api/endpoints/production'
import { Alert } from '@/components/Alert'
import { Button } from '@/components/Button'
import { Card, CardBody, CardHeader } from '@/components/Card'
import { EmptyState } from '@/components/EmptyState'
import { ErrorState } from '@/components/ErrorState'
import { IngredientAdder } from '@/components/IngredientAdder'
import { Input } from '@/components/Input'
import { LoadingState } from '@/components/LoadingState'
import { SearchableSelect } from '@/components/SearchableSelect'
import { Select } from '@/components/Select'
import { PERMISSIONS } from '@/constants/permissions'
import { usePermission } from '@/hooks/usePermission'
import { useSaveAction } from '@/hooks/useSaveAction'
import type { Ingredient, Unit, Zone } from '@/types/entities'
import { cn } from '@/utils/cn'
import { formatCurrency, formatFactor } from '@/utils/format'
import { EMPTY_PREP_DRAFT, planPrepBatch, type PrepDraft, type PrepLine } from './prepBatch'

interface PrepBatchFormProps {
  zones: Zone[]
  ingredients: Ingredient[]
  units: Unit[]
  /** Opens with the recipe that makes this. */
  initialIngredientId: string | null
}

/** Making a sauce or broth by its recipe: pick it, say how many times, correct what differed. */
export function PrepBatchForm({ zones, ingredients, units, initialIngredientId }: PrepBatchFormProps) {
  const canReadInventory = usePermission(PERMISSIONS.INVENTORY_READ)
  const canReadRecipes = usePermission(PERMISSIONS.RECIPES_READ)
  const [zoneId, setZoneId] = useState(() => (zones.find((zone) => zone.type === 'KITCHEN') ?? zones[0])?._id ?? '')
  const [pickedId, setPickedId] = useState<string | null>(null)
  const [draft, setDraft] = useState<PrepDraft>(EMPTY_PREP_DRAFT)
  const [remark, setRemark] = useState('')
  const byId = useMemo(() => new Map(ingredients.map((row) => [row._id, row])), [ingredients])

  const { data: recipes, isLoading, error, refetch } = useQuery({ queryKey: ['prep-recipes', 'in-use'], queryFn: productionApi.recipes })
  const { data: balanceRows } = useQuery({
    queryKey: ['inventory', 'balances', zoneId],
    queryFn: () => inventoryApi.balances({ zoneId }),
    enabled: canReadInventory && Boolean(zoneId),
  })
  const balances = useMemo(() => balanceRows && new Map(balanceRows.map((row) => [row.ingredientId, row.quantity])), [balanceRows])

  const pick = (id: string) => {
    setPickedId(id)
    setDraft(EMPTY_PREP_DRAFT)
  }

  const { run: save, isSaving } = useSaveAction({
    action: productionApi.createPrep,
    success: (batch) => `บันทึกแล้ว ${batch.code}`,
    changed: ['stockChanged'],
    onSuccess: () => {
      // Back to the picker: a form left filled in invites saving the same batch twice.
      pick('')
      setRemark('')
    },
  })

  if (isLoading) {
    return <LoadingState />
  }
  if (!recipes) {
    return <ErrorState error={error} onRetry={() => void refetch()} />
  }
  if (recipes.length === 0) {
    return (
      <Card>
        <EmptyState
          title="ยังไม่มีสูตรซอสหรือของเตรียม"
          description="ใส่สูตรไว้ครั้งเดียว ครั้งต่อไปแค่บอกว่าทำกี่สูตร"
          action={
            canReadRecipes ? (
              <Link to="/master-data/prep-recipes" className="font-medium text-primary hover:underline">
                ไปหน้าสูตรซอสและของเตรียม
              </Link>
            ) : undefined
          }
        />
      </Card>
    )
  }

  const recipe = recipes.find((row) => (pickedId === null ? row.ingredientId === initialIngredientId : row._id === pickedId))
  const picker = (
    <SearchableSelect
      id="prep-recipe"
      label="ทำอะไร"
      placeholder="เลือกสูตร"
      options={recipes.map((row) => ({ value: row._id, label: byId.get(row.ingredientId)?.name ?? '-' }))}
      value={recipe?._id ?? ''}
      onChange={(event) => pick(event.target.value)}
    />
  )
  if (!recipe) {
    return (
      <Card className="relative z-10">
        <CardHeader>
          <h2 className="font-semibold text-text-primary">บันทึกการทำตามสูตร</h2>
        </CardHeader>
        <CardBody className="sm:max-w-md">{picker}</CardBody>
      </Card>
    )
  }

  const plan = planPrepBatch(recipe, draft, byId, units, balances)
  const yieldUnit = units.find((unit) => unit._id === recipe.yieldUnitId)?.name ?? ''
  const shortNames = plan.lines.filter((line) => line.isShort).map((line) => line.name)
  const edit = (patch: Partial<PrepDraft>) => setDraft((prev) => ({ ...prev, ...patch }))

  const submit = () =>
    void save({
      zoneId,
      prepRecipeId: recipe._id,
      batches: Number(draft.batches),
      lines: plan.lines
        .filter((line) => Number(line.quantity) > 0)
        .map((line) => ({ ingredientId: line.ingredientId, quantity: Number(line.quantity), unitId: line.unit?.unitId ?? '' })),
      outputQuantity: Number(plan.output.quantity),
      outputUnitId: recipe.yieldUnitId,
      remark: remark.trim() || undefined,
    })

  return (
    <Card className="relative z-10">
      <CardHeader>
        <h2 className="font-semibold text-text-primary">บันทึกการทำตามสูตร</h2>
      </CardHeader>
      <CardBody className="flex flex-col gap-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {picker}
          <Input
            id="prep-batches"
            label="ทำกี่สูตร"
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            value={draft.batches}
            error={Number(draft.batches) > 0 ? undefined : 'ใส่จำนวนที่มากกว่า 0'}
            hint={`1 สูตรได้ ${formatFactor(recipe.yieldQuantity)} ${yieldUnit} ครึ่งสูตรใส่ 0.5`}
            // A new size starts again from the recipe; figures typed for the old size would be wrong.
            onChange={(event) => edit({ batches: event.target.value, used: {}, output: null })}
          />
          <Select
            id="prep-zone"
            label="ทำที่โซน"
            options={zones.map((zone) => ({ value: zone._id, label: zone.name }))}
            value={zoneId}
            onChange={(event) => setZoneId(event.target.value)}
          />
        </div>

        {recipe.method ? (
          <Alert title="วิธีทำ">
            <p className="whitespace-pre-line">{recipe.method}</p>
          </Alert>
        ) : null}

        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold text-text-primary">ใช้จริงเท่าไร (ตัดออกจากสต๊อก)</h3>
          <p className="text-sm text-text-secondary">ระบบใส่ตามสูตรให้แล้ว แก้เฉพาะที่ใช้ไม่เท่าสูตร ไม่ได้ใช้ใส่ 0</p>
          <ul className="flex flex-col divide-y divide-slate-200/60">
            {plan.lines.map((line) => (
              <PrepLineRow
                key={line.ingredientId}
                line={line}
                onChange={(quantity) => edit({ used: { ...draft.used, [line.ingredientId]: quantity } })}
              />
            ))}
          </ul>
          <div className="sm:max-w-sm">
            <IngredientAdder
              ingredients={ingredients}
              excludeIds={[recipe.ingredientId, ...plan.lines.map((line) => line.ingredientId)]}
              label="ใส่อย่างอื่นเพิ่มจากสูตร"
              onAdd={(ingredient) => edit({ extraIds: [...draft.extraIds, ingredient._id] })}
            />
          </div>
        </section>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            id="prep-output"
            label={`ได้จริงกี่${yieldUnit} (เพิ่มเข้าสต๊อก)`}
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            value={plan.output.quantity}
            error={plan.output.isInvalid ? 'ใส่จำนวนที่มากกว่า 0' : undefined}
            hint={`ตามสูตรควรได้ ${formatFactor(plan.output.standard)} ${yieldUnit}`}
            onChange={(event) => edit({ output: event.target.value })}
          />
          <Input id="prep-remark" label="หมายเหตุ (ถ้ามี)" value={remark} maxLength={500} onChange={(event) => setRemark(event.target.value)} />
        </div>

        <p className="text-sm text-text-secondary">
          ต้นทุนวัตถุดิบ <strong className="num text-text-primary">{formatCurrency(plan.cost)}</strong>
          {plan.costPerUnit !== null ? (
            <>
              {' '}
              ตก{yieldUnit}ละ <strong className="num text-text-primary">{formatCurrency(plan.costPerUnit)}</strong>
            </>
          ) : null}
        </p>
        {plan.missingPrices.length > 0 ? (
          <Alert tone="warning">
            <p>ต้นทุนยังไม่ครบ {plan.missingPrices.join(', ')} ยังไม่มีราคาในระบบ</p>
          </Alert>
        ) : null}
        {shortNames.length > 0 ? (
          <Alert tone="danger">
            <p>ของในโซนนี้ไม่พอ: {shortNames.join(', ')} เบิกหรือโอนของมาก่อน หรือลดจำนวนที่ทำ</p>
          </Alert>
        ) : null}
        <Button size="lg" className="self-start" disabled={!plan.isValid || !zoneId} isLoading={isSaving} onClick={submit}>
          บันทึกและตัดสต๊อก
        </Button>
      </CardBody>
    </Card>
  )
}

function PrepLineRow({ line, onChange }: { line: PrepLine; onChange: (quantity: string) => void }) {
  const unitName = line.unit?.name ?? ''
  const hasError = line.isShort || line.isInvalid
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5">
      <span className="flex min-w-40 flex-1 flex-col">
        <span className="font-semibold text-text-primary">{line.name}</span>
        <span className={cn('text-sm', line.isShort ? 'font-medium text-red-700' : 'text-text-secondary')}>
          {[
            line.standard === null ? 'ไม่อยู่ในสูตร' : `ตามสูตร ${formatFactor(line.standard)} ${unitName}`,
            line.available === null ? null : `มีในโซน ${formatFactor(line.available)}`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </span>
      <span className="flex items-center gap-2">
        <input
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          aria-label={`ใช้ ${line.name} จริง (${unitName})`}
          aria-invalid={hasError || undefined}
          value={line.quantity}
          onChange={(event) => onChange(event.target.value)}
          className={cn(
            'num h-11 w-28 rounded-xl border bg-white/90 px-3 text-right text-base font-semibold outline-none focus:border-primary focus:ring-4 focus:ring-primary/15',
            hasError ? 'border-danger' : 'border-slate-300/80',
          )}
        />
        <span className="w-16 text-sm text-text-secondary">{unitName}</span>
      </span>
    </li>
  )
}
