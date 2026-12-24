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
    id: '2026-12-24-server-start-wait',
    date: '2026-12-24',
    kind: 'new',
    title: 'เข้าระบบครั้งแรกของวัน รอได้เลย ไม่ต้องกดซ้ำ',
    summary: 'ถ้าไม่มีใครใช้งานมาสักพัก ระบบต้องใช้เวลาเริ่มทำงานประมาณ 1 นาที หน้าจอจะบอกและพาเข้าให้เองเมื่อพร้อม',
  },
  {
    id: '2026-12-23-weekday-forecast',
    date: '2026-12-23',
    kind: 'changed',
    title: 'ควรสั่งซื้อ เผื่อวันที่ใช้มากให้แล้ว',
    summary: 'ระบบดูว่าวันไหนในสัปดาห์ใช้ของมาก แล้วคิดจำนวนที่ควรสั่งตามวันที่จะมาถึงจริง',
    before: 'คิดว่าทุกวันใช้เท่ากัน สั่งวันศุกร์อาจไม่พอเสาร์อาทิตย์',
    after: 'สั่งก่อนวันที่ใช้มาก ระบบแนะนำมากขึ้น สั่งก่อนวันที่ใช้น้อย ระบบแนะนำน้อยลง',
    steps: [
      'เปิดหน้าควรสั่งซื้อ ใต้ชื่อวัตถุดิบบอกว่ารอบนี้คาดว่าใช้เท่าไร',
      'กดชื่อวัตถุดิบในหน้าสต๊อกคงเหลือ เพื่อดูว่าใช้มากวันไหน',
      'เริ่มคิดตามวันเมื่อมีข้อมูลครบ 4 สัปดาห์',
    ],
    permissions: [PERMISSIONS.PURCHASING_CREATE],
    action: { label: 'เปิดหน้าควรสั่งซื้อ', path: '/purchasing/reorder' },
  },
  {
    id: '2026-12-23-zone-minimums',
    date: '2026-12-23',
    kind: 'new',
    title: 'ตั้งขั้นต่ำแยกแต่ละโซนได้',
    summary: 'ของในครัวหรือหน้าร้านลดลงถึงขั้นต่ำของโซนเมื่อไร คนในโซนได้แจ้งเตือนให้เบิกเพิ่ม',
    steps: ['เปิด ข้อมูลพื้นฐาน > ขั้นต่ำแยกตามโซน แล้วเลือกโซน', 'กรอกเอง หรือกด เติมค่าแนะนำ แล้วกด บันทึก'],
    permissions: [PERMISSIONS.INGREDIENTS_UPDATE],
    action: { label: 'ตั้งขั้นต่ำของโซน', path: '/master-data/zone-minimums' },
  },
  {
    id: '2026-12-23-pinned-menu',
    date: '2026-12-23',
    kind: 'new',
    title: 'ปักหมุดเมนูที่ใช้บ่อยไว้บนสุดได้',
    summary: 'เลือกได้ไม่เกิน 8 เมนู 2 อันแรกขึ้นแถบล่างบนมือถือด้วย ตามไปทุกเครื่องที่คุณเข้าระบบ',
    steps: [
      'เปิดเมนู กด ปักเมนูที่ใช้บ่อย บนสุด',
      'กดหมุดท้ายเมนูที่ต้องการ ใช้ปุ่มลูกศรจัดลำดับ',
      'กด เสร็จ เพื่อบันทึก',
    ],
  },
  {
    id: '2026-12-23-supplier-bills',
    date: '2026-12-23',
    kind: 'new',
    title: 'จดบิล Supplier และเตือนก่อนครบกำหนดจ่าย',
    summary: 'เห็นว่าค้างจ่ายใครเท่าไร ครบกำหนดเมื่อไร จ่ายบางส่วนหรือลดหนี้ก็จดได้ ระบบไม่ได้โอนเงินให้',
    steps: [
      'ตั้งเครดิตกี่วันที่ ข้อมูลพื้นฐาน > Supplier',
      'รับของแล้วเปิด จัดซื้อ > บิลและการจ่าย กด ทำบิล',
      'จ่ายแล้วติ๊กบิล กด บันทึกการจ่าย (ผู้มีสิทธิ์อนุมัติใบสั่งซื้อ)',
    ],
    permissions: [PERMISSIONS.PURCHASING_CREATE, PERMISSIONS.PURCHASING_APPROVE],
    action: { label: 'เปิดหน้าบิล', path: '/purchasing/bills' },
  },
  {
    id: '2026-12-23-count-rounds',
    date: '2026-12-23',
    kind: 'changed',
    title: 'ตั้งรอบตรวจนับได้ ของแพงนับบ่อย ของทั่วไปนับห่าง',
    summary: 'หน้าตรวจนับบอกว่าโซนไหนถึงรอบนับอะไร และเตือนที่กระดิ่งตอนเช้าเมื่อครบกำหนด',
    before: 'ทุกโซนถูกเตือนให้นับทั้งโซนทุก 7 วัน นับกี่รายการก็ถือว่านับแล้ว',
    after: 'ตั้งได้หลายรอบ และต้องนับอย่างน้อยครึ่งหนึ่งของรายการในรอบ จึงถือว่านับแล้ว',
    steps: ['เปิดหน้าตรวจนับ กด เริ่มนับ ท้ายรอบที่ถึงกำหนด', 'เจ้าของและผู้จัดการร้านกด ตั้งรอบตรวจนับ เพื่อเพิ่มหรือแก้รอบ'],
    permissions: [PERMISSIONS.STOCK_COUNT_CREATE, PERMISSIONS.STOCK_COUNT_APPROVE],
    action: { label: 'เปิดหน้าตรวจนับ', path: '/stock-counts' },
  },
  {
    id: '2026-12-23-prep-recipes',
    date: '2026-12-23',
    kind: 'new',
    title: 'บันทึกการทำน้ำจิ้ม น้ำพริก น้ำซุปตามสูตรได้',
    summary: 'บอกแค่ว่าทำกี่สูตร ระบบตัดวัตถุดิบทุกอย่างและเพิ่มของที่ได้ให้ ต้นทุนเมนูที่ใช้จึงตรงขึ้น',
    steps: [
      'เจ้าของหรือผู้จัดการใส่สูตรที่ ข้อมูลพื้นฐาน > สูตรซอสและของเตรียม',
      'คนทำเปิด แปรรูป / แบ่ง Portion เลือก ทำตามสูตร แล้วใส่ว่าทำกี่สูตร',
    ],
    permissions: [PERMISSIONS.PRODUCTION_CREATE, PERMISSIONS.RECIPES_UPDATE],
    action: { label: 'เปิดหน้าแปรรูป', path: '/production' },
  },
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
