import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { ChevronLeft, Trash2 } from 'lucide-react'
import { ingredientsApi } from '@/api/endpoints/ingredients'
import { salesApi } from '@/api/endpoints/sales'
import { Button } from '@/components/Button'
import { Card, CardBody } from '@/components/Card'
import { ErrorState } from '@/components/ErrorState'
import { IngredientAdder } from '@/components/IngredientAdder'
import { Input } from '@/components/Input'
import { LoadingState } from '@/components/LoadingState'
import { PageHeader } from '@/components/PageHeader'
import { QuantityStepper } from '@/components/QuantityStepper'
import { useAuth } from '@/features/auth/AuthContext'
import { formatCalendarDate, today } from '@/utils/calendarDate'
import { formatCurrency, formatNumber } from '@/utils/format'
import { SalesReview } from './components/SalesReview'

interface AddedItem {
  name: string
  ingredientId: string
}

interface SalesDraft {
  date: string
  quantities: Record<string, string>
  /** Only for things without a price in the system, or typed over. */
  prices: Record<string, string>
  added: AddedItem[]
}

const emptyDraft = (): SalesDraft => ({ date: today(), quantities: {}, prices: {}, added: [] })

function readDraft(key: string): SalesDraft {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null') as SalesDraft | null
    return saved?.quantities && saved.prices && Array.isArray(saved.added) && saved.date ? saved : emptyDraft()
  } catch {
    return emptyDraft()
  }
}

export function ManualSalesPage() {
  const { user } = useAuth()
  return user ? <ManualSales draftKey={`meena.sales.${user.id}`} /> : null
}

