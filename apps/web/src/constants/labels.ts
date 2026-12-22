import type {
  AuditAction,
  ComparisonMetric,
  ComparisonPeriodType,
  MovementType,
  PaymentMethod,
  PurchaseOrderStatus,
  StockOutReason,
  RequisitionStatus,
  StockCountStatus,
  StockStatus,
  TransferStatus,
  WasteReason,
  WasteStatus,
  ZoneType,
  UnitType,
} from '@/types/entities'

export const REQUISITION_STATUS_LABEL: Record<RequisitionStatus, string> = {
  DRAFT: 'ร่าง',
  PENDING: 'รออนุมัติ',
  APPROVED: 'อนุมัติแล้ว',
  PARTIALLY_FULFILLED: 'จ่ายบางส่วน',
  FULFILLED: 'จ่ายครบแล้ว',
  REJECTED: 'ปฏิเสธ',
  CANCELLED: 'ยกเลิก',
}

export const REQUISITION_STATUS_COLOR: Record<RequisitionStatus, 'success' | 'warning' | 'danger' | 'info' | 'gray'> = {
  DRAFT: 'gray',
  PENDING: 'warning',
  APPROVED: 'info',
  PARTIALLY_FULFILLED: 'warning',
  FULFILLED: 'success',
  REJECTED: 'danger',
  CANCELLED: 'gray',
}

export const PURCHASE_ORDER_STATUS_LABEL: Record<PurchaseOrderStatus, string> = {
  DRAFT: 'ร่าง',
  PENDING: 'รออนุมัติ',
  APPROVED: 'อนุมัติแล้ว',
  PARTIALLY_RECEIVED: 'รับสินค้าบางส่วน',
  RECEIVED: 'รับสินค้าครบแล้ว',
  REJECTED: 'ปฏิเสธ',
  CANCELLED: 'ยกเลิก',
}

export const PURCHASE_ORDER_STATUS_COLOR: Record<PurchaseOrderStatus, 'success' | 'warning' | 'danger' | 'info' | 'gray'> = {
  DRAFT: 'gray',
  PENDING: 'warning',
  APPROVED: 'info',
  PARTIALLY_RECEIVED: 'warning',
  RECEIVED: 'success',
  REJECTED: 'danger',
  CANCELLED: 'gray',
}

/** An order closed without its missing items is finished, but must not claim everything arrived. */
export const purchaseOrderBadgeLabel = (order: { status: PurchaseOrderStatus; shortageClosedAt?: string | null }): string =>
  order.shortageClosedAt ? 'ปิดยอด (รับไม่ครบ)' : PURCHASE_ORDER_STATUS_LABEL[order.status]

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  TRANSFER: 'โอนเงิน',
  CASH: 'เงินสด',
  CHEQUE: 'เช็ค',
  OTHER: 'อื่นๆ',
}

export const STOCK_COUNT_STATUS_LABEL: Record<StockCountStatus, string> = {
  PENDING_APPROVAL: 'รออนุมัติ',
  APPROVED: 'อนุมัติแล้ว',
  CANCELLED: 'ยกเลิก',
  REJECTED: 'ไม่อนุมัติ',
  RECOUNT_REQUESTED: 'ขอให้นับใหม่',
}

export const STOCK_COUNT_STATUS_COLOR: Record<StockCountStatus, 'success' | 'warning' | 'danger' | 'info' | 'gray'> = {
  PENDING_APPROVAL: 'warning',
  APPROVED: 'success',
  CANCELLED: 'gray',
  REJECTED: 'danger',
  RECOUNT_REQUESTED: 'info',
}

export const TRANSFER_STATUS_LABEL: Record<TransferStatus, string> = {
  PENDING: 'รอดำเนินการ',
  COMPLETED: 'เสร็จสิ้น',
  CANCELLED: 'ยกเลิก',
}

export const MOVEMENT_TYPE_LABEL: Record<MovementType, string> = {
  STOCK_IN: 'รับสินค้า',
  STOCK_OUT: 'จ่ายสินค้า',
  TRANSFER_IN: 'รับโอน',
  TRANSFER_OUT: 'โอนออก',
  ADJUSTMENT_IN: 'ปรับเพิ่ม',
  ADJUSTMENT_OUT: 'ปรับลด',
  WASTE: 'ของเสีย',
  AUTO_DEDUCTION: 'ตัดตามยอดขาย',
  AUTO_DEDUCTION_CANCEL: 'คืนจากยกเลิกยอดขาย',
  PRODUCTION_IN: 'ได้จากแปรรูป',
  PRODUCTION_OUT: 'ใช้แปรรูป',
  UNIT_CHANGE_IN: 'เปลี่ยนหน่วยหลัก (เพิ่ม)',
  UNIT_CHANGE_OUT: 'เปลี่ยนหน่วยหลัก (ลด)',
}

