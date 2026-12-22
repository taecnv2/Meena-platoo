import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { TrendingDown, TrendingUp } from 'lucide-react'
import { Card, CardBody } from './Card'
import { Sparkline } from './Sparkline'
import { cn } from '@/utils/cn'

interface StatCardProps {
  label: string
  value: string
  icon?: LucideIcon
  /**
   * `upIsGood: false` for costs like waste, where a drop is the good news; `null` when a change
   * is neither good nor bad (e.g. purchase volume), which shows it in neutral grey.
   */
  trend?: { value: number; label?: string; upIsGood?: boolean | null }
  tone?: 'default' | 'success' | 'warning' | 'danger'
  sparkline?: { values: number[]; color?: string; label?: string }
  footer?: ReactNode
}

const TONE_ICON_CLASSES: Record<NonNullable<StatCardProps['tone']>, string> = {
  default: 'bg-gradient-to-br from-primary to-accent text-white',
  success: 'bg-gradient-to-br from-green-400 to-green-600 text-white',
  warning: 'bg-gradient-to-br from-amber-400 to-amber-600 text-white',
  danger: 'bg-gradient-to-br from-red-400 to-red-600 text-white',
}

export function StatCard({ label, value, icon: Icon, trend, tone = 'default', sparkline, footer }: StatCardProps) {
  const isUp = trend ? trend.value >= 0 : false
  const isNeutral = trend?.upIsGood === null || trend?.value === 0
  const isGood = trend ? (trend.upIsGood === false ? trend.value <= 0 : isUp) : false
  const TrendIcon = isUp ? TrendingUp : TrendingDown

  return (
    <Card interactive>
      <CardBody className="flex h-full flex-col gap-2">
        <div className="flex items-start justify-between gap-3">
          <span className="text-sm text-text-secondary">{label}</span>
          {Icon ? (
            <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-xl shadow-sm', TONE_ICON_CLASSES[tone])}>
              <Icon className="size-5" />
            </span>
          ) : null}
        </div>
        <span className="num text-2xl font-bold text-text-primary sm:text-[1.7rem]">{value}</span>
        {trend || sparkline || footer ? (
          <div className="mt-auto flex flex-col gap-1">
            {/* On its own line: beside the sparkline a narrow card squeezed it into three. */}
            {trend ? (
              <span
                className={cn(
                  'num inline-flex w-fit max-w-full items-center whitespace-nowrap gap-1 rounded-full px-2 py-0.5 text-xs font-semibold',
                  isNeutral
                    ? 'bg-slate-100 text-slate-700'
                    : isGood
                      ? 'bg-success-light text-green-700'
                      : 'bg-danger-light text-red-700',
                )}
              >
                <TrendIcon className="size-3" />
                {isUp ? '+' : ''}
                {trend.value.toFixed(1)}% <span className="font-normal">{trend.label ?? ''}</span>
              </span>
            ) : null}
            {footer || sparkline ? (
              <div className="flex items-end justify-between gap-3">
                <span className="min-w-0 text-xs text-text-secondary">{footer}</span>
                {sparkline ? <Sparkline values={sparkline.values} color={sparkline.color} label={sparkline.label} /> : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </CardBody>
    </Card>
  )
}
