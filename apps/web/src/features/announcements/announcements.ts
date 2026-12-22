import { PERMISSIONS, type PermissionCode } from '@/constants/permissions'

interface AnnouncementBase {
  /** `<date>-<slug>`. People's acknowledgements refer to it: never change one that has reached prod. */
  id: string
  /** The day it goes live, YYYY-MM-DD in restaurant time. */
  date: string
  title: string
  summary: string
  /** How to use it, one short sentence each. */
  steps?: string[]
  /** Any one of these is enough to see it; leave out to tell everyone. */
  permissions?: PermissionCode[]
  action?: { label: string; path: string }
}

/** `new` shows as a bar; `changed` (an existing way of working is different now) opens as a dialog. */
export type Announcement =
  | (AnnouncementBase & { kind: 'new' })
  | (AnnouncementBase & { kind: 'changed'; before: string; after: string })

/**
 * What users are told after a release, newest first. Write for the kitchen, not for developers.
 * This file is downloaded by every signed-in browser: nothing confidential.
 */
export const ANNOUNCEMENTS: Announcement[] = [
  {
    id: '2026-12-23-send-to-supplier',
    date: '2026-12-23',
    kind: 'new',
    title: 'ส่งใบสั่งซื้อให้ Supplier ได้จากหน้าใบสั่งซื้อ',
    summary: 'ไม่ต้องพิมพ์รายการเองแล้ว ระบบเตรียมข้อความสำหรับวางใน LINE และใบสั่งซื้อ PDF ให้',
    steps: [
      'เปิดใบสั่งซื้อที่อนุมัติแล้ว กด ส่งให้ Supplier',
      'กด คัดลอกข้อความ ไปวางในแชท หรือ ดาวน์โหลด PDF ที่มีราคา',
    ],
    permissions: [PERMISSIONS.PURCHASING_CREATE],
    action: { label: 'เปิดใบสั่งซื้อ', path: '/purchasing' },
  },
  {
    id: '2026-12-23-whats-new',
    date: '2026-12-23',
    kind: 'new',
    title: 'มีของใหม่เมื่อไร ระบบจะบอกคุณเอง',
    summary:
      'เมื่อระบบเพิ่มหรือเปลี่ยนอะไรที่เกี่ยวกับงานของคุณ จะมีแถบขึ้นด้านบนของหน้าจอ ย้อนอ่านได้ที่เมนู มีอะไรใหม่',
    action: { label: 'เปิดหน้ามีอะไรใหม่', path: '/whats-new' },
  },
]
