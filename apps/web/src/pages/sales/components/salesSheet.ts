import type { SalesLineInput } from '@/api/endpoints/sales'
import type { SheetCell } from '@/utils/excel'

/** Which columns of the till's file hold what; `amount` is optional. */
export interface SalesColumns {
  name: number
  quantity: number
  amount: number | null
}

export interface SalesSheet {
  headers: string[]
  /** Rows under the header. */
  body: SheetCell[][]
}

const NAME_HEADERS = [/เมนู/, /สินค้า/, /รายการ/, /ชื่อ/, /menu/i, /item/i, /product/i, /name/i]
const QUANTITY_HEADERS = [/จำนวน/, /ขายได้/, /qty/i, /quantity/i, /count/i]
const AMOUNT_HEADERS = [/สุทธิ/, /ยอดเงิน/, /ยอดขาย/, /รวม/, /net/i, /amount/i, /total/i, /sales/i]
/** Every till has "code" and "category" columns whose names also contain สินค้า/item. */
const NOT_A_NAME = /รหัส|หมวด|ประเภท|กลุ่ม|จำนวน|ราคา|ยอด|code|sku|category|group|qty|price|amount|total/i
const TOTAL_ROW = /^(ยอด)?รวม|^(grand\s*)?total/i
const HEADER_SEARCH_ROWS = 20

const text = (cell: SheetCell | undefined) => (cell === null || cell === undefined ? '' : String(cell).trim())

export function toNumber(cell: SheetCell | undefined): number {
  if (typeof cell === 'number') {
    return cell
  }
  const cleaned = text(cell).replace(/[,\s฿]|บาท/g, '')
  return cleaned === '' ? 0 : Number(cleaned)
}

function find(headers: string[], patterns: RegExp[], isAllowed: (header: string) => boolean = () => true): number | null {
  for (const pattern of patterns) {
    const index = headers.findIndex((header) => pattern.test(header) && isAllowed(header))
    if (index >= 0) {
      return index
    }
  }
  return null
}

function detect(headers: string[]): { name: number | null; quantity: number | null; amount: number | null } {
  return {
    name: find(headers, NAME_HEADERS, (header) => !NOT_A_NAME.test(header)),
    quantity: find(headers, QUANTITY_HEADERS, (header) => !/เงิน|บาท|amount/i.test(header)),
    amount: find(headers, AMOUNT_HEADERS, (header) => !/จำนวน|qty|ส่วนลด|ภาษี|vat|discount/i.test(header)),
  }
}

/** Tills print the shop name and dates above the table, so the header is looked for, not assumed. */
export function readSalesSheet(rows: SheetCell[][]): { sheet: SalesSheet; columns: ReturnType<typeof detect> } {
  const candidates = rows.slice(0, HEADER_SEARCH_ROWS).map((row) => detect(row.map(text)))
  let headerIndex = candidates.findIndex((found) => found.name !== null && found.quantity !== null)
  if (headerIndex < 0) {
    headerIndex = Math.max(0, rows.findIndex((row) => row.filter((cell) => text(cell) !== '').length >= 2))
  }
  const header = rows[headerIndex] ?? []
  const width = Math.max(0, ...rows.map((row) => row.length))
  const headers = Array.from({ length: width }, (_, index) => text(header[index]) || `คอลัมน์ที่ ${index + 1}`)
  return { sheet: { headers, body: rows.slice(headerIndex + 1) }, columns: detect(headers) }
}

export interface ParsedSales {
  lines: SalesLineInput[]
  /** Named rows left out because nothing was sold or the number can't be read. */
  skipped: string[]
}

/** One line per name; refunds (negative rows) are taken off the same dish. */
export function toSalesLines({ body }: SalesSheet, columns: SalesColumns): ParsedSales {
  const byName = new Map<string, { quantity: number; amount: number }>()
  const unreadable: string[] = []
  for (const row of body) {
    const name = text(row[columns.name])
    if (!name || TOTAL_ROW.test(name)) {
      continue
    }
    const quantity = toNumber(row[columns.quantity])
    const amount = columns.amount === null ? 0 : toNumber(row[columns.amount])
    if (!Number.isFinite(quantity) || !Number.isFinite(amount)) {
      unreadable.push(name)
      continue
    }
    const sum = byName.get(name) ?? { quantity: 0, amount: 0 }
    byName.set(name, { quantity: sum.quantity + quantity, amount: sum.amount + amount })
  }
  const round = (value: number) => Math.round(value * 10000) / 10000
  const entries = [...byName].map(([name, sum]) => ({ name, quantity: round(sum.quantity), amount: round(sum.amount) }))
  return {
    lines: entries
      .filter((entry) => entry.quantity > 0)
      .map(({ name, quantity, amount }) => ({ name, quantity, ...(columns.amount === null ? {} : { amount: Math.max(0, amount) }) })),
    skipped: [...unreadable, ...entries.filter((entry) => entry.quantity <= 0).map((entry) => entry.name)],
  }
}

/** The sales date in a file name such as "ยอดขาย-21-12-2569.xlsx" or "sales_2026-12-21.csv"; Buddhist years too. */
export function dateFromFileName(fileName: string): string | null {
  const dayFirst = /(?<!\d)(\d{1,2})[-_. ](\d{1,2})[-_. ](\d{4})(?!\d)/.exec(fileName)
  const yearFirst = /(?<!\d)(\d{4})[-_. ]?(\d{2})[-_. ]?(\d{2})(?!\d)/.exec(fileName)
  const parts = yearFirst ? [yearFirst[1], yearFirst[2], yearFirst[3]] : dayFirst ? [dayFirst[3], dayFirst[2], dayFirst[1]] : null
  if (!parts) {
    return null
  }
  const [rawYear, month, day] = parts.map(Number)
  const year = rawYear > 2400 ? rawYear - 543 : rawYear
  const date = new Date(Date.UTC(year, month - 1, day))
  const isReal = date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  return isReal && year > 2000 ? date.toISOString().slice(0, 10) : null
}
