import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { categoriesApi } from '@/api/endpoints/categories'
import { ingredientsApi } from '@/api/endpoints/ingredients'
import { procurementApi, type ProcurementSettings, type PurchasingRules } from '@/api/endpoints/procurement'
import { suppliersApi } from '@/api/endpoints/suppliers'
import { getErrorMessage } from '@/api/errors'
import { Button } from '@/components/Button'
import { Card, CardBody } from '@/components/Card'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { EmptyState } from '@/components/EmptyState'
import { ErrorState } from '@/components/ErrorState'
import { Input } from '@/components/Input'
import { LoadingState } from '@/components/LoadingState'
import { PageHeader } from '@/components/PageHeader'
import { Select } from '@/components/Select'
import { useToast } from '@/components/Toast'
import type { Ingredient } from '@/types/entities'
import { formatNumber } from '@/utils/format'

/** Everything is kept as typed text until it is saved. */
interface RuleForm {
  preferredSupplierId: string
  leadTimeDays: string
  trackExpiry: boolean
  shelfLifeDays: string
}

const savedRules = (ingredient: Ingredient): RuleForm => ({
  preferredSupplierId: ingredient.preferredSupplierId ?? '',
  leadTimeDays: String(ingredient.leadTimeDays ?? 1),
  trackExpiry: ingredient.trackExpiry ?? false,
  shelfLifeDays: ingredient.shelfLifeDays ? String(ingredient.shelfLifeDays) : '',
})

const isWholeNumber = (text: string, min: number, max: number) =>
  text.trim() !== '' && Number.isInteger(Number(text)) && Number(text) >= min && Number(text) <= max

const leadTimeError = (form: RuleForm) => (isWholeNumber(form.leadTimeDays, 0, 60) ? undefined : 'ใส่ 0-60')
const shelfLifeError = (form: RuleForm) =>
  !form.trackExpiry || isWholeNumber(form.shelfLifeDays, 1, 1095) ? undefined : 'ใส่จำนวนวัน'

