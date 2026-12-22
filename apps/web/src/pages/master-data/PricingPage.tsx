import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Info, Wand2 } from 'lucide-react'
import { ingredientsApi, type PricingChange } from '@/api/endpoints/ingredients'
import { categoriesApi } from '@/api/endpoints/categories'
import { inventoryApi } from '@/api/endpoints/inventory'
import { unitsApi } from '@/api/endpoints/units'
import { getErrorMessage } from '@/api/errors'
import { Badge } from '@/components/Badge'
import { Button } from '@/components/Button'
import { Card, CardBody } from '@/components/Card'
import { EmptyState } from '@/components/EmptyState'
import { ErrorState } from '@/components/ErrorState'
import { Input } from '@/components/Input'
import { LoadingState } from '@/components/LoadingState'
import { PageHeader } from '@/components/PageHeader'
import { Select } from '@/components/Select'
import { useToast } from '@/components/Toast'
import { usePermission } from '@/hooks/usePermission'
import { PERMISSIONS } from '@/constants/permissions'
import { formatCurrency, formatNumber } from '@/utils/format'
import type { Ingredient } from '@/types/entities'
import { getBaseUnitName } from '@/pages/inventory/components/inventoryFormat'

type Field = 'defaultCost' | 'minimumStock'
type Drafts = Record<string, Partial<Record<Field, string>>>

const round = (value: number) => Math.round(value * 100) / 100
/** 0 means "not set yet", shown as an empty box so the suggestion is visible. */
const savedText = (value: number) => (value > 0 ? String(value) : '')
const isInvalid = (text: string) => text.trim() !== '' && !(Number(text) >= 0)

