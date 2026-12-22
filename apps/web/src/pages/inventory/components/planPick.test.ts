import { describe, expect, it } from 'vitest'
import type { ExpiryLot } from '@/types/entities'
import { planPick } from './planPick'

const lot = (expiresOn: string, quantity: number, status = 'OK') => ({ expiresOn, quantity, status }) as unknown as ExpiryLot

describe('planPick', () => {
  it('takes undated stock first, then the soonest expiry', () => {
    const picks = planPick([lot('2027-02-01', 4), lot('2027-01-01', 3)], 9, 6)
    expect(picks).toEqual([
      { expiresOn: null, quantity: 2 },
      { expiresOn: '2027-01-01', quantity: 3 },
      { expiresOn: '2027-02-01', quantity: 1 },
    ])
  })
  it('never offers expired stock', () => {
    expect(planPick([lot('2026-01-01', 5, 'EXPIRED'), lot('2027-01-01', 2)], 2, 5)).toEqual([
      { expiresOn: '2027-01-01', quantity: 2 },
    ])
  })
  it('merges lots with the same date', () => {
    expect(planPick([lot('2027-01-01', 1), lot('2027-01-01', 2)], 3, 3)).toEqual([{ expiresOn: '2027-01-01', quantity: 3 }])
  })
})
