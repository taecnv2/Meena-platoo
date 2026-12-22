import type { ReactNode } from 'react'
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react'
import { cn } from '@/utils/cn'

type AlertTone = 'info' | 'success' | 'warning' | 'danger'

const TONES: Record<AlertTone, { box: string; icon: typeof Info }> = {
  info: { box: 'border-info-border/60 bg-info-light/70 text-sky-950', icon: Info },
  success: { box: 'border-success-border/60 bg-success-light/70 text-green-950', icon: CheckCircle2 },
  warning: { box: 'border-warning-border/70 bg-warning-light/80 text-amber-950', icon: AlertTriangle },
  danger: { box: 'border-danger-border/70 bg-danger-light/80 text-red-900', icon: AlertCircle },
}

interface AlertProps {
  tone?: AlertTone
  title?: ReactNode
  children?: ReactNode
  className?: string
}

/** Inline note, warning or error inside a page (not a toast). Danger alerts are announced. */
export function Alert({ tone = 'info', title, children, className }: AlertProps) {
  const { box, icon: Icon } = TONES[tone]
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn('flex items-start gap-3 rounded-2xl border px-4 py-3 text-sm', box, className)}
    >
      <Icon className="mt-0.5 size-5 shrink-0" aria-hidden />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children}
      </div>
    </div>
  )
}
