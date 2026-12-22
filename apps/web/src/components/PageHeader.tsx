import type { ReactNode } from 'react'
import { cn } from '@/utils/cn'

interface PageHeaderProps {
  title: ReactNode
  description?: ReactNode
  /** Shown next to the title, e.g. a status Badge on a detail page. */
  badge?: ReactNode
  /** Buttons; they wrap under the title on narrow screens instead of squeezing it. */
  actions?: ReactNode
  className?: string
}

/** The one page title block every page uses: title, optional description and actions. */
export function PageHeader({ title, description, badge, actions, className }: PageHeaderProps) {
  return (
    <div className={cn('flex flex-wrap items-start justify-between gap-x-4 gap-y-3', className)}>
      <div className="min-w-0 flex-[1_1_16rem]">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-bold text-text-primary sm:text-2xl">{title}</h1>
          {badge}
        </div>
        {description ? <p className="mt-0.5 text-sm text-text-secondary">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  )
}
