import type { LucideIcon } from 'lucide-react'
import {
  LayoutDashboard,
  Boxes,
  Package,
  PackagePlus,
  PackageMinus,
  ArrowLeftRight,
  SlidersHorizontal,
  ClipboardCheck,
  History,
  FileText,
  ListChecks,
  FilePlus,
  ShoppingCart,
  Trash2,
  Database,
  Gauge,
  Wheat,
  Tags,
  Ruler,
  Truck,
  MapPin,
  Settings,
  Users,
  ShieldCheck,
  History as AuditHistory,
  BarChart3,
  MapPinned,
  ClipboardList,
  GitCompareArrows,
  Wallet,
  ChefHat,
  FileSpreadsheet,
  CalendarDays,
  Receipt,
  ReceiptText,
  Wine,
  Home,
  BadgeDollarSign,
  CalendarClock,
  ShoppingBasket,
  LineChart,
  BellRing,
  ScanBarcode,
  CookingPot,
  Soup,
  FileUp,
  Calculator,
  TrendingUp,
  Scale,
  MessageSquareShare,
  Sparkles,
} from 'lucide-react'
import { PERMISSIONS, type PermissionCode } from './permissions'

export interface NavItem {
  label: string
  path: string
  permission: PermissionCode
  icon: LucideIcon
  /** For the phone tab bar, where a long name does not fit. */
  shortLabel?: string
}

export interface NavGroup {
  label: string
  icon: LucideIcon
  items: NavItem[]
}

/** Everyone's start page (quick actions + their latest requisitions); needs no permission. */
export const NAV_HOME = {
  label: 'หน้าแรก',
  path: '/home',
  icon: Home,
} as const

/** Release announcements, kept for looking back; needs no permission. */
export const NAV_WHATS_NEW = {
  label: 'มีอะไรใหม่',
  path: '/whats-new',
  icon: Sparkles,
} as const

export const NAV_STANDALONE: NavItem = {
  label: 'ภาพรวม',
  path: '/dashboard',
  permission: PERMISSIONS.DASHBOARD_READ,
  icon: LayoutDashboard,
}