export function PricingPage() {
  const toast = useToast()
  const queryClient = useQueryClient()
  const canSeeStock = usePermission(PERMISSIONS.INVENTORY_READ)
  const [drafts, setDrafts] = useState<Drafts>({})
  const [search, setSearch] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [show, setShow] = useState<'all' | 'incomplete'>('all')
  const [isSaving, setIsSaving] = useState(false)

  const { data: ingredients, isLoading, error: loadError, refetch } = useQuery({
    queryKey: ['ingredients'],
    queryFn: ingredientsApi.list,
  })
  const { data: categories } = useQuery({ queryKey: ['categories'], queryFn: categoriesApi.list })
  const { data: units } = useQuery({ queryKey: ['units'], queryFn: unitsApi.list })
  const { data: overview } = useQuery({
    queryKey: ['inventory', 'overview'],
    queryFn: inventoryApi.overview,
    enabled: canSeeStock,
  })

  const statsById = useMemo(() => new Map((overview?.rows ?? []).map((row) => [row.ingredientId, row])), [overview])
  const active = useMemo(() => (ingredients ?? []).filter((ingredient) => ingredient.status === 'ACTIVE'), [ingredients])

  const textOf = (ingredient: Ingredient, field: Field) => drafts[ingredient._id]?.[field] ?? savedText(ingredient[field])
  const suggestionOf = (ingredient: Ingredient, field: Field): number | null => {
    const stats = statsById.get(ingredient._id)
    if (field === 'minimumStock') return stats?.suggestedMinimum ?? null
    return stats?.lastPurchaseCost ? round(stats.lastPurchaseCost) : null
  }
  /** Completeness follows what is saved, so a row doesn't vanish from the filter while being typed in. */
  const isComplete = (ingredient: Ingredient) => ingredient.defaultCost > 0 && ingredient.minimumStock > 0

  const setField = (id: string, field: Field, value: string) =>
    setDrafts((prev) => ({ ...prev, [id]: { ...prev[id], [field]: value } }))

  const changes = active.flatMap((ingredient): PricingChange[] => {
    const change: PricingChange = { ingredientId: ingredient._id }
    for (const field of ['defaultCost', 'minimumStock'] as const) {
      const text = drafts[ingredient._id]?.[field]
      if (text !== undefined && !isInvalid(text) && Number(text) !== ingredient[field]) {
        change[field] = Number(text)
      }
    }
    return change.defaultCost !== undefined || change.minimumStock !== undefined ? [change] : []
  })
  const hasInvalid = Object.values(drafts).some((draft) => Object.values(draft).some((text) => isInvalid(text)))

  const keyword = search.trim().toLowerCase()
  const rows = active.filter(
    (ingredient) =>
      (!keyword || ingredient.name.toLowerCase().includes(keyword) || ingredient.code.toLowerCase().includes(keyword)) &&
      (!categoryId || ingredient.categoryId === categoryId) &&
      (show === 'all' || !isComplete(ingredient)),
  )
  const completeCount = active.filter(isComplete).length

  const fillable = rows.flatMap((ingredient) =>
    (['defaultCost', 'minimumStock'] as const).flatMap((field) => {
      const suggestion = suggestionOf(ingredient, field)
      return suggestion !== null && textOf(ingredient, field) === '' ? [{ id: ingredient._id, field, suggestion }] : []
    }),
  )
  const fillSuggestions = () =>
    setDrafts((prev) => {
      const next = { ...prev }
      for (const { id, field, suggestion } of fillable) {
        next[id] = { ...next[id], [field]: String(suggestion) }
      }
      return next
    })

  const save = async () => {
    setIsSaving(true)
    try {
      const { updated } = await ingredientsApi.updatePricing(changes)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['ingredients'] }),
        queryClient.invalidateQueries({ queryKey: ['inventory'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ])
      setDrafts({})
      toast.show('success', `บันทึกแล้ว ${formatNumber(updated)} รายการ`)
    } catch (error) {
      toast.show('error', getErrorMessage(error))
    } finally {
      setIsSaving(false)
    }
  }

  const renderField = (ingredient: Ingredient, field: Field, label: string) => {
    const text = textOf(ingredient, field)
    const suggestion = suggestionOf(ingredient, field)
    return (
      <div className="w-36">
        <Input
          id={`${field}-${ingredient._id}`}
          aria-label={`${label} ${ingredient.name}`}
          type="number"
          min="0"
          step="any"
          placeholder={suggestion !== null ? `แนะนำ ${formatNumber(suggestion)}` : 'ยังไม่ตั้ง'}
          value={text}
          error={isInvalid(text) ? 'ต้องไม่ติดลบ' : undefined}
          onChange={(event) => setField(ingredient._id, field, event.target.value)}
        />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="ตั้งราคาและขั้นต่ำ"
        description="กรอกหลายรายการในหน้าเดียว แล้วบันทึกครั้งเดียว"
        actions={
          <>
            {changes.length > 0 ? (
              <Button variant="secondary" onClick={() => setDrafts({})} disabled={isSaving}>
                ล้างที่แก้ไว้
              </Button>
            ) : null}
            <Button onClick={() => void save()} isLoading={isSaving} disabled={changes.length === 0 || hasInvalid}>
              {changes.length > 0 ? `บันทึก ${formatNumber(changes.length)} รายการ` : 'บันทึกทั้งหมด'}
            </Button>
          </>
        }
      />

      <Card>
        <CardBody className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-1">
            <span className="font-semibold text-text-primary">
              ตั้งค่าครบแล้ว {formatNumber(completeCount)} จาก {formatNumber(active.length)} รายการ
            </span>
            <span className="text-sm text-text-secondary">
              รายการที่ยังไม่มีราคาจะคิดมูลค่าเป็น ฿0 ส่วนรายการที่ไม่มีขั้นต่ำจะไม่ถูกเตือนว่าใกล้หมด
            </span>
          </div>
          <Button variant="secondary" onClick={fillSuggestions} disabled={fillable.length === 0} className="shrink-0">
            <Wand2 className="size-4" />
            {fillable.length > 0 ? `เติมค่าแนะนำ ${formatNumber(fillable.length)} ช่องที่ว่าง` : 'ไม่มีค่าแนะนำให้เติม'}
          </Button>
        </CardBody>
      </Card>

      <div className="grid grid-cols-1 gap-3 sm:max-w-3xl sm:grid-cols-3">
        <Input
          label="ค้นหาวัตถุดิบ"
          type="search"
          placeholder="ชื่อหรือรหัสวัตถุดิบ"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <Select
          label="หมวดหมู่"
          placeholder="ทุกหมวดหมู่"
          options={(categories ?? []).map((category) => ({ value: category._id, label: category.name }))}
          value={categoryId}
          onChange={(event) => setCategoryId(event.target.value)}
        />
        <Select
          label="แสดง"
          options={[
            { value: 'all', label: 'ทั้งหมด' },
            { value: 'incomplete', label: 'เฉพาะที่ยังไม่ครบ' },
          ]}
          value={show}
          onChange={(event) => setShow(event.target.value as 'all' | 'incomplete')}
        />
      </div>

      {isLoading ? (
        <LoadingState />
      ) : loadError && !ingredients ? (
        <ErrorState error={loadError} onRetry={() => void refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState title={show === 'incomplete' && !keyword ? 'ตั้งค่าครบทุกรายการแล้ว' : 'ไม่พบวัตถุดิบที่ค้นหา'} />
      ) : (
        <Card>
          <CardBody className="sm:overflow-x-auto">
            <table className="table-stack w-full text-left text-sm sm:min-w-[760px]">
              <thead className="text-text-secondary">
                <tr>
                  <th className="py-2 pr-3 font-semibold">วัตถุดิบ</th>
                  <th className="py-2 pr-3 font-semibold">ซื้อล่าสุด</th>
                  <th className="py-2 pr-3 font-semibold">ราคาต่อหน่วย (บาท)</th>
                  <th className="py-2 pr-3 font-semibold">ใช้เฉลี่ยต่อวัน</th>
                  <th className="py-2 pr-3 font-semibold">ขั้นต่ำทั้งร้าน</th>
                  <th className="py-2 font-semibold">สถานะ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60">
                {rows.map((ingredient) => {
                  const stats = statsById.get(ingredient._id)
                  return (
                    <tr key={ingredient._id}>
                      <td className="py-2 pr-3">
                        <div className="flex flex-col">
                          <span className="font-medium text-text-primary">{ingredient.name}</span>
                          <span className="text-xs font-normal text-text-secondary">หน่วย: {getBaseUnitName(ingredient, units)}</span>
                        </div>
                      </td>
                      <td className="num py-2 pr-3" data-label="ซื้อล่าสุด">
                        {stats?.lastPurchaseCost ? formatCurrency(stats.lastPurchaseCost) : '-'}
                      </td>
                      <td className="py-2 pr-3" data-label="ราคาต่อหน่วย (บาท)">
                        {renderField(ingredient, 'defaultCost', 'ราคาต่อหน่วยของ')}
                      </td>
                      <td className="num py-2 pr-3" data-label="ใช้เฉลี่ยต่อวัน">
                        {stats?.averageDailyUsage ? formatNumber(stats.averageDailyUsage) : '-'}
                      </td>
                      <td className="py-2 pr-3" data-label="ขั้นต่ำทั้งร้าน">
                        {renderField(ingredient, 'minimumStock', 'ขั้นต่ำของ')}
                      </td>
                      <td className="py-2" data-label="สถานะ">
                        {isComplete(ingredient) ? <Badge color="success">ครบแล้ว</Badge> : <Badge color="warning">ยังไม่ครบ</Badge>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </CardBody>
        </Card>
      )}

      <p className="flex items-start gap-2 text-sm text-text-secondary">
        <Info className="mt-0.5 size-4 shrink-0 text-primary" />
        หลังจากนี้ราคาจะอัปเดตเอง ทุกครั้งที่รับของพร้อมใส่ราคา ระบบจะเฉลี่ยราคาของที่เหลือกับของที่เพิ่งซื้อ ส่วนขั้นต่ำที่แนะนำคิดจากการใช้ประมาณ 5 วัน
      </p>
    </div>
  )
}
