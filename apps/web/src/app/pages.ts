import { lazyPage, type LazyPage } from './lazyPage'

export const ChangePasswordPage = lazyPage(() => import('@/pages/ChangePasswordPage'), 'ChangePasswordPage')
export const WhatsNewPage = lazyPage(() => import('@/pages/WhatsNewPage'), 'WhatsNewPage')
export const DashboardPage = lazyPage(() => import('@/pages/DashboardPage'), 'DashboardPage')
export const IngredientsPage = lazyPage(() => import('@/pages/master-data/IngredientsPage'), 'IngredientsPage')
export const PricingPage = lazyPage(() => import('@/pages/master-data/PricingPage'), 'PricingPage')
export const ZoneMinimumsPage = lazyPage(() => import('@/pages/master-data/ZoneMinimumsPage'), 'ZoneMinimumsPage')
export const OrderSetupPage = lazyPage(() => import('@/pages/master-data/OrderSetupPage'), 'OrderSetupPage')
export const ExpiryPage = lazyPage(() => import('@/pages/inventory/ExpiryPage'), 'ExpiryPage')
export const ReorderPage = lazyPage(() => import('@/pages/purchasing/ReorderPage'), 'ReorderPage')
export const PriceComparisonPage = lazyPage(() => import('@/pages/purchasing/PriceComparisonPage'), 'PriceComparisonPage')
export const CategoriesPage = lazyPage(() => import('@/pages/master-data/CategoriesPage'), 'CategoriesPage')
export const IngredientDetailPage = lazyPage(() => import('@/pages/master-data/IngredientDetailPage'), 'IngredientDetailPage')
export const SupplierDetailPage = lazyPage(() => import('@/pages/master-data/SupplierDetailPage'), 'SupplierDetailPage')
export const ReportWastePage = lazyPage(() => import('@/pages/waste/ReportWastePage'), 'ReportWastePage')
export const UnitsPage = lazyPage(() => import('@/pages/master-data/UnitsPage'), 'UnitsPage')
export const SuppliersPage = lazyPage(() => import('@/pages/master-data/SuppliersPage'), 'SuppliersPage')
export const ZonesPage = lazyPage(() => import('@/pages/master-data/ZonesPage'), 'ZonesPage')
export const StockBalancePage = lazyPage(() => import('@/pages/inventory/StockBalancePage'), 'StockBalancePage')
export const StockInPage = lazyPage(() => import('@/pages/inventory/StockInPage'), 'StockInPage')
export const StockOutPage = lazyPage(() => import('@/pages/inventory/StockOutPage'), 'StockOutPage')
export const AdjustmentPage = lazyPage(() => import('@/pages/inventory/AdjustmentPage'), 'AdjustmentPage')
export const TransfersPage = lazyPage(() => import('@/pages/inventory/TransfersPage'), 'TransfersPage')
export const MovementsPage = lazyPage(() => import('@/pages/inventory/MovementsPage'), 'MovementsPage')
export const StockCountsPage = lazyPage(() => import('@/pages/stock-counts/StockCountsPage'), 'StockCountsPage')
export const CountSheetPage = lazyPage(() => import('@/pages/stock-counts/CountSheetPage'), 'CountSheetPage')
export const CountRoundsPage = lazyPage(() => import('@/pages/stock-counts/CountRoundsPage'), 'CountRoundsPage')
export const StockCountDetailPage = lazyPage(() => import('@/pages/stock-counts/StockCountDetailPage'), 'StockCountDetailPage')
export const RequisitionsListPage = lazyPage(() => import('@/pages/requisitions/RequisitionsListPage'), 'RequisitionsListPage')
export const CreateRequisitionPage = lazyPage(() => import('@/pages/requisitions/CreateRequisitionPage'), 'CreateRequisitionPage')
export const RequisitionDetailPage = lazyPage(() => import('@/pages/requisitions/RequisitionDetailPage'), 'RequisitionDetailPage')
export const PurchaseOrdersListPage = lazyPage(() => import('@/pages/purchasing/PurchaseOrdersListPage'), 'PurchaseOrdersListPage')
export const BillsPage = lazyPage(() => import('@/pages/bills/BillsPage'), 'BillsPage')
export const CreateBillPage = lazyPage(() => import('@/pages/bills/CreateBillPage'), 'CreateBillPage')
export const BillDetailPage = lazyPage(() => import('@/pages/bills/BillDetailPage'), 'BillDetailPage')
export const CreatePurchaseOrderPage = lazyPage(() => import('@/pages/purchasing/CreatePurchaseOrderPage'), 'CreatePurchaseOrderPage')
export const PurchaseOrderDetailPage = lazyPage(() => import('@/pages/purchasing/PurchaseOrderDetailPage'), 'PurchaseOrderDetailPage')
export const WastePage = lazyPage(() => import('@/pages/waste/WastePage'), 'WastePage')
export const InventoryReportPage = lazyPage(() => import('@/pages/reports/InventoryReportPage'), 'InventoryReportPage')
export const ZoneReportPage = lazyPage(() => import('@/pages/reports/ZoneReportPage'), 'ZoneReportPage')
export const RequisitionReportPage = lazyPage(() => import('@/pages/reports/RequisitionReportPage'), 'RequisitionReportPage')
export const PurchaseReportPage = lazyPage(() => import('@/pages/reports/PurchaseReportPage'), 'PurchaseReportPage')
export const WasteReportPage = lazyPage(() => import('@/pages/reports/WasteReportPage'), 'WasteReportPage')
export const CostReportPage = lazyPage(() => import('@/pages/reports/CostReportPage'), 'CostReportPage')
export const ComparisonReportPage = lazyPage(() => import('@/pages/reports/ComparisonReportPage'), 'ComparisonReportPage')
export const LedgerReportPage = lazyPage(() => import('@/pages/reports/LedgerReportPage'), 'LedgerReportPage')
export const SupplierStatementPage = lazyPage(() => import('@/pages/reports/SupplierStatementPage'), 'SupplierStatementPage')
export const ConsignmentReportPage = lazyPage(() => import('@/pages/reports/ConsignmentReportPage'), 'ConsignmentReportPage')
export const ImportIngredientsPage = lazyPage(() => import('@/pages/master-data/ImportIngredientsPage'), 'ImportIngredientsPage')
export const RecipesPage = lazyPage(() => import('@/pages/master-data/RecipesPage'), 'RecipesPage')
export const PrepRecipesPage = lazyPage(() => import('@/pages/master-data/PrepRecipesPage'), 'PrepRecipesPage')
export const SalesPage = lazyPage(() => import('@/pages/sales/SalesPage'), 'SalesPage')
export const ManualSalesPage = lazyPage(() => import('@/pages/sales/ManualSalesPage'), 'ManualSalesPage')
export const MenuProfitPage = lazyPage(() => import('@/pages/reports/MenuProfitPage'), 'MenuProfitPage')
export const UsageVariancePage = lazyPage(() => import('@/pages/reports/UsageVariancePage'), 'UsageVariancePage')
export const ScanPage = lazyPage(() => import('@/pages/inventory/ScanPage'), 'ScanPage')
export const LineSettingsPage = lazyPage(() => import('@/pages/management/LineSettingsPage'), 'LineSettingsPage')
export const ProductionPage = lazyPage(() => import('@/pages/production/ProductionPage'), 'ProductionPage')
export const UsersPage = lazyPage(() => import('@/pages/management/UsersPage'), 'UsersPage')
export const RolesPage = lazyPage(() => import('@/pages/management/RolesPage'), 'RolesPage')
export const AuditLogListPage = lazyPage(() => import('@/pages/management/AuditLogListPage'), 'AuditLogListPage')

