import { cn } from '@/utils/cn'

export type TileTone = 'default' | 'success' | 'warning' | 'danger'

const VALUE_CLASSES: Record<TileTone, string> = {
  default: 'text-text-primary',
  success: 'text-green-700',
  warning: 'text-amber-700',
  danger: 'text-red-700',
}

interface StatusTileProps {
  label: string
  value: string
  hint?: string
  tone?: TileTone
  /** With onClick the tile is a filter button; `isActive` shows it is applied. */
  isActive?: boolean
  onClick?: () => void
}

/** Compact number tile; doubles as a filter when clickable. */
export function StatusTile({ label, value, hint, tone = 'default', isActive, onClick }: StatusTileProps) {
  const content = (
    <>
      <span className="text-sm text-text-secondary">{label}</span>
      <span className={cn('num text-lg font-bold min-[380px]:text-xl sm:text-2xl', VALUE_CLASSES[tone])}>{value}</span>
      {hint ? <span className="text-xs text-text-secondary">{hint}</span> : null}
    </>
  )
  const className = 'glass flex min-h-24 flex-col items-start justify-start gap-0.5 rounded-2xl px-4 py-3 text-left'
  if (!onClick) {
    return <div className={className}>{content}</div>
  }
  return (
    <button
      type="button"
      aria-pressed={isActive}
      onClick={onClick}
      className={cn(className, 'transition-all hover:bg-white', isActive && 'ring-2 ring-primary')}
    >
      {content}
    </button>
  )
}
