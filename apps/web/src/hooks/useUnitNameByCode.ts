import { useCallback } from 'react'
import { useUnits } from '@/hooks/useMasterData'

/**
 * Report endpoints return unit *codes* (KG, BOTTLE); staff read unit names (กิโลกรัม, ขวด).
 * Falls back to the code while units load or for unknown codes.
 */
export function useUnitNameByCode(): (code: string) => string {
  const { nameByCode: names } = useUnits()
  return useCallback((code: string) => names.get(code) ?? code, [names])
}
