import type { CountRound, CountRoundScope, SaveCountRound } from '@/api/endpoints/stockCounts'

/** Numbers are kept as typed text until saved. */
export interface RoundForm {
  /** Stable while editing; the server's id only once saved. */
  key: string
  id?: string
  name: string
  everyDays: string
  scope: CountRoundScope
  topCount: string
  categoryIds: string[]
  zoneIds: string[]
}

export const DEFAULT_TOP_COUNT = '15'

export const toRoundForm = (round: CountRound): RoundForm => ({
  ...round,
  key: round.id,
  everyDays: String(round.everyDays),
  topCount: round.topCount > 0 ? String(round.topCount) : DEFAULT_TOP_COUNT,
})

const isWholeNumber = (text: string, min: number, max: number) =>
  text.trim() !== '' && Number.isInteger(Number(text)) && Number(text) >= min && Number(text) <= max

export interface RoundErrors {
  name?: string
  everyDays?: string
  topCount?: string
  categoryIds?: string
}

export function roundErrors(form: RoundForm): RoundErrors {
  return {
    ...(form.name.trim() ? {} : { name: 'กรุณาตั้งชื่อรอบ' }),
    ...(isWholeNumber(form.everyDays, 1, 90) ? {} : { everyDays: 'ใส่ 1-90' }),
    ...(form.scope !== 'HIGH_VALUE' || isWholeNumber(form.topCount, 1, 100) ? {} : { topCount: 'ใส่ 1-100' }),
    ...(form.scope !== 'CATEGORIES' || form.categoryIds.length > 0 ? {} : { categoryIds: 'เลือกอย่างน้อย 1 หมวด' }),
  }
}

export const toPayload = (form: RoundForm): SaveCountRound => ({
  ...(form.id ? { id: form.id } : {}),
  name: form.name.trim(),
  everyDays: Number(form.everyDays),
  scope: form.scope,
  // The API wants a valid number even for the rounds that ignore it.
  topCount: form.scope === 'HIGH_VALUE' ? Number(form.topCount) : 1,
  categoryIds: form.scope === 'CATEGORIES' ? form.categoryIds : [],
  zoneIds: form.zoneIds,
})
