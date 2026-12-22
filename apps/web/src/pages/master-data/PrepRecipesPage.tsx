import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { prepRecipesApi } from '@/api/endpoints/prepRecipes'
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
import { useIngredients, useUnits } from '@/hooks/useMasterData'
import { usePermission } from '@/hooks/usePermission'
import { formatNumber } from '@/utils/format'
import { PrepRecipeEditor } from './components/PrepRecipeEditor'

const NEW = 'new'
/** More recipes than this are found by typing instead of scanning a wall of buttons. */
const MAX_CHIPS = 12

export function PrepRecipesPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const canEdit = usePermission(PERMISSIONS.RECIPES_UPDATE)
  const [isDirty, setIsDirty] = useState(false)
  const [leavingTo, setLeavingTo] = useState<string | null>(null)
  const { data: recipes, isLoading, error, refetch } = useQuery({ queryKey: ['prep-recipes'], queryFn: prepRecipesApi.list })
  const { rows: ingredients, nameOf } = useIngredients()
  const { rows: units } = useUnits()

  if (isLoading || !ingredients || !units) {
    return <LoadingState />
  }
  if (!recipes) {
    return <ErrorState error={error} onRetry={() => void refetch()} />
  }

  const requested = searchParams.get('id')
  const selected = recipes.find((recipe) => recipe._id === requested) ?? (requested === NEW ? undefined : recipes[0])
  const isNew = canEdit && !selected

  const open = (id: string) => {
    setIsDirty(false)
    setLeavingTo(null)
    setSearchParams({ id }, { replace: true })
  }
  const requestOpen = (id: string) => (isDirty ? setLeavingTo(id) : open(id))
  const options = recipes.map((recipe) => ({
    value: recipe._id,
    label: `${nameOf(recipe.ingredientId)}${recipe.status === 'ACTIVE' ? '' : ' (เลิกใช้)'}`,
  }))

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="สูตรซอสและของเตรียม"
        description="น้ำจิ้ม น้ำพริก น้ำซุปที่ครัวทำเก็บไว้ ใส่สูตรไว้แล้วเมนูที่ใช้จะมีต้นทุนตามจริง"
        actions={
          canEdit ? (
            <Button variant="secondary" onClick={() => requestOpen(NEW)}>
              <Plus className="size-4" />
              เพิ่มสูตร
            </Button>
          ) : null
        }
      />

      {recipes.length > MAX_CHIPS ? (
        <div className="relative z-20 sm:max-w-md">
          <SearchableSelect
            id="prep-recipe-picker"
            label={`เลือกสูตร (${formatNumber(recipes.length)} สูตร)`}
            options={options}
            value={selected?._id ?? ''}
            onChange={(event) => requestOpen(event.target.value)}
          />
        </div>
      ) : recipes.length > 0 ? (
        <ChipGroup label="เลือกสูตร" options={options} value={selected?._id ?? null} onChange={requestOpen} />
      ) : null}

      {selected || isNew ? (
        <PrepRecipeEditor
          key={selected?._id ?? NEW}
          recipe={selected}
          recipes={recipes}
          ingredients={ingredients}
          units={units}
          canEdit={canEdit}
          onDirtyChange={setIsDirty}
          onSaved={open}
        />
      ) : (
        <Card>
          <EmptyState title="ยังไม่มีสูตรซอสหรือของเตรียม" description="เมื่อมีคนใส่สูตรแล้ว จะเห็นต้นทุนที่นี่" />
        </Card>
      )}

      <ConfirmDialog
        isOpen={leavingTo !== null}
        title="ยังไม่ได้บันทึกสูตรนี้"
        message="เปิดสูตรอื่นตอนนี้ สิ่งที่แก้ไว้จะหายไป"
        confirmLabel="ทิ้งที่แก้ไว้"
        cancelLabel="กลับไปแก้ต่อ"
        danger
        onConfirm={() => leavingTo && open(leavingTo)}
        onCancel={() => setLeavingTo(null)}
      />
    </div>
  )
}
