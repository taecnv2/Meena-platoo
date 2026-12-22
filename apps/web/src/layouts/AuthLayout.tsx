import type { ReactNode } from 'react'
import { BrandLogo } from '@/components/BrandLogo'

export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex justify-center">
          <BrandLogo variant="full" />
        </div>
        <div className="glass-strong animate-rise rounded-3xl p-6 sm:p-8">{children}</div>
      </div>
    </div>
  )
}
