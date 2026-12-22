import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Check } from 'lucide-react'
import { stockCountsApi } from '@/api/endpoints/stockCounts'
import { getErrorMessage } from '@/api/errors'
import { Button } from '@/components/Button'
import { Card, CardBody } from '@/components/Card'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { ErrorState } from '@/components/ErrorState'
import { IngredientAdder } from '@/components/IngredientAdder'
import { Input } from '@/components/Input'
import { LoadingState } from '@/components/LoadingState'
import { PageHeader } from '@/components/PageHeader'
import { QuantityStepper } from '@/components/QuantityStepper'
import { Select } from '@/components/Select'
import { useToast } from '@/components/Toast'
import { useAccessibleZoneIds } from '@/hooks/useZoneAccess'
import { useAuth } from '@/features/auth/AuthContext'
import { cn } from '@/utils/cn'
import { formatNumber } from '@/utils/format'
import type { Ingredient, Unit } from '@/types/entities'
import { useIngredients, useUnits, useZones } from '@/hooks/useMasterData'
import { invalidateAfter } from '@/api/invalidation'
import { getBaseUnitName, getLargestPackUnit } from '@/utils/ingredientFormat'
import { useOnce } from '@/hooks/useOnce'

/** Both empty = not counted yet, which is different from counting 0. */
interface CountEntry {
  packs: string
  loose: string
}
interface CountDraft {
  entries: Record<string, CountEntry>
  /** Items found in the zone that the list didn't have. */
  addedIds: string[]
}

const EMPTY_DRAFT: CountDraft = { entries: {}, addedIds: [] }
const EMPTY_ENTRY: CountEntry = { packs: '', loose: '' }

function readDraft(key: string): CountDraft {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null') as CountDraft | null
    return saved?.entries && Array.isArray(saved.addedIds) ? saved : EMPTY_DRAFT
  } catch {
    return EMPTY_DRAFT
  }
}

const isCounted = (entry: CountEntry | undefined) => Boolean(entry && (entry.packs.trim() !== '' || entry.loose.trim() !== ''))
const isInvalid = (entry: CountEntry | undefined) => Boolean(entry && (Number(entry.packs) < 0 || Number(entry.loose) < 0))

function toBaseQuantity(entry: CountEntry, ingredient: Ingredient | undefined, units: Unit[] | undefined): number {
  const pack = getLargestPackUnit(ingredient, units)
  const total = (pack ? (Number(entry.packs) || 0) * pack.factor : 0) + (Number(entry.loose) || 0)
  // Trim float noise (e.g. 2 x 0.1) so the API stores what staff actually counted.
  return Math.round(total * 10000) / 10000
}

export function CountSheetPage() {
  const accessibleZoneIds = useAccessibleZoneIds()
  const { user } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const { rows: zones } = useZones()
  const recountOf = searchParams.get('recountOf') ?? undefined
  const roundId = recountOf ? undefined : (searchParams.get('roundId') ?? undefined)
  const { data: roundData } = useQuery({ queryKey: ['stock-counts', 'rounds'], queryFn: stockCountsApi.rounds, enabled: Boolean(roundId) })
  const round = roundData?.rounds.find((row) => row.id === roundId)
  const accessibleZones = (zones ?? []).filter(
    (z) => z.status === 'ACTIVE' && (!accessibleZoneIds || accessibleZoneIds.includes(z._id)),
  )
  const zoneId = searchParams.get('zoneId') ?? (accessibleZones.length === 1 ? accessibleZones[0]._id : '')
  const zoneName = (zones ?? []).find((zone) => zone._id === zoneId)?.name

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <PageHeader
        title={zoneName ? `${recountOf ? 'นับใหม่' : 'ตรวจนับ'} ${zoneName}` : 'ตรวจนับสต๊อก'}
        description={
          recountOf
            ? 'นับเฉพาะรายการที่ผู้อนุมัติขอให้นับอีกครั้ง'
            : round && round.scope !== 'ALL'
              ? `รอบ ${round.name} นับเฉพาะรายการในรอบนี้ ของอื่นในโซนยังไม่ต้องนับ`
              : zoneId
                ? 'ระบบดึงรายการทั้งโซนมาให้แล้ว นับของจริงแล้วใส่จำนวน'
                : 'เลือกโซน แล้วระบบจะดึงรายการทั้งโซนมาให้นับ'
        }
      />
      {!recountOf ? (
        <Select
          id="count-zone"
          label="โซนที่จะนับ"
          placeholder="เลือกโซน"
          options={accessibleZones.map((z) => ({ value: z._id, label: z.name }))}
          value={zoneId}
          onChange={(event) =>
            setSearchParams(
              event.target.value ? { zoneId: event.target.value, ...(roundId ? { roundId } : {}) } : {},
              { replace: true },
            )
          }
        />
      ) : null}
      {zoneId && user ? (
        <CountSheet
          key={`${zoneId}-${recountOf ?? roundId ?? ''}`}
          zoneId={zoneId}
          recountOf={recountOf}
          roundId={roundId}
          draftKey={`meena.count.${user.id}.${zoneId}.${recountOf ?? roundId ?? 'full'}`}
        />
      ) : null}
    </div>
  )
}

