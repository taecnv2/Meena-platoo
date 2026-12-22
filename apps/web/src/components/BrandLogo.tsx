import { cn } from '@/utils/cn'

export type BrandLogoVariant = 'full' | 'compact' | 'mobile' | 'sidebar'

interface BrandLogoProps {
  variant?: BrandLogoVariant
  className?: string
}

/**
 * Placeholder brand mark for Meena Platoo. Swap the mark markup below for the real
 * logo asset later without touching any layout that renders <BrandLogo />.
 */
export function BrandLogo({ variant = 'full', className }: BrandLogoProps) {
  const mark = (
    <span className="num flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-accent text-sm font-bold text-white shadow-md shadow-primary/30">
      MP
    </span>
  )

  if (variant === 'compact' || variant === 'mobile') {
    return <div className={cn('flex items-center', className)}>{mark}</div>
  }

  return (
    <div className={cn('flex items-center gap-3', className)}>
      {mark}
      <div className="flex flex-col leading-tight">
        <span className="whitespace-nowrap text-[0.95rem] font-bold text-text-primary">Meena Platoo</span>
        {variant === 'full' ? <span className="whitespace-nowrap text-xs text-text-secondary">ระบบจัดการสต๊อก</span> : null}
      </div>
    </div>
  )
}