/** Pages reachable by a plain link, so hovering the link can fetch the page early. */
const PAGE_BY_PATH: Record<string, LazyPage> = {
  '/whats-new': WhatsNewPage,
  '/dashboard': DashboardPage,
  '/inventory/expiry': ExpiryPage,
  '/inventory/balances': StockBalancePage,
  '/inventory/movements': MovementsPage,
  '/inventory/stock-in': StockInPage,
  '/inventory/stock-out': StockOutPage,
  '/inventory/scan': ScanPage,
  '/inventory/adjust': AdjustmentPage,
  '/inventory/transfers': TransfersPage,
  '/stock-counts': StockCountsPage,
  '/stock-counts/new': CountSheetPage,
  '/sales': SalesPage,
  '/sales/manual': ManualSalesPage,
  '/requisitions': RequisitionsListPage,
  '/requisitions/new': CreateRequisitionPage,
  '/purchasing': PurchaseOrdersListPage,
  '/purchasing/prices': PriceComparisonPage,
  '/purchasing/reorder': ReorderPage,
  '/purchasing/new': CreatePurchaseOrderPage,
  '/purchasing/bills': BillsPage,
  '/waste': WastePage,
  '/waste/new': ReportWastePage,
  '/production': ProductionPage,
  '/reports/ledger': LedgerReportPage,
  '/reports/menu-profit': MenuProfitPage,
  '/reports/usage-variance': UsageVariancePage,
  '/reports/supplier-statement': SupplierStatementPage,
  '/reports/consignment': ConsignmentReportPage,
  '/reports/inventory': InventoryReportPage,
  '/reports/zone': ZoneReportPage,
  '/reports/requisition': RequisitionReportPage,
  '/reports/purchase': PurchaseReportPage,
  '/reports/waste': WasteReportPage,
  '/reports/cost': CostReportPage,
  '/reports/comparison': ComparisonReportPage,
  '/master-data/ingredients': IngredientsPage,
  '/master-data/pricing': PricingPage,
  '/master-data/zone-minimums': ZoneMinimumsPage,
  '/master-data/order-setup': OrderSetupPage,
  '/master-data/recipes': RecipesPage,
  '/master-data/prep-recipes': PrepRecipesPage,
  '/master-data/import': ImportIngredientsPage,
  '/master-data/categories': CategoriesPage,
  '/master-data/units': UnitsPage,
  '/master-data/suppliers': SuppliersPage,
  '/master-data/zones': ZonesPage,
  '/management/users': UsersPage,
  '/management/roles': RolesPage,
  '/management/line': LineSettingsPage,
  '/management/audit-logs': AuditLogListPage,
}

export function preloadPath(path: string): void {
  PAGE_BY_PATH[path]?.preload()
}