interface CountSheetProps {
  zoneId: string
  recountOf?: string
  roundId?: string
  draftKey: string
}

function CountSheet({ zoneId, recountOf, roundId, draftKey }: CountSheetProps) {
  const once = useOnce()
  const toast = useToast()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [draft, setDraft] = useState<CountDraft>(() => readDraft(draftKey))
  const [search, setSearch] = useState('')
  const [onlyUncounted, setOnlyUncounted] = useState(false)
  const [isConfirming, setIsConfirming] = useState(false)
  const [isSaving, setIsSaving] = useState(false)

  const { rows: ingredients, byId: ingredientMap } = useIngredients({ fresh: true })
  const { rows: units } = useUnits()
  const { data: sheet, isLoading, error, refetch } = useQuery({
    queryKey: ['stock-counts', 'sheet', zoneId, recountOf, roundId],
    queryFn: () => stockCountsApi.sheet(zoneId, recountOf, roundId),
  })

  // A phone call or a refresh in the cold room must not lose half an hour of counting.
  useEffect(() => {
    try {
      localStorage.setItem(draftKey, JSON.stringify(draft))
    } catch {
      // Private mode or storage full: counting still works, only the draft is lost.
    }
  }, [draft, draftKey])

  const items = useMemo(
    () =>
      [...new Set([...(sheet?.ingredientIds ?? []), ...draft.addedIds])]
        .flatMap((id) => ingredientMap.get(id) ?? [])
        .sort((a, b) => a.categoryId.localeCompare(b.categoryId) || a.name.localeCompare(b.name, 'th')),
    [sheet, draft.addedIds, ingredientMap],
  )

  if (isLoading || !ingredients || !units) {
    return <LoadingState />
  }
  if (!sheet) {
    return <ErrorState error={error} onRetry={() => void refetch()} />
  }

  const counted = items.filter((item) => isCounted(draft.entries[item._id]))
  const remaining = items.length - counted.length
  const hasInvalid = counted.some((item) => isInvalid(draft.entries[item._id]))
  const keyword = search.trim().toLowerCase()
  const visible = items.filter(
    (item) =>
      (!keyword || item.name.toLowerCase().includes(keyword) || item.code.toLowerCase().includes(keyword)) &&
      (!onlyUncounted || !isCounted(draft.entries[item._id])),
  )

  const setEntry = (id: string, patch: Partial<CountEntry>) =>
    setDraft((prev) => ({ ...prev, entries: { ...prev.entries, [id]: { ...(prev.entries[id] ?? EMPTY_ENTRY), ...patch } } }))

  const submit = once(async () => {
    setIsSaving(true)
    try {
      const created = await stockCountsApi.create({
        zoneId,
        recountOf,
        roundId,
        items: counted.map((item) => ({
          ingredientId: item._id,
          actualQuantity: toBaseQuantity(draft.entries[item._id], item, units),
        })),
      })
      localStorage.removeItem(draftKey)
      await invalidateAfter(queryClient, 'countChanged')
      toast.show('success', `ส่งผลตรวจนับ ${created.code} แล้ว รออนุมัติ`)
      navigate(`/stock-counts/${created._id}`, { replace: true })
    } catch (submitError) {
      toast.show('error', getErrorMessage(submitError))
      setIsSaving(false)
      setIsConfirming(false)
    }
  })

  return (
    <>
      <div className="glass-strong sticky top-0 z-20 flex flex-col gap-3 rounded-2xl px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <span className="font-semibold text-text-primary">
            นับแล้ว <span className="num">{formatNumber(counted.length)}</span> จาก <span className="num">{formatNumber(items.length)}</span>
          </span>
          <label className="flex min-h-10 items-center gap-2 text-sm text-text-secondary">
            <input
              type="checkbox"
              className="size-4 accent-primary"
              checked={onlyUncounted}
              onChange={(event) => setOnlyUncounted(event.target.checked)}
            />
            เฉพาะที่ยังไม่นับ
          </label>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-slate-200" aria-hidden>
          <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${items.length ? (counted.length / items.length) * 100 : 0}%` }} />
        </div>
        {items.length > 8 ? (
          <Input
            id="count-search"
            aria-label="ค้นหาวัตถุดิบ"
            type="search"
            placeholder="ค้นหาชื่อหรือรหัสวัตถุดิบ"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        ) : null}
      </div>

      {items.length === 0 ? (
        <p className="px-1 text-sm text-text-secondary">{roundId ? 'รอบนี้ไม่มีรายการในโซนนี้' : 'โซนนี้ยังไม่เคยมีของในระบบ เพิ่มวัตถุดิบที่พบด้านล่างได้เลย'}</p>
      ) : visible.length === 0 ? (
        <p className="px-1 text-sm text-text-secondary">{keyword ? 'ไม่พบรายการที่ค้นหา' : 'นับครบทุกรายการแล้ว'}</p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {visible.map((item) => {
            const entry = draft.entries[item._id] ?? EMPTY_ENTRY
            const pack = getLargestPackUnit(item, units)
            const baseUnit = getBaseUnitName(item, units)
            const done = isCounted(entry)
            return (
              <li key={item._id} className="glass-row flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
                <div className="flex min-w-32 flex-1 flex-col">
                  <span className="font-semibold text-text-primary">{item.name}</span>
                  <span className={done ? 'flex items-center gap-1 text-sm font-medium text-green-700' : 'text-sm text-text-secondary'}>
                    {done ? <Check className="size-4" /> : null}
                    {done ? `นับแล้ว ${formatNumber(toBaseQuantity(entry, item, units))} ${baseUnit}` : `ยังไม่นับ · ${baseUnit}`}
                  </span>
                </div>
                <div className={cn('flex items-end gap-3', pack && 'w-full sm:w-auto')}>
                  {pack ? (
                    <div className="flex min-w-0 flex-1 flex-col gap-1 text-xs text-text-secondary">
                      {pack.name} (ละ {formatNumber(pack.factor)} {baseUnit})
                      <QuantityStepper
                        label={`${item.name} จำนวน${pack.name}`}
                        value={entry.packs}
                        className="w-full sm:w-40"
                        isInvalid={Number(entry.packs) < 0}
                        onChange={(packs) => setEntry(item._id, { packs })}
                      />
                    </div>
                  ) : null}
                  <div className="flex min-w-0 flex-1 flex-col gap-1 text-xs text-text-secondary">
                    {pack ? `เศษ (${baseUnit})` : null}
                    <QuantityStepper
                      label={`${item.name} จำนวน${baseUnit}`}
                      value={entry.loose}
                      className={pack ? 'w-full sm:w-40' : undefined}
                      isInvalid={Number(entry.loose) < 0}
                      onChange={(loose) => setEntry(item._id, { loose })}
                    />
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {!recountOf ? (
        <Card className="relative z-10">
          <CardBody>
            <IngredientAdder
              ingredients={ingredients}
              excludeIds={items.map((item) => item._id)}
              label="เจอของที่ไม่มีในรายการ"
              onAdd={(ingredient) => setDraft((prev) => ({ ...prev, addedIds: [...prev.addedIds, ingredient._id] }))}
            />
          </CardBody>
        </Card>
      ) : null}

      <Button
        size="lg"
        disabled={counted.length === 0 || hasInvalid}
        isLoading={isSaving}
        onClick={() => (remaining > 0 ? setIsConfirming(true) : void submit())}
      >
        {remaining > 0 ? `ส่งผลตรวจนับ (เหลืออีก ${formatNumber(remaining)} รายการ)` : 'ส่งผลตรวจนับ'}
      </Button>
      <p className="text-center text-xs text-text-secondary">ตัวเลขที่ใส่ไว้เก็บในเครื่องนี้จนกว่าจะส่ง ออกจากหน้านี้แล้วกลับมานับต่อได้</p>

      <ConfirmDialog
        isOpen={isConfirming}
        title="ยังนับไม่ครบ"
        message={`เหลืออีก ${formatNumber(remaining)} รายการที่ยังไม่นับ ระบบจะส่งเฉพาะ ${formatNumber(counted.length)} รายการที่นับแล้ว ส่วนที่เหลือสต๊อกจะไม่เปลี่ยน`}
        confirmLabel="ส่งเท่าที่นับ"
        cancelLabel="นับต่อ"
        isLoading={isSaving}
        onConfirm={() => void submit()}
        onCancel={() => setIsConfirming(false)}
      />
    </>
  )
}