function ManualSales({ draftKey }: { draftKey: string }) {
  const navigate = useNavigate()
  const [draft, setDraft] = useState<SalesDraft>(() => readDraft(draftKey))
  const [search, setSearch] = useState('')
  const [isReviewing, setIsReviewing] = useState(false)
  const { data: items, isLoading, error, refetch } = useQuery({ queryKey: ['sales', 'items'], queryFn: salesApi.items })
  const { data: ingredients } = useQuery({ queryKey: ['ingredients'], queryFn: ingredientsApi.list })

  // Keying a day's sales on a phone gets interrupted; the numbers must survive it.
  useEffect(() => {
    try {
      localStorage.setItem(draftKey, JSON.stringify(draft))
    } catch {
      // Private mode or storage full: entry still works, only the draft is lost.
    }
  }, [draft, draftKey])

  const rows = useMemo(() => {
    const known = new Set((items ?? []).map((item) => item.name))
    return [
      ...(items ?? []).map((item) => ({ ...item, ingredientId: null })),
      ...draft.added.filter((item) => !known.has(item.name)).map((item) => ({ ...item, price: 0, kind: 'INGREDIENT' as const })),
    ].map((item) => {
      const quantity = Number(draft.quantities[item.name]) || 0
      const price = Number(draft.prices[item.name] ?? item.price) || 0
      return { ...item, quantity, unitPrice: price, total: Math.round(quantity * price * 100) / 100 }
    })
  }, [items, draft])

  if (isLoading) {
    return <LoadingState />
  }
  if (!items) {
    return <ErrorState error={error} onRetry={() => void refetch()} />
  }

  const sold = rows.filter((row) => row.quantity > 0)
  const total = sold.reduce((sum, row) => sum + row.total, 0)
  const count = sold.reduce((sum, row) => sum + row.quantity, 0)

  if (isReviewing) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader
          title="ตรวจก่อนตัดสต๊อก"
          description={`ยอดขาย ${formatCalendarDate(draft.date)} สต๊อกยังไม่เปลี่ยนจนกว่าจะกดยืนยัน`}
          actions={
            <Button variant="secondary" onClick={() => setIsReviewing(false)}>
              <ChevronLeft className="size-4" />
              กลับไปแก้
            </Button>
          }
        />
        <SalesReview
          payload={{
            date: draft.date,
            source: 'MANUAL',
            lines: sold.map((row) => ({
              name: row.name,
              quantity: row.quantity,
              amount: row.total,
              ...(row.ingredientId ? { choice: { kind: 'INGREDIENT' as const, ingredientId: row.ingredientId } } : {}),
            })),
          }}
          onRecorded={() => {
            localStorage.removeItem(draftKey)
            navigate('/sales', { replace: true })
          }}
        />
      </div>
    )
  }

  const keyword = search.trim().toLowerCase()
  const visible = rows.filter((row) => !keyword || row.name.toLowerCase().includes(keyword))

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <PageHeader title="กรอกยอดขาย" description="สำหรับวันที่ไม่มีไฟล์จากเครื่องขาย ใส่จำนวนที่ขายได้ของแต่ละเมนู" />
      <div className="grid gap-3 sm:grid-cols-2">
        <Input
          id="manual-sales-date"
          label="ขายวันที่"
          type="date"
          max={today()}
          value={draft.date}
          onChange={(event) => setDraft((prev) => ({ ...prev, date: event.target.value }))}
        />
        {rows.length > 8 ? (
          <Input
            id="manual-sales-search"
            label="ค้นหาเมนู"
            type="search"
            placeholder="พิมพ์ชื่อเมนู"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        ) : null}
      </div>

      <Card className="relative z-10">
        <CardBody>
          <IngredientAdder
            ingredients={ingredients}
            excludeIds={draft.added.map((item) => item.ingredientId)}
            label="เพิ่มเครื่องดื่มหรือของที่ขายเป็นชิ้น"
            onAdd={(ingredient) =>
              setDraft((prev) => ({
                ...prev,
                added: [...prev.added, { name: ingredient.name, ingredientId: ingredient._id }],
                quantities: { ...prev.quantities, [ingredient.name]: prev.quantities[ingredient.name] ?? '1' },
              }))
            }
          />
        </CardBody>
      </Card>

      {rows.length === 0 ? (
        <p className="px-1 text-sm text-text-secondary">ยังไม่มีเมนูในระบบ ใส่สูตรอาหารก่อน หรือเพิ่มเครื่องดื่มที่ขายเป็นขวดด้านบน</p>
      ) : visible.length === 0 ? (
        <p className="px-1 text-sm text-text-secondary">ไม่พบเมนูที่ค้นหา</p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {visible.map((row) => {
            const needsPrice = row.kind === 'INGREDIENT' && (row.price === 0 || draft.prices[row.name] !== undefined)
            return (
              <li key={row.name} className="glass flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
                <div className="flex min-w-32 flex-1 flex-col">
                  <span className="font-semibold text-text-primary">{row.name}</span>
                  <span className="num flex flex-wrap gap-x-2 text-sm text-text-secondary">
                    {row.unitPrice > 0 ? (
                      <>
                        <span>{formatCurrency(row.unitPrice)}</span>
                        <span className="whitespace-nowrap">รวม {formatCurrency(row.total)}</span>
                      </>
                    ) : (
                      'ยังไม่มีราคาขาย'
                    )}
                  </span>
                </div>
                <QuantityStepper
                  label={`จำนวน ${row.name}`}
                  value={draft.quantities[row.name] ?? ''}
                  placeholder="0"
                  onChange={(value) => setDraft((prev) => ({ ...prev, quantities: { ...prev.quantities, [row.name]: value } }))}
                />
                {needsPrice ? (
                  <div className="flex w-full items-end gap-2">
                    <div className="flex-1">
                      <Input
                        id={`price-${row.name}`}
                        label="ราคาขายต่อหน่วย (บาท)"
                        type="number"
                        min="0"
                        step="any"
                        value={draft.prices[row.name] ?? ''}
                        onChange={(event) =>
                          setDraft((prev) => ({ ...prev, prices: { ...prev.prices, [row.name]: event.target.value } }))
                        }
                      />
                    </div>
                    {row.ingredientId ? (
                      <button
                        type="button"
                        aria-label={`ลบ ${row.name}`}
                        className="flex size-11 items-center justify-center rounded-xl text-danger hover:bg-danger-light"
                        onClick={() => setDraft((prev) => removeItem(prev, row.name))}
                      >
                        <Trash2 className="size-4" />
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </li>
            )
          })}
        </ul>
      )}

      <div className="glass-strong sticky bottom-0 z-20 flex items-center justify-between gap-3 rounded-2xl px-4 py-3">
        <div className="flex flex-col">
          <span className="text-sm text-text-secondary">{formatNumber(count)} รายการ</span>
          <span className="num text-lg font-bold text-text-primary">{formatCurrency(total)}</span>
        </div>
        <Button size="lg" disabled={sold.length === 0 || !draft.date} onClick={() => setIsReviewing(true)}>
          ตรวจและตัดสต๊อก
        </Button>
      </div>
      <p className="text-center text-xs text-text-secondary">ตัวเลขที่ใส่ไว้เก็บในเครื่องนี้จนกว่าจะบันทึก</p>
    </div>
  )
}

function removeItem(draft: SalesDraft, name: string): SalesDraft {
  const omit = (values: Record<string, string>) => Object.fromEntries(Object.entries(values).filter(([key]) => key !== name))
  return { ...draft, added: draft.added.filter((item) => item.name !== name), quantities: omit(draft.quantities), prices: omit(draft.prices) }
}