export const STOCK_OUT_REASON_LABEL: Record<StockOutReason, string> = {
  KITCHEN_USE: 'ใช้ในครัว/ร้าน',
  SALE: 'ขาย',
  STAFF_MEAL: 'อาหารพนักงาน',
  COMPLIMENTARY: 'ของแถม/รับรอง',
  OTHER: 'อื่นๆ',
}

export const ZONE_TYPE_LABEL: Record<ZoneType, string> = {
  KITCHEN: 'ครัว',
  FRONT_OF_HOUSE: 'หน้าร้าน',
  STORAGE: 'คลังสินค้า',
  COLD_STORAGE: 'ห้องเย็น',
  OTHER: 'อื่นๆ',
}

export const UNIT_TYPE_LABEL: Record<UnitType, string> = {
  WEIGHT: 'น้ำหนัก',
  VOLUME: 'ปริมาตร',
  COUNT: 'นับจำนวน',
  OTHER: 'อื่นๆ',
}

export const WASTE_REASON_LABEL: Record<WasteReason, string> = {
  EXPIRED: 'หมดอายุ',
  SPOILED: 'เน่าเสีย',
  DAMAGED: 'เสียหาย',
  OVER_PREPARED: 'เตรียมเกินความจำเป็น',
  WRONG_PREPARATION: 'เตรียมผิดพลาด',
  CUSTOMER_RETURN: 'ลูกค้าคืนสินค้า',
  OTHER: 'อื่นๆ',
}

export const WASTE_STATUS_LABEL: Record<WasteStatus, string> = {
  PENDING_APPROVAL: 'รออนุมัติ',
  APPROVED: 'อนุมัติแล้ว',
  REJECTED: 'ปฏิเสธ',
}

export const WASTE_STATUS_COLOR: Record<WasteStatus, 'success' | 'warning' | 'danger' | 'info' | 'gray'> = {
  PENDING_APPROVAL: 'warning',
  APPROVED: 'success',
  REJECTED: 'danger',
}

export const STOCK_STATUS_LABEL: Record<StockStatus, string> = {
  OUT_OF_STOCK: 'หมดสต๊อก',
  LOW_STOCK: 'ใกล้หมด',
  NORMAL: 'ปกติ',
}

export const STOCK_STATUS_COLOR: Record<StockStatus, 'success' | 'warning' | 'danger' | 'info' | 'gray'> = {
  OUT_OF_STOCK: 'danger',
  LOW_STOCK: 'warning',
  NORMAL: 'success',
}

export const COMPARISON_PERIOD_LABEL: Record<ComparisonPeriodType, string> = {
  TODAY_VS_YESTERDAY: 'วันนี้ vs เมื่อวาน',
  THIS_WEEK_VS_LAST_WEEK: 'สัปดาห์นี้ vs สัปดาห์ที่แล้ว',
  THIS_MONTH_VS_LAST_MONTH: 'เดือนนี้ vs เดือนที่แล้ว',
  THIS_YEAR_VS_LAST_YEAR: 'ปีนี้ vs ปีที่แล้ว',
  CUSTOM: 'กำหนดเอง',
}

export const COMPARISON_METRIC_LABEL: Record<ComparisonMetric, string> = {
  STOCK_VALUE: 'มูลค่าสต๊อกที่เปลี่ยนแปลง',
  PURCHASE: 'มูลค่าการจัดซื้อ',
  STOCK_USAGE: 'มูลค่าการเบิกใช้',
  REQUISITION: 'มูลค่าการเบิกสินค้า',
  WASTE: 'มูลค่าของเสีย',
  TRANSFER: 'มูลค่าการโอนสินค้า',
  ADJUSTMENT: 'มูลค่าการปรับปรุงสต๊อก',
  COST: 'ต้นทุนที่ใช้ไป',
}

