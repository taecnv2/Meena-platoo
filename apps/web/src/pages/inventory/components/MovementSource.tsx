import { Link } from 'react-router-dom'
import { PERMISSIONS, type PermissionCode } from '@/constants/permissions'
import { usePermission } from '@/hooks/usePermission'
import type { MovementDocument, StockMovement } from '@/types/entities'
import { formatCalendarDate } from '@/utils/calendarDate'

const DOCUMENTS: Record<MovementDocument['type'], { label: string; permission: PermissionCode; path: (id: string) => string }> = {
  PURCHASE_ORDER: { label: 'ใบสั่งซื้อ', permission: PERMISSIONS.PURCHASING_READ, path: (id) => `/purchasing/${id}` },
  REQUISITION: { label: 'ใบเบิก', permission: PERMISSIONS.REQUISITION_READ, path: (id) => `/requisitions/${id}` },
  STOCK_COUNT: { label: 'ตรวจนับ', permission: PERMISSIONS.STOCK_COUNT_READ, path: (id) => `/stock-counts/${id}` },
  WASTE: { label: 'ของเสีย', permission: PERMISSIONS.WASTE_READ, path: () => '/waste' },
  PRODUCTION: { label: 'แปรรูป', permission: PERMISSIONS.PRODUCTION_READ, path: () => '/production' },
  SALES: { label: 'ยอดขาย', permission: PERMISSIONS.SALES_READ, path: () => '/sales' },
}

/** Movements without a document of their own. */
const ENTRY_LABEL: Record<string, string> = {
  TRANSFER: 'โอนโดยตรง',
  IMPORT: 'นำเข้าจาก Excel',
  UNIT_CHANGE: 'เปลี่ยนหน่วยหลัก',
}

/** Where a movement came from: its document and the supplier's bill number. */
export function MovementSource({ movement }: { movement: StockMovement }) {
  const { document, invoiceNo } = movement
  if (!document && !invoiceNo) {
    return <span className="text-text-secondary">{ENTRY_LABEL[movement.referenceType] ?? 'บันทึกเอง'}</span>
  }
  return (
    <span className="flex flex-col">
      {document ? <DocumentLink document={document} /> : null}
      {invoiceNo ? <span className="text-xs text-text-secondary">บิล {invoiceNo}</span> : null}
    </span>
  )
}

function DocumentLink({ document }: { document: MovementDocument }) {
  const { label, permission, path } = DOCUMENTS[document.type]
  const canOpen = usePermission(permission)
  const text = `${label} ${document.type === 'SALES' ? formatCalendarDate(document.code) : document.code}`
  return canOpen ? (
    <Link to={path(document.id)} className="font-medium text-primary hover:underline">
      {text}
    </Link>
  ) : (
    <span>{text}</span>
  )
}
