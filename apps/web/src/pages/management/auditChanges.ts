import {
  PURCHASE_ORDER_STATUS_LABEL,
  REQUISITION_STATUS_LABEL,
  STOCK_COUNT_STATUS_LABEL,
  WASTE_REASON_LABEL,
} from '@/constants/labels'
import type { AuditLog } from '@/types/entities'
import { formatCalendarDate } from '@/utils/calendarDate'
import { formatCurrency, formatFactor, formatNumber } from '@/utils/format'

type Fields = Record<string, unknown>

/** Turns the ids and codes stored in a log entry into names. */
export interface AuditNames {
  ingredient: (id: string) => string | undefined
  /** Name of the ingredient's base unit. */
  ingredientUnit: (id: string) => string | undefined
  zone: (id: string) => string | undefined
  supplier: (id: string) => string | undefined
  category: (id: string) => string | undefined
  role: (id: string) => string | undefined
  user: (id: string) => string | undefined
  unit: (idOrCode: string) => string | undefined
}

export interface AuditChange {
  label: string
  before: string | null
  after: string | null
}

export interface AuditDescription {
  /** What was changed: "ปลาทูแพ็ค 4 ตัว (L) · Kitchen". */
  subject: string | null
  changes: AuditChange[]
  reason: string | null
}

/** Only fields listed here are shown; ids, timestamps and internals stay out. */
const LABELS: Record<string, string> = {
  name: 'ชื่อ',
  username: 'ชื่อผู้ใช้',
  email: 'อีเมล',
  description: 'รายละเอียด',
  status: 'สถานะ',
  roleId: 'บทบาท',
  zoneIds: 'โซน',
  permissions: 'สิทธิ์',
  allZoneAccess: 'เข้าได้ทุกโซน',
  categoryId: 'หมวดหมู่',
  baseUnitId: 'หน่วยหลัก',
  baseUnit: 'หน่วยหลัก',
  minimumStock: 'ขั้นต่ำ',
  zoneMinimums: 'ขั้นต่ำของโซน',
  maximumStock: 'สูงสุด',
  defaultCost: 'ราคาต่อหน่วย',
  consignmentOwner: 'เจ้าของฝากขาย',
  tags: 'แท็ก',
  unitConversions: 'หน่วยแพ็ค',
  invoiceNo: 'เลขที่บิล',
  amount: 'จำนวนเงิน',
  outstanding: 'ค้างจ่าย',
  billedOn: 'วันที่ในบิล',
  dueOn: 'ครบกำหนดจ่าย',
  paidOn: 'วันที่จ่าย',
  remark: 'หมายเหตุ',
  preferredSupplierId: 'Supplier ประจำ',
  leadTimeDays: 'สั่งแล้วได้ของใน',
  trackExpiry: 'ติดตามวันหมดอายุ',
  shelfLifeDays: 'อายุของ',
  sellingPrice: 'ราคาขาย',
  lines: 'รายการในสูตร',
  yieldQuantity: 'ทำ 1 สูตรได้',
  yieldUnitId: 'หน่วยที่ได้',
  method: 'วิธีทำ',
  inputs: 'วัตถุดิบที่ใช้',
  outputs: 'ของที่ได้',
  foodCostTargetPercent: 'เป้าต้นทุนอาหาร',
  priceAlertPercent: 'เตือนเมื่อราคาขึ้น',
  expiryWarningDays: 'เตือนก่อนหมดอายุ',
  quantity: 'จำนวน',
  expiresOn: 'วันหมดอายุ',
  expectedOn: 'วันนัดส่ง',
  date: 'ยอดขายวันที่',
  totalAmount: 'ยอดขาย',
  adjusted: 'รายการที่ปรับยอด',
  receivedItems: 'รับเข้า',
  items: 'รายการ',
  isEnabled: 'เปิดใช้งาน',
  countRounds: 'รอบตรวจนับ',
}

const MONEY = new Set(['defaultCost', 'sellingPrice', 'totalAmount', 'amount', 'outstanding'])
const PERCENT = new Set(['foodCostTargetPercent', 'priceAlertPercent'])
const DAYS = new Set(['leadTimeDays', 'shelfLifeDays', 'expiryWarningDays'])
const DATES = new Set(['expiresOn', 'expectedOn', 'date', 'billedOn', 'dueOn', 'paidOn'])
const STOCK_AMOUNTS = new Set(['minimumStock', 'maximumStock', 'quantity'])

const STATUS_LABELS: Record<string, string> = {
  ...REQUISITION_STATUS_LABEL,
  ...STOCK_COUNT_STATUS_LABEL,
  ...PURCHASE_ORDER_STATUS_LABEL,
  ACTIVE: 'ใช้งาน',
  INACTIVE: 'ปิดใช้งาน',
}

const asFields = (value: unknown): Fields =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Fields) : {}
const asText = (value: unknown): string | null => (typeof value === 'string' && value ? value : null)

