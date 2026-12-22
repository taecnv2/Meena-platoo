import { useState } from 'react'
import { Input } from './Input'
import { Button } from './Button'
import { cn } from '@/utils/cn'
import { DATE_PRESETS, DATE_PRESET_LABEL, getPresetRange, type DatePresetKey, type DateRangeValue } from '@/utils/dateRange'

interface DateRangeFilterProps {
  value: DateRangeValue
  onChange: (value: DateRangeValue) => void
  className?: string
}

export function DateRangeFilter({ value, onChange, className }: DateRangeFilterProps) {
  const [activePreset, setActivePreset] = useState<DatePresetKey | null>(null)

  const handlePreset = (preset: DatePresetKey) => {
    setActivePreset(preset)
    onChange(getPresetRange(preset))
  }

  const handleManualChange = (field: 'dateFrom' | 'dateTo', newValue: string) => {
    setActivePreset(null)
    onChange({ ...value, [field]: newValue || null })
  }

  const handleClear = () => {
    setActivePreset(null)
    onChange({ dateFrom: null, dateTo: null })
  }

  return (
    <div className={cn('flex min-w-0 flex-col gap-3', className)}>
      {/* One swipeable row on phones so the presets don't push the results below the fold;
          it runs to the screen edge (AppLayout's px-3) so a cut-off chip reads as "swipe for more". */}
      <div className="-mx-3 flex items-center gap-2 overflow-x-auto px-3 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
        {DATE_PRESETS.map((preset) => (
          <button
            key={preset}
            type="button"
            aria-pressed={activePreset === preset}
            onClick={() => handlePreset(preset)}
            className={cn(
              'h-10 shrink-0 whitespace-nowrap rounded-xl border px-3 text-sm font-medium transition-colors',
              activePreset === preset
                ? 'border-primary bg-primary-light text-primary'
                : 'border-border bg-white text-text-secondary hover:bg-slate-50',
            )}
          >
            {DATE_PRESET_LABEL[preset]}
          </button>
        ))}
        {value.dateFrom || value.dateTo ? (
          <Button type="button" variant="ghost" size="sm" className="shrink-0 whitespace-nowrap" onClick={handleClear}>
            ล้างตัวกรอง
          </Button>
        ) : null}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:max-w-xs">
        <Input
          type="date"
          label="ตั้งแต่วันที่"
          value={value.dateFrom ?? ''}
          max={value.dateTo ?? undefined}
          onChange={(event) => handleManualChange('dateFrom', event.target.value)}
        />
        <Input
          type="date"
          label="ถึงวันที่"
          value={value.dateTo ?? ''}
          min={value.dateFrom ?? undefined}
          onChange={(event) => handleManualChange('dateTo', event.target.value)}
        />
      </div>
    </div>
  )
}