export const AUDIT_ACTION_LABEL: Record<AuditAction, string> = {
  USER_CREATED: 'สร้างผู้ใช้งาน',
  USER_UPDATED: 'แก้ไขผู้ใช้งาน',
  ROLE_CHANGED: 'เปลี่ยนแปลงบทบาท',
  PERMISSION_CHANGED: 'เปลี่ยนแปลงสิทธิ์การใช้งาน',
  ZONE_CREATED: 'สร้างโซน',
  INGREDIENT_UPDATED: 'แก้ไขวัตถุดิบ',
  REQUISITION_APPROVED: 'อนุมัติใบเบิก',
  TRANSFER_COMPLETED: 'โอนสินค้าสำเร็จ',
  STOCK_ADJUSTED: 'ปรับปรุงสต๊อก',
  PURCHASE_RECEIVED: 'รับสินค้าตามใบสั่งซื้อ',
  WASTE_CREATED: 'บันทึกของเสีย',
  WASTE_APPROVED: 'อนุมัติของเสีย',
  WASTE_REJECTED: 'ไม่อนุมัติของเสีย',
  INGREDIENTS_IMPORTED: 'นำเข้าวัตถุดิบจาก Excel',
  PRODUCTION_CREATED: 'บันทึกการแปรรูป/แบ่ง Portion',
  DATA_EXPORTED: 'ส่งออกข้อมูล',
  SUPPLIER_DELETED: 'ลบ Supplier',
  SUPPLIER_BILL_CREATED: 'บันทึกบิล Supplier',
  SUPPLIER_BILL_UPDATED: 'แก้ไขบิล Supplier',
  SUPPLIER_BILL_CANCELLED: 'ยกเลิกบิล Supplier',
  SUPPLIER_BILL_PAID: 'บันทึกการจ่ายบิล',
  SUPPLIER_BILL_PAYMENT_CANCELLED: 'ยกเลิกรายการจ่ายบิล',
  SUPPLIER_BILL_CREDITED: 'บันทึกใบลดหนี้',
  SUPPLIER_BILL_CREDIT_CANCELLED: 'ยกเลิกใบลดหนี้',
  INGREDIENT_BASE_UNIT_CHANGED: 'เปลี่ยนหน่วยหลักของวัตถุดิบ',
  REQUISITION_REVERSED: 'ยกเลิกใบเบิกและคืนของ',
  PURCHASE_SHORTAGE_CLOSED: 'ปิดยอดส่วนที่ขาดของใบสั่งซื้อ',
  STOCK_EXPIRY_SET: 'ใส่วันหมดอายุให้ของในสต๊อก',
  STOCK_EXPIRY_CHANGED: 'แก้วันหมดอายุ',
  STOCK_SETTINGS_UPDATED: 'แก้เกณฑ์เตือนราคาและวันหมดอายุ',
  STOCK_COUNT_APPROVED: 'อนุมัติผลตรวจนับ',
  STOCK_COUNT_REJECTED: 'ไม่อนุมัติผลตรวจนับ / ขอนับใหม่',
  RECIPE_CREATED: 'สร้างสูตรอาหาร',
  RECIPE_UPDATED: 'แก้ไขสูตรอาหาร',
  SALES_RECORDED: 'บันทึกยอดขายและตัดสต๊อก',
  SALES_CANCELLED: 'ยกเลิกยอดขายและคืนของ',
  BARCODE_LINKED: 'จับคู่บาร์โค้ด',
  BARCODE_REMOVED: 'ลบบาร์โค้ด',
  LINE_SETTINGS_UPDATED: 'แก้การส่งสรุปเข้า LINE',
  PURCHASE_RESCHEDULED: 'เลื่อนวันนัดส่งของใบสั่งซื้อ',
  USER_STATUS_CHANGED: 'เปิดหรือปิดบัญชีผู้ใช้',
}

/** Thai names for audit-log entity types (the API stores the model name). */
export const AUDIT_ENTITY_LABEL: Record<string, string> = {
  StockSettings: 'เกณฑ์การแจ้งเตือน',
  Recipe: 'สูตรอาหาร',
  PrepRecipe: 'สูตรของเตรียม',
  SalesDay: 'ยอดขาย',
  LineSettings: 'สรุปเข้า LINE',
  LineRecipient: 'ผู้รับสรุปใน LINE',
  User: 'ผู้ใช้งาน',
  Role: 'บทบาท',
  Zone: 'โซน',
  Ingredient: 'วัตถุดิบ',
  Requisition: 'ใบเบิก',
  Transfer: 'การโอน',
  ZoneStock: 'สต๊อกในโซน',
  PurchaseOrder: 'ใบสั่งซื้อ',
  Waste: 'ของเสีย',
  StockCount: 'ตรวจนับสต๊อก',
  Supplier: 'Supplier',
  SupplierBill: 'บิล Supplier',
  Category: 'หมวดหมู่',
  Unit: 'หน่วยนับ',
  Production: 'แปรรูป',
  ProductionBatch: 'แปรรูป',
}

/** Thai group names for permission modules on the role editor. */
export const PERMISSION_MODULE_LABEL: Record<string, string> = {
  AUDIT: 'ประวัติการใช้งาน',
  CATEGORY: 'หมวดหมู่',
  DASHBOARD: 'ภาพรวม',
  INGREDIENT: 'วัตถุดิบ',
  INVENTORY: 'สต๊อกสินค้า',
  LINE: 'สรุปเข้า LINE',
  PERMISSION: 'สิทธิ์การใช้งาน',
  PRODUCTION: 'แปรรูป / แบ่ง Portion',
  PURCHASING: 'จัดซื้อ',
  RECIPE: 'สูตรอาหาร',
  REPORTS: 'รายงาน',
  REQUISITION: 'ใบเบิกสินค้า',
  ROLE: 'บทบาท',
  SALES: 'ยอดขาย',
  STOCK_COUNT: 'ตรวจนับสต๊อก',
  SUPPLIER: 'Supplier',
  TRANSFER: 'โอนสินค้า',
  UNIT: 'หน่วยนับ',
  USER: 'ผู้ใช้งาน',
  WASTE: 'ของเสีย',
  ZONE: 'โซน',
}