export function describeAudit(log: AuditLog, names: AuditNames): AuditDescription {
  const before = asFields(log.before)
  const after = asFields(log.after)
  const isEdit = Boolean(log.before && log.after)
  const both = { ...before, ...after }
  const ingredientId = log.entity === 'Ingredient' || log.entity === 'ZoneStock' ? log.entityId : asText(both.ingredientId)
  const unitName =
    (asText(both.unit) ? names.unit(both.unit as string) : undefined) ?? (ingredientId ? names.ingredientUnit(ingredientId) : undefined)

  const changes = Object.keys(LABELS)
    .filter((key) => key in before || key in after)
    .filter((key) => !isEdit || (key in before && key in after ? !isSame(before[key], after[key]) : key in after))
    .flatMap((key): AuditChange[] => {
      const [from, to] = [before, after].map((side) => (key in side ? show(key, side[key], unitName, names) : null))
      if (key === 'permissions' && isEdit) {
        return [describePermissions(before.permissions, after.permissions)]
      }
      return from === null && to === null ? [] : [{ label: LABELS[key], before: from, after: to }]
    })

  const zone = asText(both.zoneId)
  const subject = [
    (ingredientId ? names.ingredient(ingredientId) : null) ??
      asText(both.name) ??
      asText(both.username) ??
      asText(both.code) ??
      (log.entity === 'User' && log.entityId ? names.user(log.entityId) : null),
    log.entity === 'ZoneStock' || log.entity === 'Waste' || log.action.startsWith('STOCK_EXPIRY') ? (zone ? names.zone(zone) : null) : null,
  ]
    .filter(Boolean)
    .join(' · ')

  const reason = asText(log.remark) ?? asText(both.reason)
  return {
    subject: subject || null,
    // A new record repeats its own name as the subject.
    changes: isEdit ? changes : changes.filter((change) => change.label !== LABELS.name && change.label !== LABELS.username),
    reason: reason ? ((WASTE_REASON_LABEL as Record<string, string>)[reason] ?? reason) : null,
  }
}

/** Mongo adds an _id to every line, which is not a change. */
function isSame(a: unknown, b: unknown): boolean {
  const clean = (value: unknown) =>
    JSON.stringify(value ?? null, (key, inner: unknown) => (key === '_id' ? undefined : inner))
  return clean(a) === clean(b)
}

function show(key: string, value: unknown, unitName: string | undefined, names: AuditNames): string | null {
  if (value === null || value === undefined || value === '') {
    return 'ไม่ได้ตั้ง'
  }
  if (Array.isArray(value)) {
    if (key === 'zoneIds') {
      return value.length > 0 ? value.map((id) => names.zone(String(id)) ?? '-').join(', ') : 'ไม่มีโซน'
    }
    if (key === 'countRounds') {
      return value.map(asFields).map((row) => `${String(row.name)} ทุก ${Number(row.everyDays)} วัน`).join(', ') || 'ไม่มีรอบ'
    }
    if (key === 'zoneMinimums') {
      return (
        value
          .map(asFields)
          .map((row) => `${names.zone(String(row.zoneId)) ?? '-'} ${formatFactor(Number(row.quantity))} ${unitName ?? ''}`.trim())
          .join(', ') || 'ไม่ได้ตั้ง'
      )
    }
    if (key === 'tags') {
      return value.join(', ') || 'ไม่มี'
    }
    if (key === 'unitConversions') {
      return (
        value
          .map(asFields)
          .map((row) => `1 ${names.unit(String(row.unitId)) ?? '-'} = ${formatFactor(Number(row.factor))}`)
          .join(', ') || 'ไม่มี'
      )
    }
    if (key === 'lines' || key === 'inputs' || key === 'outputs') {
      return (
        value
          .map(asFields)
          .map((row) => {
            const id = String(row.ingredientId)
            const lineUnit = names.unit(String(row.unitId ?? row.unit)) ?? names.ingredientUnit(id) ?? ''
            return `${names.ingredient(id) ?? '-'} ${formatFactor(Number(row.quantity ?? row.baseQuantity) || 0)} ${lineUnit}`.trim()
          })
          .join(', ') || 'ไม่มี'
      )
    }
    return `${formatNumber(value.length)} รายการ`
  }
  if (typeof value === 'boolean') {
    return value ? 'ใช่' : 'ไม่ใช่'
  }
  if (typeof value === 'number') {
    if (MONEY.has(key)) return formatCurrency(value)
    if (PERCENT.has(key)) return `${formatNumber(value)}%`
    if (DAYS.has(key)) return `${formatNumber(value)} วัน`
    if (STOCK_AMOUNTS.has(key)) return `${formatFactor(value)} ${unitName ?? ''}`.trim()
    return key === 'adjusted' || key === 'lines' ? `${formatNumber(value)} รายการ` : formatNumber(value)
  }
  if (typeof value !== 'string') {
    return null
  }
  if (DATES.has(key)) return /^\d{4}-\d{2}-\d{2}$/.test(value) ? formatCalendarDate(value) : value
  switch (key) {
    case 'status':
      return STATUS_LABELS[value] ?? value
    case 'roleId':
      return names.role(value) ?? '-'
    case 'categoryId':
      return names.category(value) ?? '-'
    case 'preferredSupplierId':
      return names.supplier(value) ?? '-'
    case 'yieldUnitId':
    case 'baseUnitId':
    case 'baseUnit':
      return names.unit(value) ?? value
    default:
      return value
  }
}

function describePermissions(before: unknown, after: unknown): AuditChange {
  const [from, to] = [before, after].map((value) => (Array.isArray(value) ? value.map(String) : []))
  const added = to.filter((code) => !from.includes(code)).length
  const removed = from.filter((code) => !to.includes(code)).length
  const detail = [added > 0 ? `เพิ่ม ${added}` : null, removed > 0 ? `ตัดออก ${removed}` : null].filter(Boolean).join(' ')
  return {
    label: LABELS.permissions,
    before: `${formatNumber(from.length)} สิทธิ์`,
    after: `${formatNumber(to.length)} สิทธิ์${detail ? ` (${detail})` : ''}`,
  }
}
