import { z } from 'zod'
import { formatNumber } from '@/utils/format'
import type { Ingredient, Unit } from '@/types/entities'

/** Optional number field: blank is fine, anything else must be a number that is not negative. */
const nonNegative = z.coerce.number({ invalid_type_error: 'กรุณากรอกเป็นตัวเลข' }).min(0, 'ต้องไม่ติดลบ').optional()

export const formSchema = z
  .object({
    code: z.string().min(1, 'กรุณากรอกรหัส'),
    name: z.string().min(1, 'กรุณากรอกชื่อ'),
    categoryId: z.string().min(1, 'กรุณาเลือกหมวดหมู่'),
    baseUnitId: z.string().min(1, 'กรุณาเลือกหน่วยหลัก'),
    minimumStock: nonNegative,
    maximumStock: nonNegative,
    defaultCost: nonNegative,
    description: z.string().optional(),
    unitConversions: z.array(
      z.object({
        unitId: z.string().min(1, 'กรุณาเลือกหน่วย'),
        factor: z.coerce.number().positive('ต้องมากกว่า 0'),
      }),
    ),
    tags: z.string().optional(),
    consignmentOwner: z.string().optional(),
  })
  .superRefine((values, ctx) => {
    const seen = new Set<string>()
    values.unitConversions.forEach((conversion, index) => {
      if (!conversion.unitId) {
        return
      }
      if (conversion.unitId === values.baseUnitId) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['unitConversions', index, 'unitId'], message: 'ต้องไม่ซ้ำกับหน่วยหลัก' })
      } else if (seen.has(conversion.unitId)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['unitConversions', index, 'unitId'], message: 'เลือกหน่วยนี้ไปแล้ว' })
      }
      seen.add(conversion.unitId)
    })
  })

export type FormValues = z.infer<typeof formSchema>

/** "ผัก, ของสด" -> ['ผัก', 'ของสด'] (trimmed, blanks and duplicates dropped). */
export function parseTags(text: string | undefined): string[] {
  return [
    ...new Set(
      (text ?? '')
        .split(',')
        .map((tag) => tag.trim())
        .filter(Boolean),
    ),
  ]
}

/** "1 ลัง = 12 ขวด, 1 แพ็ค = 6 ขวด" -- empty string when the ingredient has no pack units. */
export function formatConversions(ingredient: Ingredient, unitById: Map<string, Unit>): string {
  const baseName = unitById.get(ingredient.baseUnitId)?.name ?? ''
  return (ingredient.unitConversions ?? [])
    .map((conversion) => {
      const unit = unitById.get(conversion.unitId)
      return unit ? `1 ${unit.name} = ${formatNumber(conversion.factor)} ${baseName}` : null
    })
    .filter((text): text is string => text !== null)
    .join(', ')
}

/** The edited part of a form: untouched fields stay out, so they can't undo someone else's change. */
export function changedFields<T extends object>(values: T, dirty: Partial<Record<keyof T, unknown>>): Partial<T> {
  return Object.fromEntries(Object.entries(values).filter(([key]) => Boolean(dirty[key as keyof T]))) as Partial<T>
}
