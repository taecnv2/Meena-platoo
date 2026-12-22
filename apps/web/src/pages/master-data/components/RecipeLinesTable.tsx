import { Select } from '@/components/Select'
import { cn } from '@/utils/cn'
import { formatCurrency } from '@/utils/format'
import type { CostedDraftLine, DraftLine } from './recipeLines'

interface RecipeLinesTableProps {
  lines: CostedDraftLine[]
  /** What the quantity is for: "ใช้ต่อจาน" or "ใช้ต่อ 1 สูตร". */
  quantityLabel: string
  canEdit: boolean
  showErrors: boolean
  onEdit: (ingredientId: string, patch: Partial<DraftLine>) => void
  onRemove: (ingredientId: string) => void
}

/** The ingredients of a recipe with their cost, editable in place. */
export function RecipeLinesTable({ lines, quantityLabel, canEdit, showErrors, onEdit, onRemove }: RecipeLinesTableProps) {
  if (lines.length === 0) {
    return null
  }
  return (
    <table className="table-stack w-full text-left text-sm">
      <thead className="text-text-secondary">
        <tr>
          <th className="py-2 pr-3 font-semibold">วัตถุดิบ</th>
          <th className="py-2 pr-3 font-semibold">{quantityLabel}</th>
          <th className="py-2 pr-3 text-right font-semibold">ราคาต่อหน่วย</th>
          <th className="py-2 pr-3 text-right font-semibold">ต้นทุน</th>
          {canEdit ? <th className="py-2 text-right font-semibold">ลบ</th> : null}
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-200/60">
        {lines.map((line) => (
          <tr key={line.ingredientId}>
            <td className="py-3 pr-3 font-semibold text-text-primary">{line.name}</td>
            <td className="py-3 pr-3" data-label={quantityLabel}>
              <span className="flex items-center gap-2">
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  aria-label={`${quantityLabel}: ${line.name}`}
                  aria-invalid={(showErrors && line.isInvalid) || undefined}
                  disabled={!canEdit}
                  value={line.quantity}
                  onChange={(event) => onEdit(line.ingredientId, { quantity: event.target.value })}
                  className={cn(
                    'num h-11 w-24 rounded-xl border bg-white/90 px-3 text-right text-base font-semibold outline-none focus:border-primary focus:ring-4 focus:ring-primary/15',
                    showErrors && line.isInvalid ? 'border-danger' : 'border-slate-300/80',
                  )}
                />
                <span className="w-32">
                  {line.unitOptions.length > 1 ? (
                    <Select
                      id={`recipe-unit-${line.ingredientId}`}
                      aria-label={`หน่วยของ ${line.name}`}
                      disabled={!canEdit}
                      placeholder={line.unitName ? undefined : 'เลือกหน่วย'}
                      options={line.unitOptions.map((option) => ({ value: option.unitId, label: option.name }))}
                      value={line.unitName ? line.unitId : ''}
                      onChange={(event) => onEdit(line.ingredientId, { unitId: event.target.value })}
                    />
                  ) : (
                    <span className="block text-left">{line.unitName || '-'}</span>
                  )}
                </span>
              </span>
            </td>
            <td className="num py-3 pr-3 text-right" data-label="ราคาต่อหน่วย">
              {line.unitCost ? formatCurrency(line.unitCost) : <span className="text-amber-700">ยังไม่มีราคา</span>}
            </td>
            <td className="num py-3 pr-3 text-right font-semibold" data-label="ต้นทุน">
              {formatCurrency(line.cost)}
            </td>
            {canEdit ? (
              <td className="py-1 text-right">
                <button
                  type="button"
                  className="row-action text-danger"
                  aria-label={`ลบ ${line.name}`}
                  onClick={() => onRemove(line.ingredientId)}
                >
                  ลบ
                </button>
              </td>
            ) : null}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
