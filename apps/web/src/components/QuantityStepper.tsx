import { Minus, Plus } from 'lucide-react'
import { cn } from '@/utils/cn'

interface QuantityStepperProps {
  /** Kept as text so an empty box stays empty ("not counted yet") instead of becoming 0. */
  value: string
  onChange: (value: string) => void
  /** What is being entered, for screen readers. */
  label: string
  placeholder?: string
  isInvalid?: boolean
  className?: string
}

const step = (value: string, delta: number) =>
  String(Math.max(0, Math.round(((Number(value) || 0) + delta) * 10000) / 10000))

/** − [n] + with thumb-sized buttons, for keying quantities on a phone. */
export function QuantityStepper({ value, onChange, label, placeholder, isInvalid, className }: QuantityStepperProps) {
  const buttonClass = 'flex size-11 shrink-0 items-center justify-center text-primary transition-colors hover:bg-primary-light'
  return (
    <div
      className={cn(
        'flex h-11 w-40 items-center overflow-hidden rounded-xl border bg-white/90 focus-within:border-primary focus-within:ring-4 focus-within:ring-primary/15',
        isInvalid ? 'border-danger' : 'border-slate-300/80',
        className,
      )}
    >
      <button type="button" className={buttonClass} onClick={() => onChange(step(value, -1))} aria-label={`ลด ${label}`}>
        <Minus className="size-4" />
      </button>
      <input
        type="number"
        inputMode="decimal"
        min="0"
        step="any"
        aria-label={label}
        aria-invalid={isInvalid || undefined}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="num h-full w-full min-w-0 bg-transparent text-center text-base font-semibold text-text-primary outline-none"
      />
      <button type="button" className={buttonClass} onClick={() => onChange(step(value, 1))} aria-label={`เพิ่ม ${label}`}>
        <Plus className="size-4" />
      </button>
    </div>
  )
}
