import { forwardRef, useId, type SelectHTMLAttributes } from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '@/utils/cn'

interface SelectOption {
  value: string
  label: string
}

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string
  error?: string
  options: SelectOption[]
  placeholder?: string
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(({ label, error, options, placeholder, className, id, ...props }, ref) => {
  const generatedId = useId()
  const selectId = id ?? props.name ?? generatedId
  const errorId = error ? `${selectId}-error` : undefined
  return (
    <div className="flex flex-col gap-1.5">
      {label ? (
        <label htmlFor={selectId} className="text-sm font-medium text-text-primary">
          {label}
        </label>
      ) : null}
      {/* Our own chevron (same as SearchableSelect) instead of the browser's, which hugs the right edge. */}
      <div className="relative">
        <select
          ref={ref}
          id={selectId}
          aria-invalid={error ? true : undefined}
          aria-describedby={errorId}
          className={cn(
            'h-11 w-full appearance-none truncate rounded-xl border bg-white/90 pl-3 pr-9 text-sm text-text-primary outline-none transition-colors',
            'disabled:cursor-not-allowed disabled:opacity-60',
            'focus:border-primary focus:ring-4 focus:ring-primary/15',
            error ? 'border-danger' : 'border-slate-300/80',
            className,
          )}
          {...props}
        >
          {placeholder ? <option value="">{placeholder}</option> : null}
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-text-secondary" aria-hidden />
      </div>
      {error ? (
        <span id={errorId} className="text-sm text-danger">
          {error}
        </span>
      ) : null}
    </div>
  )
})
Select.displayName = 'Select'
