/** Mirrors apps/api/src/barcodes/barcode.util.ts: a UPC reads the same with or without its leading zero. */
export function normalizeBarcode(raw: string): string {
  const code = raw.trim()
  return /^0\d{12}$/.test(code) ? code.slice(1) : code
}
