import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { Info, Wand2 } from 'lucide-react'
import { ingredientsApi } from '@/api/endpoints/ingredients'
import { inventoryApi } from '@/api/endpoints/inventory'
import { Badge } from '@/components/Badge'
import { Button } from '@/components/Button'
import { Card, CardBody } from '@/components/Card'
import { ChipGroup } from '@/components/ChipGroup'
import { EmptyState } from '@/components/EmptyState'
import { ErrorState } from '@/components/ErrorState'
import { Input } from '@/components/Input'
import { LoadingState } from '@/components/LoadingState'
import { PageHeader } from '@/components/PageHeader'
import { Select } from '@/components/Select'
import { WAREHOUSE_ZONE_CODE } from '@/constants/zones'
import { PERMISSIONS } from '@/constants/permissions'
import { useCategories, useIngredients, useUnits, useZones } from '@/hooks/useMasterData'
import { usePermission } from '@/hooks/usePermission'
import { useSaveAction } from '@/hooks/useSaveAction'
import { useAccessibleZoneIds } from '@/hooks/useZoneAccess'
import type { Ingredient } from '@/types/entities'
import { formatNumber, formatQuantity } from '@/utils/format'
import { getBaseUnitName } from '@/utils/ingredientFormat'
import { exceedsRestaurantMinimum, totalZoneMinimum, zoneMinimumOf, zoneStatus } from '@/utils/zoneMinimum'

type Show = 'used' | 'set' | 'all'

const isInvalid = (text: string) => text.trim() !== '' && !(Number(text) >= 0)

