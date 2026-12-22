import { useId } from 'react'
import type { CountRoundScope } from '@/api/endpoints/stockCounts'
import { Card, CardBody } from '@/components/Card'
import { ChipGroup } from '@/components/ChipGroup'
import { Input } from '@/components/Input'
import { useCategories, useZones } from '@/hooks/useMasterData'
import type { RoundErrors, RoundForm } from '../countRoundForm'

const SCOPES: Array<{ value: CountRoundScope; label: string }> = [
  { value: 'ALL', label: 'ทุกอย่างในโซน' },
  { value: 'HIGH_VALUE', label: 'ของที่ใช้เงินมากที่สุด' },
  { value: 'CATEGORIES', label: 'เลือกหมวดหมู่' },
]

interface RoundCardProps {
  form: RoundForm
  errors: RoundErrors
  onChange: (patch: Partial<RoundForm>) => void
  onRemove: () => void
}

export function RoundCard({ form, errors, onChange, onRemove }: RoundCardProps) {
  const id = useId()
  const { rows: zones } = useZones()
  const { rows: categories } = useCategories()

  return (
    <Card>
      <CardBody className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_10rem]">
          <Input id={`${id}-name`} label="ชื่อรอบ" maxLength={60} value={form.name} error={errors.name} onChange={(event) => onChange({ name: event.target.value })} />
          <Input
            id={`${id}-days`}
            label="นับทุกกี่วัน"
            type="number"
            inputMode="numeric"
            min="1"
            max="90"
            value={form.everyDays}
            error={errors.everyDays}
            onChange={(event) => onChange({ everyDays: event.target.value })}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-text-primary">นับอะไร</span>
          <ChipGroup label="นับอะไร" options={SCOPES} value={form.scope} onChange={(scope) => onChange({ scope })} />
        </div>
        {form.scope === 'HIGH_VALUE' ? (
          <div className="sm:max-w-xs">
            <Input
              id={`${id}-top`}
              label="กี่รายการต่อโซน"
              type="number"
              inputMode="numeric"
              min="1"
              max="100"
              value={form.topCount}
              error={errors.topCount}
              hint="ระบบเลือกให้จากมูลค่าที่ใช้ใน 30 วันล่าสุด"
              onChange={(event) => onChange({ topCount: event.target.value })}
            />
          </div>
        ) : null}
        {form.scope === 'CATEGORIES' ? (
          <CheckList
            legend="หมวดหมู่ที่ต้องนับ"
            options={(categories ?? []).filter((row) => row.status === 'ACTIVE' || form.categoryIds.includes(row._id))}
            value={form.categoryIds}
            error={errors.categoryIds}
            onChange={(categoryIds) => onChange({ categoryIds })}
          />
        ) : null}
        <CheckList
          legend="โซน (ไม่เลือก = ทุกโซน)"
          options={(zones ?? []).filter((row) => row.status === 'ACTIVE' || form.zoneIds.includes(row._id))}
          value={form.zoneIds}
          onChange={(zoneIds) => onChange({ zoneIds })}
        />
        <button type="button" className="row-action self-start text-danger" aria-label={`ลบรอบ ${form.name}`} onClick={onRemove}>
          ลบรอบนี้
        </button>
      </CardBody>
    </Card>
  )
}

interface CheckListProps {
  legend: string
  options: Array<{ _id: string; name: string }>
  value: string[]
  error?: string
  onChange: (value: string[]) => void
}

function CheckList({ legend, options, value, error, onChange }: CheckListProps) {
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-sm font-medium text-text-primary">{legend}</legend>
      <div className="flex flex-wrap gap-x-5">
        {options.map((option) => (
          <label key={option._id} className="flex min-h-10 items-center gap-2 text-sm text-text-primary">
            <input
              type="checkbox"
              className="size-5 accent-primary"
              checked={value.includes(option._id)}
              onChange={(event) => onChange(event.target.checked ? [...value, option._id] : value.filter((id) => id !== option._id))}
            />
            {option.name}
          </label>
        ))}
      </div>
      {error ? <span className="text-sm text-danger">{error}</span> : null}
    </fieldset>
  )
}
