import { useMemo, useState } from 'react'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { ingredientsApi } from '@/api/endpoints/ingredients'
import { recipesApi } from '@/api/endpoints/recipes'
import {
  salesApi,
  type PlannedSalesLine,
  type SalesChoice,
  type SalesDeduction,
  type SalesPayload,
} from '@/api/endpoints/sales'
import { unitsApi } from '@/api/endpoints/units'
import { zonesApi } from '@/api/endpoints/zones'
import { getErrorMessage } from '@/api/errors'
import { Alert } from '@/components/Alert'
import { Badge } from '@/components/Badge'
import { Button } from '@/components/Button'
import { Card, CardBody } from '@/components/Card'
import { ErrorState } from '@/components/ErrorState'
import { LoadingState } from '@/components/LoadingState'
import { SearchableSelect } from '@/components/SearchableSelect'
import { Select } from '@/components/Select'
import { useToast } from '@/components/Toast'
import { PERMISSIONS } from '@/constants/permissions'
import { usePermission } from '@/hooks/usePermission'
import { getBaseUnitName } from '@/pages/inventory/components/inventoryFormat'
import { formatCalendarDate } from '@/utils/calendarDate'
import { cn } from '@/utils/cn'
import { formatCurrency, formatFactor, formatNumber } from '@/utils/format'
import { getUnitOptions } from '@/utils/units'

interface SalesReviewProps {
  payload: SalesPayload
  onRecorded: () => void
}