export function OrderSetupPage() {
  const toast = useToast()
  const queryClient = useQueryClient()
  const [drafts, setDrafts] = useState<Record<string, Partial<RuleForm>>>({})
  const [globalDraft, setGlobalDraft] = useState<Partial<Record<keyof ProcurementSettings, string>>>({})
  const [search, setSearch] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [show, setShow] = useState<'all' | 'tracked' | 'noSupplier'>('all')
  const [isConfirming, setIsConfirming] = useState(false)
  const [isSaving, setIsSaving] = useState(false)

  const { data: ingredients, isLoading, error, refetch } = useQuery({ queryKey: ['ingredients'], queryFn: ingredientsApi.list })
  const { data: settings } = useQuery({ queryKey: ['procurement', 'settings'], queryFn: procurementApi.settings })
  const { data: categories } = useQuery({ queryKey: ['categories'], queryFn: categoriesApi.list })
  const { data: suppliers } = useQuery({ queryKey: ['suppliers'], queryFn: suppliersApi.list, retry: false })

  const active = useMemo(() => (ingredients ?? []).filter((ingredient) => ingredient.status === 'ACTIVE'), [ingredients])
  const formOf = (ingredient: Ingredient): RuleForm => ({ ...savedRules(ingredient), ...drafts[ingredient._id] })
  const setRule = (id: string, patch: Partial<RuleForm>) => setDrafts((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }))
  const supplierOptionsFor = (selectedId: string) =>
    (suppliers ?? [])
      .filter((supplier) => supplier.status === 'ACTIVE' || supplier._id === selectedId)
      .map((supplier) => ({ value: supplier._id, label: supplier.name }))

  const changed = active.filter((ingredient) => {
    const saved = savedRules(ingredient)
    const form = formOf(ingredient)
    return (Object.keys(saved) as Array<keyof RuleForm>).some((key) => saved[key] !== form[key])
  })
  const turnedOff = changed.filter((ingredient) => ingredient.trackExpiry && !formOf(ingredient).trackExpiry)

  const globalText = (key: keyof ProcurementSettings) => globalDraft[key] ?? (settings ? String(settings[key]) : '')
  const globalErrors = {
    priceAlertPercent:
      Number(globalText('priceAlertPercent')) >= 1 && Number(globalText('priceAlertPercent')) <= 500 ? undefined : 'ใส่ 1-500',
    expiryWarningDays: isWholeNumber(globalText('expiryWarningDays'), 0, 60) ? undefined : 'ใส่ 0-60',
  }
  const globalChanges = settings
    ? (Object.keys(settings) as Array<keyof ProcurementSettings>).filter((key) => Number(globalText(key)) !== settings[key])
    : []
  const hasErrors =
    changed.some((ingredient) => leadTimeError(formOf(ingredient)) || shelfLifeError(formOf(ingredient))) ||
    globalChanges.some((key) => globalErrors[key])
  const changeCount = changed.length + globalChanges.length

  const keyword = search.trim().toLowerCase()
  // Filters follow what is saved, so a row doesn't vanish while it is being edited.
  const rows = active.filter(
    (ingredient) =>
      (!keyword || ingredient.name.toLowerCase().includes(keyword) || ingredient.code.toLowerCase().includes(keyword)) &&
      (!categoryId || ingredient.categoryId === categoryId) &&
      (show === 'all' || (show === 'tracked' ? ingredient.trackExpiry : !ingredient.preferredSupplierId)),
  )

  const save = async () => {
    setIsSaving(true)
    try {
      const items = changed.map((ingredient) => {
        const form = formOf(ingredient)
        const rules: PurchasingRules = {
          preferredSupplierId: form.preferredSupplierId || null,
          leadTimeDays: Number(form.leadTimeDays),
          trackExpiry: form.trackExpiry,
          shelfLifeDays: isWholeNumber(form.shelfLifeDays, 1, 1095) ? Number(form.shelfLifeDays) : null,
        }
        return { ingredientId: ingredient._id, ...rules }
      })
      await procurementApi.updateSettings({
        ...Object.fromEntries(globalChanges.map((key) => [key, Number(globalText(key))])),
        ...(items.length > 0 ? { items } : {}),
      })
      await Promise.all(
        ['ingredients', 'procurement', 'inventory'].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
      )
      setDrafts({})
      setGlobalDraft({})
      toast.show('success', 'บันทึกการตั้งค่าแล้ว')
    } catch (saveError) {
      toast.show('error', getErrorMessage(saveError))
    } finally {
      setIsSaving(false)
      setIsConfirming(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="ตั้งค่าการสั่งซื้อและวันหมดอายุ"
        description="ตั้งครั้งเดียว ระบบจะใช้คิดว่าควรสั่งอะไรเมื่อไหร่ และเตือนก่อนของหมดอายุ"
        actions={
          <Button
            onClick={() => (turnedOff.length > 0 ? setIsConfirming(true) : void save())}
            isLoading={isSaving}
            disabled={changeCount === 0 || hasErrors}
          >
            {changeCount > 0 ? `บันทึก ${formatNumber(changeCount)} รายการ` : 'บันทึกทั้งหมด'}
          </Button>
        }
      />

      <Card>
        <CardBody className="grid grid-cols-1 gap-4 sm:max-w-2xl sm:grid-cols-2">
          <Input
            id="price-alert"
            label="เตือนเมื่อราคาแพงขึ้นตั้งแต่ (%)"
            type="number"
            min="1"
            value={globalText('priceAlertPercent')}
            hint="เทียบกับราคาเฉลี่ย 3 ครั้งก่อนของเจ้าเดียวกัน"
            error={settings ? globalErrors.priceAlertPercent : undefined}
            onChange={(event) => setGlobalDraft((prev) => ({ ...prev, priceAlertPercent: event.target.value }))}
          />
          <Input
            id="expiry-warning"
            label="เตือนก่อนหมดอายุ (วัน)"
            type="number"
            min="0"
            value={globalText('expiryWarningDays')}
            hint="แจ้งเตือนทุกเช้าตั้งแต่ 7 โมง"
            error={settings ? globalErrors.expiryWarningDays : undefined}
            onChange={(event) => setGlobalDraft((prev) => ({ ...prev, expiryWarningDays: event.target.value }))}
          />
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
            { value: 'tracked', label: 'เฉพาะของที่มีวันหมดอายุ' },
            { value: 'noSupplier', label: 'ยังไม่มี Supplier ประจำ' },
          ]}
          value={show}
          onChange={(event) => setShow(event.target.value as typeof show)}
        />
      </div>

      {isLoading ? (
        <LoadingState />
      ) : !ingredients ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState title="ไม่พบวัตถุดิบ" />
      ) : (
        <Card>
          <CardBody className="sm:overflow-x-auto">
            <table className="table-stack w-full text-left text-sm sm:min-w-[760px]">
              <thead className="text-text-secondary">
                <tr>
                  <th className="py-2 pr-3 font-semibold">วัตถุดิบ</th>
                  <th className="py-2 pr-3 font-semibold">Supplier ประจำ</th>
                  <th className="py-2 pr-3 font-semibold">รอของกี่วันหลังสั่ง</th>
                  <th className="py-2 pr-3 font-semibold">ใส่วันหมดอายุ</th>
                  <th className="py-2 font-semibold">เก็บได้กี่วัน</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60">
                {rows.map((ingredient) => {
                  const form = formOf(ingredient)
                  const id = ingredient._id
                  return (
                    <tr key={id}>
                      <td className="py-2 pr-3 font-medium text-text-primary">{ingredient.name}</td>
                      <td className="py-2 pr-3" data-label="Supplier ประจำ">
                        <div className="w-52">
                          <Select
                            id={`supplier-${id}`}
                            aria-label={`Supplier ประจำของ ${ingredient.name}`}
                            placeholder="เจ้าที่ซื้อล่าสุด"
                            options={supplierOptionsFor(form.preferredSupplierId)}
                            value={form.preferredSupplierId}
                            onChange={(event) => setRule(id, { preferredSupplierId: event.target.value })}
                          />
                        </div>
                      </td>
                      <td className="py-2 pr-3" data-label="รอของกี่วันหลังสั่ง">
                        <div className="w-28">
                          <Input
                            id={`lead-${id}`}
                            aria-label={`รอของกี่วันหลังสั่ง ${ingredient.name}`}
                            type="number"
                            min="0"
                            value={form.leadTimeDays}
                            error={leadTimeError(form)}
                            onChange={(event) => setRule(id, { leadTimeDays: event.target.value })}
                          />
                        </div>
                      </td>
                      <td className="py-2 pr-3" data-label="ใส่วันหมดอายุ">
                        <label className="flex size-11 cursor-pointer items-center justify-center">
                          <input
                            type="checkbox"
                            className="size-5 accent-primary"
                            aria-label={`ใส่วันหมดอายุให้ ${ingredient.name}`}
                            checked={form.trackExpiry}
                            onChange={(event) => setRule(id, { trackExpiry: event.target.checked })}
                          />
                        </label>
                      </td>
                      <td className="py-2" data-label="เก็บได้กี่วัน">
                        <div className="w-28">
                          {form.trackExpiry ? (
                            <Input
                              id={`shelf-${id}`}
                              aria-label={`เก็บได้กี่วัน ${ingredient.name}`}
                              type="number"
                              min="1"
                              value={form.shelfLifeDays}
                              error={shelfLifeError(form)}
                              onChange={(event) => setRule(id, { shelfLifeDays: event.target.value })}
                            />
                          ) : (
                            <span className="text-text-secondary">ไม่ต้องใส่</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </CardBody>
        </Card>
      )}

      <ConfirmDialog
        isOpen={isConfirming}
        title="เลิกใส่วันหมดอายุ"
        message={`วันหมดอายุที่บันทึกไว้ของ ${turnedOff.map((ingredient) => ingredient.name).join(', ')} จะหายไปและกู้คืนไม่ได้ จำนวนในสต๊อกไม่เปลี่ยน`}
        confirmLabel="เลิกใช้และบันทึก"
        danger
        isLoading={isSaving}
        onConfirm={() => void save()}
        onCancel={() => setIsConfirming(false)}
      />
    </div>
  )
}