export const NAV_GROUPS: NavGroup[] = [
  {
    label: 'สต๊อกสินค้า',
    icon: Boxes,
    items: [
      { label: 'สต๊อกคงเหลือ', path: '/inventory/balances', permission: PERMISSIONS.INVENTORY_READ, icon: Package, shortLabel: 'สต๊อก' },
      { label: 'รับสินค้า', path: '/inventory/stock-in', permission: PERMISSIONS.INVENTORY_CREATE, icon: PackagePlus },
      { label: 'จ่ายสินค้า', path: '/inventory/stock-out', permission: PERMISSIONS.INVENTORY_CREATE, icon: PackageMinus },
      { label: 'สแกนบาร์โค้ด', path: '/inventory/scan', permission: PERMISSIONS.INVENTORY_CREATE, icon: ScanBarcode, shortLabel: 'สแกน' },
      { label: 'โอนสินค้า', path: '/inventory/transfers', permission: PERMISSIONS.TRANSFER_READ, icon: ArrowLeftRight },
      { label: 'วันหมดอายุ', path: '/inventory/expiry', permission: PERMISSIONS.INVENTORY_READ, icon: CalendarClock },
      { label: 'แปรรูป / แบ่ง Portion', path: '/production', permission: PERMISSIONS.PRODUCTION_READ, icon: ChefHat, shortLabel: 'แปรรูป' },
      { label: 'ปรับปรุงสต๊อก', path: '/inventory/adjust', permission: PERMISSIONS.INVENTORY_ADJUST, icon: SlidersHorizontal, shortLabel: 'ปรับสต๊อก' },
      { label: 'ตรวจนับสต๊อก', path: '/stock-counts', permission: PERMISSIONS.STOCK_COUNT_READ, icon: ClipboardCheck, shortLabel: 'ตรวจนับ' },
      { label: 'ประวัติการเคลื่อนไหว', path: '/inventory/movements', permission: PERMISSIONS.INVENTORY_READ, icon: History, shortLabel: 'ประวัติ' },
    ],
  },
  {
    label: 'ขาย',
    icon: Calculator,
    items: [
      { label: 'นำเข้ายอดขาย', path: '/sales', permission: PERMISSIONS.SALES_READ, icon: FileUp, shortLabel: 'นำเข้ายอด' },
      { label: 'กรอกยอดขาย', path: '/sales/manual', permission: PERMISSIONS.SALES_CREATE, icon: Calculator, shortLabel: 'กรอกยอด' },
    ],
  },
  {
    label: 'ใบเบิกสินค้า',
    icon: FileText,
    items: [
      { label: 'รายการใบเบิก', path: '/requisitions', permission: PERMISSIONS.REQUISITION_READ, icon: ListChecks, shortLabel: 'ใบเบิก' },
      { label: 'สร้างใบเบิก', path: '/requisitions/new', permission: PERMISSIONS.REQUISITION_CREATE, icon: FilePlus },
    ],
  },
  {
    label: 'จัดซื้อ',
    icon: ShoppingCart,
    items: [
      { label: 'ควรสั่งซื้อ', path: '/purchasing/reorder', permission: PERMISSIONS.PURCHASING_CREATE, icon: ShoppingBasket },
      { label: 'ใบสั่งซื้อ', path: '/purchasing', permission: PERMISSIONS.PURCHASING_READ, icon: ListChecks },
      { label: 'สร้างใบสั่งซื้อ', path: '/purchasing/new', permission: PERMISSIONS.PURCHASING_CREATE, icon: FilePlus, shortLabel: 'สร้างใบสั่ง' },
      { label: 'บิลและการจ่าย', path: '/purchasing/bills', permission: PERMISSIONS.PURCHASING_READ, icon: ReceiptText, shortLabel: 'บิล' },
      { label: 'เทียบราคา Supplier', path: '/purchasing/prices', permission: PERMISSIONS.PURCHASING_READ, icon: LineChart, shortLabel: 'เทียบราคา' },
    ],
  },
  {
    label: 'ของเสีย',
    icon: Trash2,
    items: [{ label: 'รายการของเสีย', path: '/waste', permission: PERMISSIONS.WASTE_READ, icon: Trash2, shortLabel: 'ของเสีย' }],
  },
  {
    label: 'รายงาน',
    icon: BarChart3,
    items: [
      { label: 'กำไรต่อเมนู', path: '/reports/menu-profit', permission: PERMISSIONS.REPORTS_READ, icon: TrendingUp },
      { label: 'ควรใช้เทียบใช้จริง', path: '/reports/usage-variance', permission: PERMISSIONS.REPORTS_READ, icon: Scale, shortLabel: 'เทียบใช้จริง' },
      { label: 'สต๊อกรายวัน', path: '/reports/ledger', permission: PERMISSIONS.REPORTS_READ, icon: CalendarDays },
      { label: 'รายงานสต๊อก', path: '/reports/inventory', permission: PERMISSIONS.REPORTS_READ, icon: Wheat },
      { label: 'รายงานตามโซน', path: '/reports/zone', permission: PERMISSIONS.REPORTS_READ, icon: MapPinned, shortLabel: 'รายงานโซน' },
      { label: 'รายงานใบเบิกสินค้า', path: '/reports/requisition', permission: PERMISSIONS.REPORTS_READ, icon: ClipboardList, shortLabel: 'รายงานเบิก' },
      { label: 'รายงานจัดซื้อ', path: '/reports/purchase', permission: PERMISSIONS.REPORTS_READ, icon: ShoppingCart, shortLabel: 'รายงานซื้อ' },
      { label: 'ใบวางบิล Supplier', path: '/reports/supplier-statement', permission: PERMISSIONS.REPORTS_READ, icon: Receipt, shortLabel: 'ใบวางบิล' },
      { label: 'สินค้าฝากขาย', path: '/reports/consignment', permission: PERMISSIONS.REPORTS_READ, icon: Wine, shortLabel: 'ฝากขาย' },
      { label: 'รายงานของเสีย', path: '/reports/waste', permission: PERMISSIONS.REPORTS_READ, icon: Trash2, shortLabel: 'สรุปของเสีย' },
      { label: 'รายงานต้นทุน', path: '/reports/cost', permission: PERMISSIONS.REPORTS_READ, icon: Wallet, shortLabel: 'ต้นทุน' },
      { label: 'รายงานเปรียบเทียบ', path: '/reports/comparison', permission: PERMISSIONS.REPORTS_READ, icon: GitCompareArrows, shortLabel: 'เปรียบเทียบ' },
    ],
  },
  {
    label: 'ข้อมูลพื้นฐาน',
    icon: Database,
    items: [
      { label: 'วัตถุดิบ', path: '/master-data/ingredients', permission: PERMISSIONS.INGREDIENTS_READ, icon: Wheat },
      { label: 'สูตรอาหาร', path: '/master-data/recipes', permission: PERMISSIONS.RECIPES_READ, icon: CookingPot },
      { label: 'สูตรซอสและของเตรียม', path: '/master-data/prep-recipes', permission: PERMISSIONS.RECIPES_READ, icon: Soup, shortLabel: 'สูตรซอส' },
      { label: 'ตั้งราคาและขั้นต่ำ', path: '/master-data/pricing', permission: PERMISSIONS.INGREDIENTS_UPDATE, icon: BadgeDollarSign, shortLabel: 'ตั้งราคา' },
      { label: 'ขั้นต่ำแยกตามโซน', path: '/master-data/zone-minimums', permission: PERMISSIONS.INGREDIENTS_UPDATE, icon: Gauge, shortLabel: 'ขั้นต่ำโซน' },
      { label: 'ตั้งค่าสั่งซื้อและวันหมดอายุ', path: '/master-data/order-setup', permission: PERMISSIONS.INGREDIENTS_UPDATE, icon: BellRing, shortLabel: 'ตั้งค่าซื้อ' },
      { label: 'นำเข้าจาก Excel', path: '/master-data/import', permission: PERMISSIONS.INGREDIENTS_IMPORT, icon: FileSpreadsheet, shortLabel: 'นำเข้าไฟล์' },
      { label: 'หมวดหมู่', path: '/master-data/categories', permission: PERMISSIONS.CATEGORIES_READ, icon: Tags },
      { label: 'หน่วยนับ', path: '/master-data/units', permission: PERMISSIONS.UNITS_READ, icon: Ruler },
      { label: 'Supplier', path: '/master-data/suppliers', permission: PERMISSIONS.SUPPLIERS_READ, icon: Truck },
      { label: 'โซน', path: '/master-data/zones', permission: PERMISSIONS.ZONES_READ, icon: MapPin },
    ],
  },
  {
    label: 'จัดการระบบ',
    icon: Settings,
    items: [
      { label: 'ผู้ใช้งาน', path: '/management/users', permission: PERMISSIONS.USERS_READ, icon: Users },
      { label: 'บทบาท', path: '/management/roles', permission: PERMISSIONS.ROLES_READ, icon: ShieldCheck },
      { label: 'สรุปเข้า LINE', path: '/management/line', permission: PERMISSIONS.LINE_MANAGE, icon: MessageSquareShare, shortLabel: 'สรุป LINE' },
      { label: 'ประวัติการใช้งาน', path: '/management/audit-logs', permission: PERMISSIONS.AUDIT_READ, icon: AuditHistory, shortLabel: 'ประวัติใช้งาน' },
    ],
  },
]