/** What each zone should keep at least, typed for many items at once. */
export function ZoneMinimumsPage() {
  const canSeeStock = usePermission(PERMISSIONS.INVENTORY_READ)
  const accessibleZoneIds = useAccessibleZoneIds()
  const [searchParams, setSearchParams] = useSearchParams()
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [search, setSearch] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [show, setShow] = useState<Show>('used')

  const { rows: ingredients, isLoading, error, refetch } = useIngredients({ fresh: true })
  const { rows: zones, nameOf: zoneName } = useZones()
  const { rows: categories } = useCategories()
  const { rows: units } = useUnits()

  const zoneOptions = (zones ?? [])
    .filter(
      (zone) =>
        zone.status === 'ACTIVE' &&
        zone.code !== WAREHOUSE_ZONE_CODE &&
        (!accessibleZoneIds || accessibleZoneIds.includes(zone._id)),
    )
    .map((zone) => ({ value: zone._id, label: zone.name }))
  const zoneId = zoneOptions.find((zone) => zone.value === searchParams.get('zone'))?.value ?? zoneOptions[0]?.value ?? ''

  const { data: usage } = useQuery({
    queryKey: ['inventory', 'zone-usage', zoneId],
    queryFn: () => inventoryApi.zoneUsage(zoneId),
    enabled: canSeeStock && zoneId !== '',
  })
  const { data: overview } = useQuery({
    queryKey: ['inventory', 'overview'],
    queryFn: inventoryApi.overview,
    enabled: canSeeStock,
  })
  const usageById = useMemo(() => new Map((usage ?? []).map((row) => [row.ingredientId, row])), [usage])
  const quantityById = useMemo(
    () =>
      new Map(
        (overview?.rows ?? []).map((row) => [row.ingredientId, row.zones.find((zone) => zone.zoneId === zoneId)?.quantity ?? 0]),
      ),
    [overview, zoneId],
  )

  const active = useMemo(() => (ingredients ?? []).filter((ingredient) => ingredient.status === 'ACTIVE'), [ingredients])
  const savedOf = (ingredient: Ingredient) => zoneMinimumOf(ingredient, zoneId)
  const textOf = (ingredient: Ingredient) => drafts[ingredient._id] ?? (savedOf(ingredient) > 0 ? String(savedOf(ingredient)) : '')
  const isUsedHere = (ingredient: Ingredient) =>
    usageById.has(ingredient._id) || (quantityById.get(ingredient._id) ?? 0) > 0 || savedOf(ingredient) > 0

  const changes = active.flatMap((ingredient) => {
    const text = drafts[ingredient._id]
    return text !== undefined && !isInvalid(text) && Number(text) !== savedOf(ingredient)
      ? [{ ingredientId: ingredient._id, minimumStock: Number(text) }]
      : []
  })
  const hasInvalid = Object.values(drafts).some(isInvalid)

  const keyword = search.trim().toLowerCase()
  const rows = active.filter(
    (ingredient) =>
      (!keyword || ingredient.name.toLowerCase().includes(keyword) || ingredient.code.toLowerCase().includes(keyword)) &&
      (!categoryId || ingredient.categoryId === categoryId) &&
      // Searching looks everywhere, so an item new to this zone can be found.
      (keyword !== '' || show === 'all' || (show === 'set' ? savedOf(ingredient) > 0 : isUsedHere(ingredient))),
  )
  const setCount = active.filter((ingredient) => savedOf(ingredient) > 0).length
  const fillable = rows.flatMap((ingredient) => {
    const suggestion = usageById.get(ingredient._id)?.suggestedMinimum
    return suggestion && textOf(ingredient) === '' ? [[ingredient._id, String(suggestion)] as const] : []
  })

  const { run: save, isSaving } = useSaveAction({
    action: () => ingredientsApi.updateZoneMinimums(zoneId, changes),
    success: ({ updated }) => `บันทึกขั้นต่ำของ ${zoneName(zoneId)} แล้ว ${formatNumber(updated)} รายการ`,
    changed: ['ingredientsChanged'],
    onSuccess: () => setDrafts({}),
  })

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="ขั้นต่ำแยกตามโซน"
        description="ของในโซนลดลงถึงเลขนี้เมื่อไร ระบบเตือนคนในโซนให้เบิกเพิ่ม"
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

      {isLoading || !zones ? (
        <LoadingState />
      ) : !ingredients ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : zoneOptions.length === 0 ? (
        <Card>
          <EmptyState title="ไม่มีโซนให้ตั้ง" description="คลังสินค้าหลักใช้ขั้นต่ำทั้งร้าน ตั้งได้ที่หน้า ตั้งราคาและขั้นต่ำ" />
        </Card>
      ) : (
        <>
          <ChipGroup
            label="โซน"
            options={zoneOptions}
            value={zoneId}
            onChange={(value) => {
              // Typed numbers belong to the zone they were typed for.
              if (value !== zoneId && (Object.keys(drafts).length === 0 || changes.length === 0)) {
                setDrafts({})
                setSearchParams({ zone: value }, { replace: true })
              }
            }}
          />
          {changes.length > 0 ? (
            <p className="text-sm text-text-secondary">บันทึกหรือล้างที่แก้ไว้ก่อน จึงจะเปลี่ยนโซนได้</p>
          ) : null}

          <Card>
            <CardBody className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-col gap-1">
                <span className="font-semibold text-text-primary">
                  {zoneName(zoneId)} ตั้งไว้แล้ว {formatNumber(setCount)} รายการ
                </span>
                <span className="text-sm text-text-secondary">
                  ค่าแนะนำคือพอใช้ 2 วันติดกันที่ใช้มากที่สุด รายการที่ไม่ตั้ง ระบบยังเตือนเมื่อของเหลือไม่ถึง 2 วัน
                </span>
              </div>
              <Button
                variant="secondary"
                className="shrink-0"
                disabled={fillable.length === 0}
                onClick={() => setDrafts((prev) => ({ ...prev, ...Object.fromEntries(fillable) }))}
              >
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
                { value: 'used', label: 'ของที่ใช้ในโซนนี้' },
                { value: 'set', label: 'เฉพาะที่ตั้งไว้แล้ว' },
                { value: 'all', label: 'วัตถุดิบทั้งหมด' },
              ]}
              value={show}
              onChange={(event) => setShow(event.target.value as Show)}
            />
          </div>

          {rows.length === 0 ? (
            <Card>
              <EmptyState
                title={keyword ? 'ไม่พบวัตถุดิบที่ค้นหา' : 'ยังไม่มีรายการ'}
                description={keyword ? undefined : 'ค้นหาชื่อวัตถุดิบ หรือเลือกแสดงวัตถุดิบทั้งหมด'}
              />
            </Card>
          ) : (
            <Card>
              <CardBody className="sm:overflow-x-auto">
                <table className="table-stack w-full text-left text-sm sm:min-w-[620px]">
                  <thead className="text-text-secondary">
                    <tr>
                      <th className="py-2 pr-3 font-semibold">วัตถุดิบ</th>
                      <th className="py-2 pr-3 font-semibold">เหลือในโซน</th>
                      <th className="py-2 pr-3 font-semibold">โซนนี้ใช้ต่อวัน</th>
                      <th className="py-2 pr-3 font-semibold">ขั้นต่ำของโซน</th>
                      <th className="py-2 font-semibold">ขั้นต่ำทั้งร้าน</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60">
                    {rows.map((ingredient) => {
                      const unit = getBaseUnitName(ingredient, units)
                      const stats = usageById.get(ingredient._id)
                      const quantity = quantityById.get(ingredient._id) ?? 0
                      const text = textOf(ingredient)
                      const typed = isInvalid(text) ? 0 : Number(text)
                      return (
                        <tr key={ingredient._id}>
                          <td className="py-2 pr-3">
                            <span className="flex flex-col">
                              <span className="font-medium text-text-primary">{ingredient.name}</span>
                              <span className="text-xs font-normal text-text-secondary">หน่วย: {unit}</span>
                            </span>
                          </td>
                          <td className="py-2 pr-3" data-label="เหลือในโซน">
                            <span className="inline-flex flex-wrap items-center justify-end gap-2">
                              <span className="num">{overview ? formatNumber(quantity) : '-'}</span>
                              {overview && savedOf(ingredient) > 0 && zoneStatus(quantity, savedOf(ingredient)) !== 'NORMAL' ? (
                                <Badge color={quantity <= 0 ? 'danger' : 'warning'}>{quantity <= 0 ? 'หมด' : 'ถึงขั้นต่ำ'}</Badge>
                              ) : null}
                            </span>
                          </td>
                          <td className="num py-2 pr-3" data-label="โซนนี้ใช้ต่อวัน">
                            {stats && stats.averageDailyUsage > 0 ? formatNumber(stats.averageDailyUsage) : '-'}
                          </td>
                          <td className="py-2 pr-3" data-label="ขั้นต่ำของโซน">
                            <div className="w-36">
                              <Input
                                id={`zone-minimum-${ingredient._id}`}
                                aria-label={`ขั้นต่ำของ ${ingredient.name} ใน ${zoneName(zoneId)}`}
                                type="number"
                                min="0"
                                step="any"
                                placeholder={stats?.suggestedMinimum ? `แนะนำ ${formatNumber(stats.suggestedMinimum)}` : 'ยังไม่ตั้ง'}
                                value={text}
                                error={isInvalid(text) ? 'ต้องไม่ติดลบ' : undefined}
                                onChange={(event) => setDrafts((prev) => ({ ...prev, [ingredient._id]: event.target.value }))}
                              />
                            </div>
                          </td>
                          <td className="py-2" data-label="ขั้นต่ำทั้งร้าน">
                            <span className="flex flex-col">
                              <span className="num">{ingredient.minimumStock > 0 ? formatNumber(ingredient.minimumStock) : 'ยังไม่ตั้ง'}</span>
                              {exceedsRestaurantMinimum(ingredient, zoneId, typed) ? (
                                <span className="text-xs text-amber-700">
                                  ทุกโซนรวม {formatQuantity(totalZoneMinimum(ingredient, zoneId, typed), unit)} มากกว่าทั้งร้าน
                                </span>
                              ) : null}
                            </span>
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
            ขั้นต่ำของโซนใช้เตือนให้เบิก ส่วนขั้นต่ำทั้งร้านใช้เตือนให้สั่งซื้อ ใส่ 0 หรือลบเลขออกเพื่อเลิกใช้
          </p>
        </>
      )}
    </div>
  )
}
