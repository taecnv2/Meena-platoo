import type { ButtonHTMLAttributes } from 'react'
import { Pencil, type LucideIcon } from 'lucide-react'
import { cn } from '@/utils/cn'

const TONE = { primary: 'text-primary', muted: 'text-text-secondary', danger: 'text-danger' }

interface RowActionProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon?: LucideIcon
  tone?: keyof typeof TONE
}

/** A text button inside a table row. */
export function RowAction({ icon: Icon, tone = 'primary', className, children, ...props }: RowActionProps) {
  return (
    <button type="button" className={cn('row-action', TONE[tone], className)} {...props}>
      {Icon ? <Icon className="size-4" /> : null} {children}
    </button>
  )
}

export function EditAction({ onClick }: { onClick: () => void }) {
  return (
    <RowAction icon={Pencil} onClick={onClick}>
      แก้ไข
    </RowAction>
  )
}