export interface QuickAction {
  label: string
  description: string
  path: string
  permission: PermissionCode
  icon: LucideIcon
  /** Tailwind classes for the icon chip. */
  chip: string
}

/** The everyday jobs, surfaced as big buttons on the dashboard, the home page and the search box. */
export const QUICK_ACTIONS: QuickAction[] = [
  {
    label: 'รับสินค้าเข้า',
    description: 'ของเข้าจาก Supplier',
    path: '/inventory/stock-in',
    permission: PERMISSIONS.INVENTORY_CREATE,
    icon: PackagePlus,
    chip: 'bg-green-100 text-green-700',
  },
  {
    label: 'จ่ายสินค้าออก',
    description: 'ใช้ / ขาย / อาหารพนักงาน',
    path: '/inventory/stock-out',
    permission: PERMISSIONS.INVENTORY_CREATE,
    icon: PackageMinus,
    chip: 'bg-blue-100 text-blue-700',
  },
  {
    label: 'สร้างใบเบิก',
    description: 'ขอของจากคลังเข้าโซน',
    path: '/requisitions/new',
    permission: PERMISSIONS.REQUISITION_CREATE,
    icon: FilePlus,
    chip: 'bg-indigo-100 text-indigo-700',
  },
  {
    label: 'บันทึกของเสีย',
    description: 'ของเสีย / หมดอายุ',
    path: '/waste/new',
    permission: PERMISSIONS.WASTE_CREATE,
    icon: Trash2,
    chip: 'bg-red-100 text-red-700',
  },
  {
    label: 'ตรวจนับสต๊อก',
    description: 'นับของจริงเทียบระบบ',
    path: '/stock-counts',
    permission: PERMISSIONS.STOCK_COUNT_CREATE,
    icon: ClipboardCheck,
    chip: 'bg-sky-100 text-sky-700',
  },
  {
    label: 'บันทึกยอดขาย',
    description: 'ตัดของตามสูตรอาหาร',
    path: '/sales',
    permission: PERMISSIONS.SALES_CREATE,
    icon: Calculator,
    chip: 'bg-amber-100 text-amber-700',
  },
]