/** Shows what each sold name means and what will be taken from stock; nothing changes until confirmed. */
export function SalesReview({ payload, onRecorded }: SalesReviewProps) {
  const toast = useToast()
  const queryClient = useQueryClient()
  const canSeeRecipes = usePermission(PERMISSIONS.RECIPES_READ)
  const [choices, setChoices] = useState<Record<string, SalesChoice>>({})
  const [editing, setEditing] = useState<string[]>([])
  const [isSaving, setIsSaving] = useState(false)

  const { data: ingredients } = useQuery({ queryKey: ['ingredients'], queryFn: ingredientsApi.list })
  const { data: units } = useQuery({ queryKey: ['units'], queryFn: unitsApi.list })
  const { data: zones } = useQuery({ queryKey: ['zones'], queryFn: zonesApi.list })
  const { data: recipeList } = useQuery({ queryKey: ['recipes'], queryFn: recipesApi.list, enabled: canSeeRecipes })
  const ingredientMap = useMemo(() => new Map((ingredients ?? []).map((row) => [row._id, row])), [ingredients])
  const zoneMap = useMemo(() => new Map((zones ?? []).map((zone) => [zone._id, zone.name])), [zones])

  const request: SalesPayload = {
    ...payload,
    lines: payload.lines.map((line) => (choices[line.name] ? { ...line, choice: choices[line.name] } : line)),
  }
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ['sales', 'preview', request],
    queryFn: () => salesApi.preview(request),
    placeholderData: keepPreviousData,
    // Stock moves while someone reads this screen, so never show an old answer as today's.
    gcTime: 0,
    retry: false,
  })

  const matchOptions = useMemo(
    () => [
      { value: 'IGNORE', label: 'ไม่ต้องตัดสต๊อก (เช่น ค่าส่ง ค่าบริการ)' },
      ...(recipeList?.recipes ?? [])
        .filter((recipe) => recipe.status === 'ACTIVE')
        .map((recipe) => ({ value: `RECIPE:${recipe._id}`, label: `สูตร ${recipe.name}` })),
      ...(ingredients ?? [])
        .filter((ingredient) => ingredient.status === 'ACTIVE')
        .map((ingredient) => ({ value: `INGREDIENT:${ingredient._id}`, label: `ขายเป็นชิ้น ${ingredient.name}` })),
    ],
    [recipeList, ingredients],
  )

  if (!data) {
    return error ? (
      <Alert tone="danger" title="ตรวจยอดขายไม่ได้">
        <p>{getErrorMessage(error)}</p>
      </Alert>
    ) : (
      <LoadingState />
    )
  }
  if (error && !isFetching) {
    return <ErrorState error={error} onRetry={() => void refetch()} />
  }

  const choose = (name: string, value: string) => {
    const [kind, id] = value.split(':')
    if (!value) {
      return
    }
    setChoices((prev) => ({
      ...prev,
      [name]: kind === 'RECIPE' ? { kind, recipeId: id } : kind === 'INGREDIENT' ? { kind, ingredientId: id } : { kind: 'IGNORE' },
    }))
    setEditing((prev) => (prev.includes(name) ? prev : [...prev, name]))
  }
  /** Unit or zone of something sold as is; keeps what the system had worked out for the rest. */
  const refine = (line: PlannedSalesLine, patch: Pick<SalesChoice, 'unitId' | 'zoneId'>) =>
    setChoices((prev) => ({
      ...prev,
      [line.name]: {
        kind: 'INGREDIENT',
        ingredientId: line.ingredientId ?? undefined,
        unitId: line.unitId ?? undefined,
        zoneId: line.zoneId ?? undefined,
        ...patch,
      },
    }))

  const pending = data.deductions.filter((row) => row.coverage === 'COUNT_PENDING')
  const shortages = data.deductions.filter((row) => row.shortage > 0)
  const isBlocked = data.unresolved > 0 || pending.length > 0 || data.existingId !== null
  const unitOf = (row: SalesDeduction) => getBaseUnitName(ingredientMap.get(row.ingredientId), units)

  const save = async () => {
    setIsSaving(true)
    try {
      await salesApi.create(request)
      toast.show('success', `บันทึกยอดขาย ${formatCalendarDate(payload.date)} และตัดสต๊อกแล้ว`)
      onRecorded()
    } catch (saveError) {
      toast.show('error', getErrorMessage(saveError))
    } finally {
      setIsSaving(false)
      await Promise.all(
        ['sales', 'reports', 'inventory', 'stock-movements', 'dashboard'].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
      )
    }
  }

  return (
    <>
      {data.existingId ? (
        <Alert tone="danger" title={`วันที่ ${formatCalendarDate(data.date)} บันทึกยอดขายไปแล้ว`}>
          <p>ถ้าวันที่ผิดให้แก้วันที่ด้านบน ถ้ายอดเดิมผิดให้ยกเลิกยอดเดิมก่อน แล้วค่อยบันทึกใหม่</p>
        </Alert>
      ) : null}

      <h2 className="px-1 text-lg font-semibold text-text-primary">1. ตรวจเมนูที่ขาย</h2>
      <Card className="relative z-10">
        <CardBody>
          <table className="table-stack w-full text-left text-sm">
            <thead className="text-text-secondary">
              <tr>
                <th className="py-2 pr-3 font-semibold">ชื่อในยอดขาย</th>
                <th className="py-2 pr-6 text-right font-semibold">ขายได้</th>
                <th className="py-2 pr-6 text-right font-semibold">ยอดเงิน</th>
                <th className="w-1/2 py-2 font-semibold">ตัดสต๊อกยังไง</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/60">
              {data.lines.map((line) => {
                const isOpen = line.kind === null || editing.includes(line.name)
                const ingredient = line.ingredientId ? ingredientMap.get(line.ingredientId) : undefined
                const unitOptions = getUnitOptions(ingredient, units)
                const unitName = unitOptions.find((option) => option.unitId === line.unitId)?.name ?? unitOptions[0]?.name ?? 'ชิ้น'
                const recipeName = recipeList?.recipes.find((recipe) => recipe._id === line.recipeId)?.name
                const selected =
                  line.kind === 'RECIPE'
                    ? `RECIPE:${line.recipeId ?? ''}`
                    : line.kind === 'INGREDIENT'
                      ? `INGREDIENT:${line.ingredientId ?? ''}`
                      : (line.kind ?? '')
                return (
                  <tr key={line.name} className="align-middle">
                    <td className="py-3 pr-3 font-semibold text-text-primary">{line.name}</td>
                    <td className="num py-3 pr-6 text-right" data-label="ขายได้">
                      {formatNumber(line.quantity)}
                    </td>
                    <td className="num py-3 pr-6 text-right" data-label="ยอดเงิน">
                      {formatCurrency(line.amount)}
                    </td>
                    <td className={cn('py-2', isOpen && 'max-sm:!block')} data-label={isOpen ? undefined : 'ตัดสต๊อก'}>
                      {isOpen ? (
                        <div className="flex flex-col gap-2">
                          <SearchableSelect
                            id={`match-${line.name}`}
                            aria-label={`${line.name} คืออะไร`}
                            placeholder="ไม่รู้จักชื่อนี้ เลือกสูตรหรือของที่ตัด"
                            className={line.kind === null ? 'border-warning ring-2 ring-warning/20' : undefined}
                            options={matchOptions}
                            value={selected}
                            onChange={(event) => choose(line.name, event.target.value)}
                          />
                          {line.kind === 'INGREDIENT' ? (
                            <div className="grid grid-cols-2 gap-2">
                              <Select
                                id={`match-unit-${line.name}`}
                                label="ขาย 1 ตัด 1"
                                options={unitOptions.map((option) => ({ value: option.unitId, label: option.name }))}
                                value={line.unitId ?? ingredient?.baseUnitId ?? ''}
                                onChange={(event) => refine(line, { unitId: event.target.value })}
                              />
                              <Select
                                id={`match-zone-${line.name}`}
                                label="ตัดจากโซน"
                                options={(zones ?? [])
                                  .filter((zone) => zone.status === 'ACTIVE')
                                  .map((zone) => ({ value: zone._id, label: zone.name }))}
                                value={line.zoneId ?? ''}
                                onChange={(event) => refine(line, { zoneId: event.target.value })}
                              />
                            </div>
                          ) : null}
                        </div>
                      ) : (
                        <span className="flex flex-wrap items-center justify-end gap-1 sm:justify-start">
                          {line.kind === 'RECIPE' ? (
                            <Badge color="success">
                              {recipeName && recipeName !== line.name ? `ใช้สูตร ${recipeName}` : 'ตรงกับสูตร'}
                            </Badge>
                          ) : line.kind === 'INGREDIENT' ? (
                            <Badge color="info">ตัดเป็น{unitName} ไม่ต้องมีสูตร</Badge>
                          ) : (
                            <Badge>ไม่ตัดสต๊อก</Badge>
                          )}
                          <button
                            type="button"
                            className="row-action text-primary"
                            aria-label={`เปลี่ยนการตัดสต๊อกของ ${line.name}`}
                            onClick={() => setEditing((prev) => [...prev, line.name])}
                          >
                            เปลี่ยน
                          </button>
                        </span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </CardBody>
      </Card>

      <h2 className="px-1 text-lg font-semibold text-text-primary">2. ของที่จะถูกตัด</h2>
      <Card>
        <CardBody className="sm:overflow-x-auto">
          {data.deductions.length === 0 ? (
            <p className="py-4 text-sm text-text-secondary">ยังไม่มีของที่จะตัด เลือกสูตรให้เมนูด้านบนก่อน</p>
          ) : (
            <table className="table-stack w-full text-left text-sm sm:min-w-[680px]">
              <thead className="text-text-secondary">
                <tr>
                  <th className="py-2 pr-3 font-semibold">วัตถุดิบ</th>
                  <th className="py-2 pr-3 font-semibold">ตัดจากโซน</th>
                  <th className="py-2 pr-3 text-right font-semibold">มีในระบบ</th>
                  <th className="py-2 pr-3 text-right font-semibold">จะตัด</th>
                  <th className="py-2 pr-6 text-right font-semibold">เหลือ</th>
                  <th className="py-2 font-semibold">ผล</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60">
                {data.deductions.map((row) => (
                  <tr key={`${row.ingredientId}|${row.zoneId}`}>
                    <td className="py-3 pr-3 font-semibold text-text-primary">{ingredientMap.get(row.ingredientId)?.name ?? '-'}</td>
                    <td className="py-3 pr-3" data-label="ตัดจากโซน">
                      {zoneMap.get(row.zoneId) ?? '-'}
                    </td>
                    <td className="num py-3 pr-3 text-right" data-label="มีในระบบ">
                      {formatFactor(row.available)} {unitOf(row)}
                    </td>
                    <td className="num py-3 pr-3 text-right font-semibold" data-label="จะตัด">
                      {formatFactor(row.deduct)} {unitOf(row)}
                    </td>
                    <td className="num py-3 pr-6 text-right" data-label="เหลือ">
                      {formatFactor(Math.max(0, row.available - row.deduct))}
                    </td>
                    <td className="py-3" data-label="ผล">
                      {row.coverage === 'COUNTED' ? (
                        <Badge color="info">นับไปแล้ว ไม่ตัดซ้ำ</Badge>
                      ) : row.coverage === 'COUNT_PENDING' ? (
                        <Badge color="danger">ผลนับรออนุมัติ</Badge>
                      ) : row.shortage > 0 ? (
                        <Badge color="warning">
                          ขาด {formatFactor(row.shortage)} {unitOf(row)}
                        </Badge>
                      ) : (
                        <Badge color="success">พอ</Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardBody>
      </Card>

      {pending.length > 0 ? (
        <Alert tone="danger" title="มีผลตรวจนับที่รออนุมัติ">
          <p>ผลนับนั้นนับหลังขายวันนี้แล้ว ให้อนุมัติหรือไม่อนุมัติผลนับก่อน แล้วกลับมาบันทึกยอดขาย จะได้ไม่ตัดซ้ำ</p>
        </Alert>
      ) : null}

      <Card>
        <CardBody className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-[1_1_16rem] flex-col gap-0.5 text-sm">
            <span className="font-semibold text-text-primary">
              {data.unresolved > 0
                ? `เหลือ ${formatNumber(data.unresolved)} ชื่อที่ต้องเลือกว่าตัดอะไร`
                : `ขายได้ ${formatCurrency(data.totalAmount)} ต้นทุนวัตถุดิบ ${formatCurrency(data.totalCost)}`}
            </span>
            <span className="text-text-secondary">
              {data.unresolved > 0
                ? 'เลือกครั้งเดียว ครั้งต่อไประบบจำให้'
                : shortages.length > 0
                  ? `ของขาด ${formatNumber(shortages.length)} รายการ จะตัดเท่าที่มี แล้วแจ้งให้ไปนับของ`
                  : 'ของที่บันทึกตรงนี้ ไม่ต้องไปจ่ายสินค้าซ้ำ'}
            </span>
          </div>
          <Button size="lg" disabled={isBlocked || isFetching} isLoading={isSaving} onClick={() => void save()}>
            ยืนยันและตัดสต๊อก
          </Button>
        </CardBody>
      </Card>
    </>
  )
}
