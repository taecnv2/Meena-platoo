/**
 * Some scanners read a 12-digit UPC as 13 digits with a leading zero; both must find the same item.
 * Mirrored in apps/web/src/features/scan/barcode.ts.
 */
export function normalizeBarcode(raw: string): string {
  const code = raw.trim();
  return /^0\d{12}$/.test(code) ? code.slice(1) : code;
}
