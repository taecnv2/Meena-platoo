import { describe, expect, it } from 'vitest'
import { normalizeBarcode } from './barcode'

describe('normalizeBarcode', () => {
  it('drops the leading zero of a 13-digit code so UPC and EAN reads match', () => {
    expect(normalizeBarcode(' 0123456789012 ')).toBe('123456789012')
  })
  it('keeps any other code', () => {
    expect(normalizeBarcode('8850123456789')).toBe('8850123456789')
    expect(normalizeBarcode('0123')).toBe('0123')
  })
})
