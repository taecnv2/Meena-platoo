import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Card } from './Card'
import { cn } from '@/utils/cn'

interface SectionCardProps {
  title: string
  subtitle?: ReactNode
  link?: { to: string; label: string }
  children: ReactNode
  className?: string
}

/** A titled block inside a page, with an optional "see more" link. */
export function SectionCard({ title, subtitle, link, children, className }: SectionCardProps) {
  return (
    <Card className={cn('flex min-w-0 flex-col gap-3 p-4 sm:p-5', className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-text-primary">{title}</h2>
          {subtitle ? <p className="text-sm text-text-secondary">{subtitle}</p> : null}
        </div>
        {link ? (
          <Link
            to={link.to}
            className="-my-1 inline-flex min-h-10 shrink-0 items-center rounded-lg px-2 text-sm font-semibold text-primary hover:underline"
          >
            {link.label}
          </Link>
        ) : null}
      </div>
      {children}
    </Card>
  )
}
