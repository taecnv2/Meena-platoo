import type { ExpiryLot } from '@/types/entities'

export interface Pick {
  /** null = stock without a date. */
  expiresOn: string | null
  quantity: number
}

const round = (value: number) => Math.round(value * 10000) / 10000

/** Mirrors the API's allocation for issues: undated (older) stock first, then the soonest expiry; never expired. */
export function planPick(lots: ExpiryLot[], usable: number, quantity: number): Pick[] {
  const fresh = lots.filter((lot) => lot.status !== 'EXPIRED').sort((a, b) => a.expiresOn.localeCompare(b.expiresOn))
  const undated = Math.max(0, round(usable - fresh.reduce((sum, lot) => sum + lot.quantity, 0)))
  const picks: Pick[] = []
  let left = quantity
  for (const source of [{ expiresOn: null, quantity: undated }, ...fresh]) {
    const taken = round(Math.min(left, source.quantity))
    if (taken <= 0) {
      continue
    }
    left = round(left - taken)
    const last = picks.at(-1)
    if (last && last.expiresOn === source.expiresOn) {
      last.quantity = round(last.quantity + taken)
    } else {
      picks.push({ expiresOn: source.expiresOn, quantity: taken })
    }
  }
  return picks
}
