import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { PERMISSIONS } from '@/constants/permissions'
import { usePermission } from '@/hooks/usePermission'

interface DetailLinkProps {
  id: string
  children: ReactNode
}

const LINK_CLASS = 'font-medium text-primary hover:underline'

/** An ingredient's name leading to its page, or plain text for roles that can't open it. */
export function IngredientLink({ id, children }: DetailLinkProps) {
  return usePermission(PERMISSIONS.INVENTORY_READ) ? (
    <Link to={`/master-data/ingredients/${id}`} className={LINK_CLASS}>
      {children}
    </Link>
  ) : (
    <span className="font-medium text-text-primary">{children}</span>
  )
}

/** The same for a supplier. */
export function SupplierLink({ id, children }: DetailLinkProps) {
  return usePermission(PERMISSIONS.SUPPLIERS_READ) ? (
    <Link to={`/master-data/suppliers/${id}`} className={LINK_CLASS}>
      {children}
    </Link>
  ) : (
    <span className="font-medium text-text-primary">{children}</span>
  )
}
