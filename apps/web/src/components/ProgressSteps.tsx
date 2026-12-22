import { Check, X } from 'lucide-react'
import { cn } from '@/utils/cn'

export interface ProgressStep {
  label: string
  detail: string
  state: 'done' | 'current' | 'waiting' | 'stopped'
}

/** Where a document stands: who did each step and when. */
export function ProgressSteps({ steps }: { steps: ProgressStep[] }) {
  return (
    <ol className="glass grid gap-3 rounded-2xl px-5 py-4 sm:auto-cols-fr sm:grid-flow-col">
      {steps.map((step, index) => (
        <li key={step.label} className="flex items-center gap-3" aria-current={step.state === 'current' ? 'step' : undefined}>
          <span
            className={cn(
              'num flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold',
              step.state === 'done' && 'bg-success-light text-green-800',
              step.state === 'current' && 'bg-primary text-white',
              step.state === 'waiting' && 'bg-slate-100 text-slate-600',
              step.state === 'stopped' && 'bg-danger-light text-red-800',
            )}
          >
            {step.state === 'done' ? <Check className="size-4" /> : step.state === 'stopped' ? <X className="size-4" /> : index + 1}
          </span>
          <span className="flex min-w-0 flex-col">
            <span className="text-sm font-semibold text-text-primary">{step.label}</span>
            <span className="text-xs text-text-secondary">{step.detail}</span>
          </span>
        </li>
      ))}
    </ol>
  )
}