export type NavUser = { isSuperScope: boolean; permissions: string[] }

export function hasNavPermission(user: NavUser | null | undefined, permission: PermissionCode): boolean {
  return Boolean(user && (user.isSuperScope || user.permissions.includes(permission)))
}

/** Every nav destination this user can open, flattened with its group label (for search and breadcrumbs). */
export function getVisibleNavItems(user: NavUser | null | undefined): Array<NavItem & { group: string }> {
  const items: Array<NavItem & { group: string }> = []
  if (hasNavPermission(user, NAV_STANDALONE.permission)) {
    items.push({ ...NAV_STANDALONE, group: 'ภาพรวม' })
  }
  for (const group of NAV_GROUPS) {
    for (const item of group.items) {
      if (hasNavPermission(user, item.permission)) {
        items.push({ ...item, group: group.label })
      }
    }
  }
  return items
}

/** Whether a menu page or everyday job exists and is open to this user. */
export function canOpenPath(user: NavUser | null | undefined, path: string): boolean {
  if (path === NAV_HOME.path || path === NAV_WHATS_NEW.path) {
    return true
  }
  // The menu comes first: a shortcut to the same page may ask for another permission than the page does.
  const pages = [NAV_STANDALONE, ...NAV_GROUPS.flatMap((group) => group.items), ...QUICK_ACTIONS]
  const page = pages.find((entry) => entry.path === path)
  return page !== undefined && hasNavPermission(user, page.permission)
}

/** The nav entry (and its group) whose path best matches the current location -- longest prefix wins. */
export function findNavItemForPath(pathname: string): { label: string; group?: string } | null {
  if (pathname === NAV_HOME.path) {
    return { label: NAV_HOME.label }
  }
  if (pathname === NAV_WHATS_NEW.path) {
    return { label: NAV_WHATS_NEW.label }
  }
  if (pathname === NAV_STANDALONE.path) {
    return { label: NAV_STANDALONE.label }
  }
  let best: { label: string; group: string; length: number } | null = null
  for (const group of NAV_GROUPS) {
    for (const item of group.items) {
      const matches = pathname === item.path || pathname.startsWith(`${item.path}/`)
      if (matches && (!best || item.path.length > best.length)) {
        best = { label: item.label, group: group.label, length: item.path.length }
      }
    }
  }
  return best ? { label: best.label, group: best.group } : null
}

/** Where to land after login: the dashboard for those who can see it, otherwise the home page. */
export function getDefaultRouteForUser(user: NavUser): string {
  return hasNavPermission(user, NAV_STANDALONE.permission) ? NAV_STANDALONE.path : NAV_HOME.path
}
