import { z } from 'zod'

export const isBlank = (value: string) => value.trim() === ''

export const toNumber = (value: string) => Number(value.trim())

const positiveText = (message: string) =>
  z.string().refine((value) => !isBlank(value) && Number.isFinite(toNumber(value)) && toNumber(value) > 0, message)

const optionalNonNegativeText = z
  .string()
  .refine((value) => isBlank(value) || (Number.isFinite(toNumber(value)) && toNumber(value) >= 0), 'ต้องเป็นตัวเลขที่ไม่ติดลบ')

const optionalPositiveText = z
  .string()
  .refine((value) => isBlank(value) || (Number.isFinite(toNumber(value)) && toNumber(value) > 0), 'ต้องมากกว่า 0')

export const formSchema = z
  .object({
    zoneId: z.string().min(1, 'กรุณาเลือกโซน'),
    inputIngredientId: z.string().min(1, 'กรุณาเลือกวัตถุดิบตั้งต้น'),
    inputQuantity: positiveText('กรุณากรอกจำนวนที่มากกว่า 0'),
    // Optional: UnitSelect disables itself when the ingredient has a single unit, and RHF may then drop the value.
    inputUnitId: z.string().optional(),
    inputUnitCost: optionalNonNegativeText,
    outputs: z
      .array(
        z.object({
          ingredientId: z.string().min(1, 'กรุณาเลือกสินค้าที่ได้'),
          quantity: positiveText('กรุณากรอกจำนวนที่มากกว่า 0'),
          unitId: z.string().optional(),
          portionWeight: optionalPositiveText,
        }),
      )
      .min(1, 'กรุณาเพิ่มสินค้าที่ได้อย่างน้อย 1 รายการ'),
    wasteQuantity: optionalNonNegativeText,
    updateDefaultCost: z.boolean(),
    remark: z.string(),
  })
  .superRefine((values, ctx) => {
    const seen = new Set<string>()
    values.outputs.forEach((output, index) => {
      if (!output.ingredientId) {
        return
      }
      if (output.ingredientId === values.inputIngredientId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['outputs', index, 'ingredientId'],
          message: 'ต้องไม่ใช่วัตถุดิบตั้งต้น',
        })
      } else if (seen.has(output.ingredientId)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['outputs', index, 'ingredientId'], message: 'เลือกสินค้านี้ซ้ำแล้ว' })
      }
      seen.add(output.ingredientId)
    })
  })

export type FormValues = z.infer<typeof formSchema>

export const EMPTY_OUTPUT: FormValues['outputs'][number] = { ingredientId: '', quantity: '', unitId: '', portionWeight: '' }

export const emptyForm = (zoneId: string): FormValues => ({
  zoneId,
  inputIngredientId: '',
  inputQuantity: '',
  inputUnitId: '',
  inputUnitCost: '',
  outputs: [{ ...EMPTY_OUTPUT }],
  wasteQuantity: '',
  updateDefaultCost: false,
  remark: '',
})

export const optionalNumber = (value: string | undefined) => (value === undefined || isBlank(value) ? undefined : toNumber(value))
