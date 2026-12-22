import { forwardRef, useId, useState, type InputHTMLAttributes } from 'react'
import { cn } from '@/utils/cn'

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string
  error?: string
  hint?: string
}

export const Input = forwardRef<HTMLInputElement, InputProps>(({ label, error, hint, className, id, inputMode, onChange, ...props }, ref) => {
  // Fall back to a generated id so the label is always tied to its field (filters often pass no name).
  const generatedId = useId()
  const inputId = id ?? props.name ?? generatedId
  // Number fields open the numeric keypad on phones unless the caller asks otherwise.
  const resolvedInputMode = inputMode ?? (props.type === 'number' ? 'decimal' : undefined)
  const describedBy = error || hint ? `${inputId}-help` : undefined
  // iOS shows nothing at all in an empty date field, so it gets a hint there (see .ios-date-hint).
  const [typedValue, setTypedValue] = useState(props.defaultValue ?? '')
  const showDateHint = props.type === 'date' && (props.value ?? typedValue) === ''
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      {label ? (
        <label htmlFor={inputId} className="text-sm font-medium text-text-primary">
          {label}
        </label>
      ) : null}
      <div className="relative">
        <input
          ref={ref}
          id={inputId}
          inputMode={resolvedInputMode}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(
            'h-11 w-full rounded-xl border bg-white/90 px-3 text-sm text-text-primary outline-none transition-colors',
            'placeholder:text-text-secondary focus:border-primary focus:ring-4 focus:ring-primary/15',
            error ? 'border-danger' : 'border-slate-300/80',
            className,
          )}
          onChange={(event) => {
            setTypedValue(event.target.value)
            onChange?.(event)
          }}
          {...props}
        />
        {showDateHint ? (
          <span aria-hidden className="ios-date-hint pointer-events-none absolute inset-y-0 left-3 items-center text-base text-text-secondary">
            เลือกวันที่
          </span>
        ) : null}
      </div>
      {error ? (
        <span id={describedBy} className="text-sm text-danger">
          {error}
        </span>
      ) : hint ? (
        <span id={describedBy} className="text-sm text-text-secondary">
          {hint}
        </span>
      ) : null}
    </div>
  )
})
Input.displayName = 'Input'
