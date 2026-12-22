import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { recipesApi } from '@/api/endpoints/recipes'
import { Alert } from '@/components/Alert'
import { Button } from '@/components/Button'
import { Card } from '@/components/Card'
import { ChipGroup } from '@/components/ChipGroup'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { EmptyState } from '@/components/EmptyState'
import { ErrorState } from '@/components/ErrorState'
import { LoadingState } from '@/components/LoadingState'
import { PageHeader } from '@/components/PageHeader'
import { SearchableSelect } from '@/components/SearchableSelect'
import { PERMISSIONS } from '@/constants/permissions'
import { usePermission } from '@/hooks/usePermission'
import { formatNumber } from '@/utils/format'
import { useIngredients, useUnits } from '@/hooks/useMasterData'
import { RecipeEditor } from './components/RecipeEditor'

const NEW = 'new'
/** More dishes than this are found by typing instead of scanning a wall of buttons. */
const MAX_CHIPS = 12

export function RecipesPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const canEdit = usePermission(PERMISSIONS.RECIPES_UPDATE)
  const [isDirty, setIsDirty] = useState(false)
  const [leavingTo, setLeavingTo] = useState<string | null>(null)

  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['recipes'], queryFn: recipesApi.list })
  const { rows: ingredients } = useIngredients()
  const { rows: units } = useUnits()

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
