import { cn } from '@/utils/cn'

interface ChipGroupProps<T extends string> {
  /** What is being chosen, for screen readers. */
  label: string
  options: ReadonlyArray<{ value: T; label: string }>
  value: T | null
  onChange: (value: T) => void
  className?: string
}

/** One choice out of a few, all visible at once. */
export function ChipGroup<T extends string>({ label, options, value, onChange, className }: ChipGroupProps<T>) {
  return (
    <div role="group" aria-label={label} className={cn('flex flex-wrap gap-2', className)}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className={cn(
            'min-h-11 rounded-full border px-4 text-sm font-medium transition-colors',
            option.value === value
              ? 'border-primary bg-primary text-white'
              : 'border-slate-300/80 bg-white/80 text-text-primary hover:bg-white',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}
