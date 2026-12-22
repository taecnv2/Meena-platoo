import { cn } from '@/utils/cn'

export const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    'flex min-h-10 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition-all',
    isActive
      ? 'bg-gradient-to-r from-primary to-accent text-white shadow-md shadow-primary/30'
      : 'text-slate-700 hover:bg-primary/8 hover:text-primary',
  )
