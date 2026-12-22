import { forwardRef, type InputHTMLAttributes } from 'react'
import { cn } from '@/utils/cn'

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string
  error?: string
  hint?: string
}

export const Input = forwardRef<HTMLInputElement, InputProps>(({ label, error, hint, className, id, inputMode, ...props }, ref) => {
  const inputId = id ?? props.name
  // Number fields open the numeric keypad on phones unless the caller asks otherwise.
  const resolvedInputMode = inputMode ?? (props.type === 'number' ? 'decimal' : undefined)
  const describedBy = inputId && (error || hint) ? `${inputId}-help` : undefined
  return (
    <div className="flex flex-col gap-1.5">
      {label ? (
        <label htmlFor={inputId} className="text-sm font-medium text-text-primary">
          {label}
        </label>
      ) : null}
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
        {...props}
      />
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
