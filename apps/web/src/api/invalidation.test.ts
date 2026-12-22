import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import { invalidateAfter } from './invalidation'

function staleKeysAfter(...events: Parameters<typeof invalidateAfter>[1][]) {
  const client = new QueryClient()
  const keys = ['inventory', 'stock-movements', 'dashboard', 'insights', 'procurement', 'reports', 'ingredients', 'units', 'requisitions']
  keys.forEach((key) => client.setQueryData([key, 'x'], 1))
  void invalidateAfter(client, ...events)
  return keys.filter((key) => client.getQueryState([key, 'x'])?.isInvalidated)
}

describe('invalidateAfter', () => {
  it('refreshes every figure built from stock, the average cost on ingredients included', () => {
    expect(staleKeysAfter('stockChanged')).toEqual([
      'inventory',
      'stock-movements',
      'dashboard',
      'insights',
      'procurement',
      'reports',
      'ingredients',
    ])
  })
  it('covers several changes at once and leaves the rest alone', () => {
    const stale = staleKeysAfter('stockChanged', 'requisitionChanged')
    expect(stale).toContain('requisitions')
    expect(stale).not.toContain('units')
  })
})
