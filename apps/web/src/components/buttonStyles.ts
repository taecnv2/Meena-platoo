import { cn } from '@/utils/cn'

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost'
export type ButtonSize = 'sm' | 'md' | 'lg'

export const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-gradient-to-br from-primary to-accent text-white shadow-md shadow-primary/30 hover:shadow-lg hover:shadow-accent/35 hover:brightness-110 focus-visible:outline-primary',
  secondary:
    'bg-white/80 text-text-primary border border-slate-200 backdrop-blur hover:bg-white focus-visible:outline-primary',
  danger: 'bg-danger text-white hover:bg-red-700 focus-visible:outline-danger',
  ghost: 'bg-transparent text-text-primary hover:bg-primary/8 focus-visible:outline-primary',
}

export const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'h-10 px-3 text-sm',
  md: 'h-11 px-4 text-sm',
  lg: 'h-12 px-5 text-base',
}

/** Classes shared by <Button> and <LinkButton>, so a link can look exactly like a button. */
export function buttonClassName(variant: ButtonVariant = 'primary', size: ButtonSize = 'md', className?: string): string {
  return cn(
    'inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-all active:scale-[0.98]',
    'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2',
    VARIANT_CLASSES[variant],
    SIZE_CLASSES[size],
    className,
  )
}
